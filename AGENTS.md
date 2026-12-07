# AGENTS.md: punto de entrada para agentes de IA

> **Lee este archivo primero.** Resume el proyecto y te dice qué documento de `docs/ai/` consultar según la tarea, para no tener que leer todo el código.
> Última actualización de la documentación: **2026-12-07** (post `bd7ab0c`).

## ¿Qué es esto?

**FinVue** ("App de gastos") es una app web multiusuario de **finanzas personales** para Chile (moneda **CLP**, UI en **español**). Permite:

- Registrar **cuentas** (manuales) y **movimientos** (gastos/ingresos) que actualizan el saldo de la cuenta.
- **Dividir (split)** un movimiento en varias partes con categorías distintas.
- Llevar un **presupuesto mensual** por grupos → ítems. El "real" se calcula automáticamente a partir de los movimientos por categoría/keyword.
- Usar un **límite semanal de gasto "libre" (ocio)**, con alertas por email al 90% y 100%.
- Hablar con un **asistente IA (Gemini)**, por texto o voz, que registra/modifica movimientos y crea categorías mediante *function calling*.
- **Importar presupuestos con IA** desde Excel/CSV/imagen.
- Ver **reportes** (recharts), bloquear la app con **PIN** (validado en servidor con bcrypt) y administrar usuarios desde un **panel admin**.

Producción (VPS con **Coolify**): frontend `app-gastos-frontend` en `https://app-gastos.raydot.cl`, backend `app-gastos-backend` en `https://finvue.raydot.cl` y base de datos **PostgreSQL** gestionada en Coolify.

## Stack en 10 segundos

| Capa | Tecnología |
|---|---|
| Backend | Node.js (CommonJS), **Express 5**, **Sequelize 6** (SQLite local / PostgreSQL prod), JWT, bcryptjs, multer, nodemailer, `@google/genai`, xlsx |
| Frontend | **React 19** + **Vite 7**, react-router-dom 7, **Tailwind 3** (estilo *neumórfico*), axios, react-hot-toast, recharts, framer-motion, react-icons/fa, Material Symbols (fuente CDN) |
| IA | Gemini 3.x vía `Backend/services/geminiService.js`: `gemini-3.5-flash-lite` con fallback automático (`gemini-flash-lite-latest`, `gemini-3.8-flash`, `gemini-3.5-flash`, configurable con `GEMINI_MODEL`) |

## Cómo correr

```powershell
# Backend (puerto 4000)
cd Backend; npm install; npm start        # node server.js — sin nodemon, sin tests
# Frontend (puerto 3000)
cd frontend; npm install; npm run dev     # vite; build: npm run build; lint: npm run lint
```

Sin `DATABASE_URL`/`DB_NAME`, el backend usa `Backend/database.sqlite`. No hay suite de tests.

## Mapa de documentación (`docs/ai/`)

| Si tu tarea trata de… | Lee |
|---|---|
| Visión general, carpetas, qué hace cada archivo, env vars, despliegue | [architecture.md](docs/ai/architecture.md) |
| Tablas, columnas, relaciones, migraciones | [data-model.md](docs/ai/data-model.md) |
| Endpoints REST (payloads/respuestas) | [api-reference.md](docs/ai/api-reference.md) |
| Reglas de negocio: saldos, splits, presupuesto, límite semanal, settings, PIN/sesión | [business-rules.md](docs/ai/business-rules.md) |
| Asistente IA (chat/voz) e importador de presupuestos con IA | [ai-features.md](docs/ai/ai-features.md) |
| Páginas, componentes, rutas, estado, eventos globales, estilos | [frontend.md](docs/ai/frontend.md) |
| Convenciones de código y recetas ("cómo agregar X") | [conventions-and-recipes.md](docs/ai/conventions-and-recipes.md) |
| Bugs conocidos, deuda técnica, trampas | [known-issues.md](docs/ai/known-issues.md) |

## Reglas de oro (no romper)

1. **Multiusuario:** toda consulta debe filtrar por `user_id = req.user.id`. Los `BudgetItem` no tienen `user_id`: su propiedad se valida a través de su `BudgetGroup`.
2. **Saldos:** el saldo de la cuenta (`Account.balance`) se guarda y se ajusta a mano en cada crear/editar/borrar movimiento, dentro de una transacción Sequelize. Si tocas montos, ajusta el saldo. Ver [business-rules.md](docs/ai/business-rules.md#1-saldos-de-cuentas).
3. **Splits:** el padre (`is_split=true`) **no** debe sumarse a presupuestos/reportes. Las hijas (`parent_id`) sí, y **no** afectan el saldo (el padre ya lo hizo).
4. **Fechas de presupuesto:** un movimiento cuenta para el mes de su `budget_month` si existe; si no, para el mes de su `date`.
5. **Sincronización entre vistas:** tras mutar datos en el frontend, emite `window.dispatchEvent(new Event('transaction-updated'))`.
6. **Idioma:** textos de UI, mensajes de error de API y comentarios en **español**. Formato monetario: `Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' })`.
7. **Llamadas HTTP del frontend:** siempre con `apiClient` (`frontend/src/api/axios.js`), que inyecta el JWT. Las rutas son relativas a `/api`.
8. **Esquema de BD:** no hay migraciones. Se usa `sequelize.sync()` más `ALTER TABLE` manuales en `server.js` (solo SQLite). Si agregas columnas, sigue ese patrón (ver recetas).
9. **No commitear secretos.** `.env`, `*.sqlite` y `*.zip` están en `.gitignore`.

## Mantenimiento de estos docs

Si cambias endpoints, modelos, reglas de negocio o la estructura, **actualiza el `.md` correspondiente** en `docs/ai/` y la fecha de arriba. Los números de línea citados son aproximados y pueden desfasarse.
