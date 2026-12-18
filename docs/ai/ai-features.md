# Funcionalidades de IA (Gemini)

Ambas usan `@google/genai` a través del servicio centralizado `Backend/services/geminiService.js` (`generateContentWithFallback`), que inicializa `new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })`, aplica `AbortSignal.timeout` por intento y realiza **fallback automático** entre modelos vigentes y económicos de la serie 3.x cuando hay alta demanda (`503`), rate limit (`429`), timeout o error temporal:

1. `process.env.GEMINI_MODEL` (opcional, si está definido en `.env`)
2. `gemini-3.5-flash-lite` (modelo principal económico)
3. `gemini-flash-lite-latest`
4. `gemini-3.8-flash`
5. `gemini-3.5-flash`

Si todos los modelos de la cadena fallan por indisponibilidad/timeout, el backend responde HTTP `503` con un mensaje claro para el usuario y evita guardar el mensaje huérfano en el historial.

## 1. Asistente financiero conversacional (`Backend/controllers/iaController.js`)

### Flujo de `POST /api/ia/chat`

```mermaid
sequenceDiagram
  participant FE as AiChat.jsx
  participant API as chatIA
  participant DB
  participant G as Gemini
  FE->>API: FormData {message?, audio?}
  API->>DB: últimos 15 AiChatMessage (historial)
  API->>DB: guarda mensaje del usuario
  API->>DB: cuentas + categorías del usuario
  API->>G: generateContent(historial + mensaje, systemInstruction dinámica, 3 tools)
  loop hasta 5 iteraciones mientras haya functionCalls
    API->>DB: ejecuta tools en UNA transacción Sequelize (rollback ante cualquier error → 400)
    API->>API: checkAndNotifySpending(userId)
    API->>G: devuelve functionResponse(s)
  end
  API->>DB: guarda respuesta de la IA
  API-->>FE: {type:'action_completed', message, expenses} | {type:'text', message}
```

- **Audio:** `multer.memoryStorage()`. Se valida que el buffer no esté vacío (`400` si llega en 0 bytes), se normaliza el `mimeType` quitando parámetros de códec (ej. `audio/webm;codecs=opus` → `audio/webm`, `video/webm` → `audio/webm`, `audio/mp4`, `audio/ogg`), se envía como `inlineData` en base64 junto con un prompt de apoyo si no viene texto, y se persiste en `AiChatMessage` como `"🎤 Mensaje de voz"` **solo tras** recibir respuesta exitosa de Gemini. En el frontend (`AiChat.jsx`), el `MediaRecorder` usa `timeslice` de 250 ms y detiene los tracks recién dentro de `onstop` para evitar cortes en móviles/Safari.
- **systemInstruction** (en español) se construye en cada request e inyecta la fecha de hoy (es-CL e ISO) y la lista real de cuentas (con saldo) y categorías (con budget_type) del usuario. Además define estas reglas:
  1. Clasificación semántica a categorías **reales**. Si ninguna encaja, preguntar o proponer crear una (no inventar).
  2. Editar con `modificarTransaccion` (`es_ultimo` para el último movimiento).
  3. Si falta el monto (nunca usar `$0`), la cuenta (cuando hay más de una) o la categoría, preguntar en texto y no ejecutar.
  4. Si el usuario tiene una sola cuenta, asumirla.
  5. Fechas relativas → `YYYY-MM-DD`.
  6. Registro masivo (array).
  7. Splits mediante `divisiones` (la suma debe coincidir; "el resto" se calcula por diferencia).
  8. Para crear una categoría se exige `tipo_gasto` (fijo/libre); si no se sabe, preguntar primero.

### Herramientas (function declarations)

| Tool | Args | Efecto |
|---|---|---|
| `registrarTransacciones` | `transacciones[]: {monto, tipo, cuenta_identificada, categoria_sugerida, descripcion, fecha?, divisiones?[{monto, descripcion}]}` | Exige `monto > 0` (si falta o es `<= 0` hace rollback con `400`). Busca la cuenta por nombre (case-insensitive; si hay una sola cuenta, la usa). Busca la categoría por nombre exacto (si no existe → `null`, se muestra "General"). Crea la Transaction `source='manual'` con fecha `T12:00:00` y ajusta el saldo atómicamente con `Account.increment`. Si hay divisiones, crea las hijas con la categoría del padre |
| `modificarTransaccion` | `transaccion_id?`, `criterio_busqueda?{descripcion, fecha, monto, es_ultimo}`, `modificaciones{monto, categoria, cuenta, descripcion, fecha}` | Busca el movimiento (por id, por criterio con `LOWER(...) LIKE ...` incluyendo `monto: 0`, o el último). Rechaza modificar `transferencia` y exige nuevo `monto > 0`. Reajusta saldos entre la cuenta vieja y la nueva atómicamente con `Account.increment` (salvo si es hija de split) y actualiza los campos. ⚠️ `descripcion` sobrescribe `original_description` |
| `crearCategoria` | `nombre, tipo_gasto, icono_sugerido (Fa*), color_sugerido (bg-*-200)` | Crea la categoría si no existe (case-insensitive). Los iconos posibles son los 20 `Fa*` que conoce el frontend |

- Si falla cualquier herramienta, se hace rollback de **todo el lote de esa iteración** y la respuesta es 400. El mensaje de error se muestra como toast.
- Si Gemini falla en la segunda llamada, la respuesta se arma con el resumen de las acciones ya ejecutadas.
- Frontend: `type === 'action_completed'` dispara `transaction-updated`, que refresca todas las páginas.

### Historial
- `GET /ia/chat/history` devuelve los **últimos** 50 mensajes en orden cronológico (DESC + limit 50 + reverse).
- Al modelo se le envían como contexto los últimos 15.

## 2. Importador de presupuestos con IA (`Backend/controllers/budgetImportController.js`)

Flujo en `ImportBudgetModal.jsx`, en 2 pasos:

1. **Subir y analizar:** `POST /budget/analyze-file` (multipart `file`).
   - Imagen (png/jpg) → se envía como `inlineData` a Gemini.
   - Excel/CSV → se lee con `xlsx` (primera hoja), se pasa a una matriz (`header: 1`) y luego a texto CSV, que se envía como texto.
   - Gemini responde con salida estructurada: `responseMimeType: 'application/json'` y `responseSchema` `{explanation, items[{grupo, concepto, estimado, real}]}`.
   - El prompt indica heredar el grupo cuando hay celdas combinadas o vacías consecutivas, ignorar totales y títulos, y limpiar montos (`"$430.000"` → `430000`).
2. **Previsualizar y editar** en el modal (editar celdas, agregar o borrar filas) y luego `POST /budget/save-imported {month, items}`. Esto **borra los ítems existentes del mes**, crea los grupos que falten y guarda `real` como `real_manual`. Los ítems importados **no** quedan asociados a categorías.

## Consideraciones al modificar la IA
- Los nombres de herramientas y parámetros están en español y el frontend no depende de ellos, salvo la forma de la respuesta (`type`, `message`, `expenses`).
- Si agregas una herramienta: declárala, agrégala al array `functionDeclarations` (**2 lugares**: la llamada inicial y la del loop), implementa su rama en el `for (const call of functionCalls)` usando `{ transaction: t }`, y documenta la regla en `systemInstruction`.
- Evita `Op.iLike` (solo PostgreSQL); usa `sequelize.where(sequelize.fn('LOWER', ...), { [Op.like]: ... })` para mantener compatibilidad con SQLite.
