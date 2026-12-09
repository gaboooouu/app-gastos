# Reglas de negocio

## 1. Saldos de cuentas

`Account.balance` es un **valor almacenado**, no se recalcula desde los movimientos. Cada operación que lo afecta lo ajusta a mano:

| Operación | Efecto en el saldo | Dónde |
|---|---|---|
| Crear movimiento manual | `+amount` si es ingreso, `−amount` si es gasto; si es `transferencia`, `−amount` en origen y `+amount` en destino | `transactionController.createTransaction` |
| Crear desde el asistente IA | igual (sobre el **total**, no sobre las partes del split) | `iaController` (`registrarTransacciones`) |
| Editar movimiento (`PUT /transactions/:id`) | revierte el efecto viejo y aplica el nuevo en la(s) cuenta(s) correspondiente(s) mediante deltas (salvo hijas de split) | `transactionController.updateTransaction` |
| Modificar desde el asistente IA | revierte el monto viejo en la cuenta vieja y aplica el nuevo en la cuenta nueva (salvo hijas de split) | `iaController` (`modificarTransaccion`) |
| Borrar movimiento | revierte si no es hija de split (y ambas cuentas si es `transferencia`); si es padre dividido, borra además sus hijas | `deleteTransaction` |
| Borrar por rango de fechas | revierte cada movimiento (solo padres/normales, incluyendo ambas cuentas en `transferencia`) y limpia hijas de splits | `settingsController.deleteTransactionsByDate` |
| Editar cuenta (`PUT /accounts/:id`) | fija `balance` directamente | `accountController.updateAccount` |
| Split | no ajusta (el padre ya afectó el saldo) | `splitTransaction` |

Todas las operaciones que tocan saldo usan `sequelize.transaction()`.

## 2. Movimientos divididos (splits)

- Padre: `is_split = true`. Hijas: `parent_id = padre.id`, `is_split = false`, `source = 'manual'`, con la misma cuenta, fecha y tipo que el padre.
- La suma de las hijas debe ser igual al monto del padre (tolerancia 0,01). Esto se valida en `SplitTransactionModal` y en el asistente IA, **no** en `POST /transactions/:id/split`.
- Cada hija puede tener su propia `category_id`, `custom_description` y `budget_month`. Al dividir desde el asistente IA, todas heredan la categoría del padre.
- Al volver a dividir, se borran las hijas anteriores.
- **Al agregar:** excluir al padre (`is_split = true`) y contar las hijas. Así lo hace el cálculo de presupuesto (`is_split: false`). La lista de Transactions oculta las hijas (`!t.parent_id`) y muestra al padre con el badge "Dividido".
- "Cargar historia": `GET /transactions/history/splits?description=` reutiliza la división del último padre con la misma descripción original.

## 3. Presupuesto mensual

Jerarquía: **BudgetGroup** (por usuario, ordenable, persiste entre meses) → **BudgetItem** (uno por mes y concepto).

### Cálculo del "real" de un ítem (`budgetController.calculateRealAmount`)
- **Si el ítem tiene categorías asociadas:** se obtienen los movimientos del usuario que cumplen todo esto:
  - `category_id` está entre las categorías del ítem.
  - `is_split = false` y `type != 'transferencia'`.
  - Son del mes: `budget_month = item.month` **o** (`budget_month` es null/'' **y** `date` está dentro del rango UTC exacto del mes `YYYY-MM`).
  - Si el ítem tiene `keyword`: soporta múltiples palabras o frases separadas por coma (OR lógico) con coincidencia por palabra completa insensible a mayúsculas y tildes sobre `original_description` o `custom_description` (ej. `"EA"` coincide con `"EA Play"` pero no con `"Uber Eats"`).
  - **Neteo:** si hay gastos (`totalGastos > 0`), `real = max(0, totalGastos - totalIngresos)`; si solo hay ingresos, `real = totalIngresos`.
- **Si no tiene categorías:** `real = real_manual`.

### Estado automático
`reachedGoal = real >= estimated && estimated > 0`. Si se cumple, se devuelve `status = 'Pagado'` e `isAutoPaid = true` (no se persiste). Si no, se devuelve el `status` guardado.

### Otras reglas
- "Importar del mes anterior" copia la estructura (concepto, estimado, keyword, notas, marca `is_optional`, categorías) con `real_manual = 0` y estado `Pendiente`.
- **Ítems opcionales (`is_optional = true`):** los conceptos marcados como gastos opcionales/prescindibles quedan excluidos por defecto de **Estimado**, **Real**, **Diferencia**, subtotales de grupo en móvil y **Falta por pagar** (por ende, también de **Saldo tras pagar**). En `Budget.jsx`, cuando existen ítems opcionales en el mes, el switch global `includeOptional` ("Incluir opcionales", `false` por defecto) permite sumarlos temporalmente para comparar el escenario mínimo vs el completo.
- El importador con IA **reemplaza** todos los ítems del mes destino.
- Al borrar un grupo se borran sus ítems de **todos** los meses (el modal lo advierte usando `itemsCount`).
- El historial de un ítem agrupa por `concept` exacto y `budget_group_id`.
- Frontend: la "Diferencia" se calcula como `real − estimado` y se muestra en rojo si real > estimado.

## 4. Límite semanal de gasto "libre" (ocio)

- Setting `weekly_free_limit` (CLP). Si no hay valor guardado, el frontend usa 50000.
- **Semana:** de lunes 00:00 a domingo 23:59:59.
- **Gasto neto** = Σ gastos − Σ ingresos de los movimientos cuya categoría tiene `budget_type = 'libre'` (un reembolso en la misma categoría "netea").
- Se calcula **dos veces, de forma independiente**:
  - Frontend `Dashboard.jsx` (useMemo `weeklySpent`): barra de progreso, teal < 60%, ámbar > 60%, rojo > 90% (excluye padres `is_split`).
  - Backend `notificationService.checkAndNotifySpending(userId)`: excluye padres `is_split` y se llama tras crear, editar o borrar movimientos y tras las acciones de la IA.
- **Alertas por email** (requieren `email_notifications_enabled = 'true'`, `notification_email` y límite > 0):
  - ≥ 90% → aviso de tipo `warning`, una vez por semana ISO (se registra en `last_90_alert_week`).
  - ≥ 100% → aviso de tipo `exceeded`, una vez por semana (`last_100_alert_week`, que también marca `last_90`).
  - Si el gasto baja del umbral en la misma semana, el marcador se resetea a `'reset'` y puede volver a disparar.
  - `notification_email` admite varios correos separados por coma (se pasan tal cual a nodemailer).

## 5. Autenticación, sesión y PIN

- El JWT (365 días) se guarda en `localStorage.token` y el usuario en `localStorage.user`.
- `AuthContext` al montar: llama a `GET /auth/me` y luego a `GET /settings`, y copia a localStorage `pin_lock_enabled` y `weeklyFreeLimit` (el PIN nunca se guarda en localStorage).
- **Expiración de 24 h sin PIN:** si el PIN no está activo y pasaron más de 24 h desde `login_timestamp`, hace logout (lo revisa al iniciar y cada 60 s).
- **PinLock:** si `pin_lock_enabled === 'true'`, pide el PIN de 4 dígitos y lo valida contra el servidor vía `POST /api/settings/verify-pin` una vez por sesión de pestaña (`sessionStorage.isAppUnlocked`). Acepta teclado físico.
- Axios: ante un 401 (sin token o token inválido/expirado) limpia el token/usuario y redirige a `/login`. Un 403 se reserva para permisos (p.ej. `isAdmin`).
- Rol admin: `user.role === 'admin'` muestra el enlace en el Sidebar y habilita `AdminRoute`. En el backend lo controla `isAdmin`.

## 6. Settings: claves conocidas

| Clave | Valor | Quién la usa |
|---|---|---|
| `weekly_free_limit` | número como string | Dashboard, Settings, notificationService |
| `notification_email` | email(s) separados por coma | Settings, notificationService |
| `email_notifications_enabled` | `'true'`/`'false'` | Settings, notificationService |
| `pin_lock_enabled` | `'true'`/`'false'` | Settings, AuthContext → PinLock |
| `pin_lock_hash` | hash bcrypt del PIN (no se expone en GET; se informa `has_pin`) | settingsController (`verifyPin`) |
| `last_90_alert_week`, `last_100_alert_week` | `'YYYY-Www'` o `'reset'` | interno de notificationService |

## 7. Borrado de datos

| Acción | Qué borra |
|---|---|
| `DELETE /settings/reset` | movimientos, cuentas, categorías, grupos (con sus ítems), settings e historial de IA. Mantiene el usuario |
| `DELETE /auth/delete-account` | todo lo anterior y además el usuario |
| `DELETE /admin/users/:id` | todo, incluido el historial de IA |
| `DELETE /accounts/:id` | la cuenta y sus movimientos |
