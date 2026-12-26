# Referencia de API REST

- Base: `http://localhost:4000/api` (dev) o `VITE_API_URL` (prod).
- Auth: header `Authorization: Bearer <JWT>`. El JWT dura **365 días** y su payload es `{ id, email, role }`.
- 🔒 = requiere JWT (`authenticateToken` montado en `server.js`). 👑 = requiere además `isAdmin`.
- Errores: `401` sin token o con token inválido/expirado; `403` sin permisos (p.ej. `isAdmin`). Los controllers responden `{ error: '...' }` (a veces con `message`/`details`). El error handler global responde `500 { error, message }`.
- Los DECIMAL (`amount`, `balance`, `estimated`…) **llegan como string** en JSON.

## Health
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/health` (fuera de `/api`) | `200 "OK"` |

## Auth: `routes/auth.js` → `authController`
| Método | Ruta | Body | Respuesta / notas |
|---|---|---|---|
| POST | `/auth/register` | `{name, email, password}` | `201 {message, token, user:{id,name,email,role}}`. La contraseña debe tener ≥8 caracteres, una mayúscula, una minúscula y un dígito. Hace seed de categorías y grupos |
| POST | `/auth/login` | `{email, password}` | `{token, user}`. Credenciales malas → 400 |
| GET 🔒 | `/auth/me` | — | `{id,name,email,role}` |
| DELETE 🔒 | `/auth/delete-account` | — | Borra todos los datos del usuario (incluyendo `AiChatMessage`) y el usuario |

## Cuentas: `/accounts` 🔒 → `accountController`
| Método | Ruta | Body | Notas |
|---|---|---|---|
| GET | `/accounts` | — | Cuentas del usuario |
| POST | `/accounts` | `{name, type?, balance?, currency?}` | `name` es requerido (`type` por defecto `'manual'`) |
| PUT | `/accounts/:id` | `{name?, balance?}` | Edita el nombre y/o saldo **directamente** (sin crear movimiento) |
| DELETE | `/accounts/:id` | — | Borra la cuenta y sus movimientos en una transacción Sequelize |

## Saldo: `/balance` 🔒
| GET | `/balance/total` | → `{ totalBalance }` (suma de los `balance` del usuario) |
|---|---|---|

## Movimientos: `/transactions` 🔒 → `transactionController`
| Método | Ruta | Body / Query | Notas |
|---|---|---|---|
| GET | `/transactions` | `?account_id=&parent_id=` | **Todos** los movimientos del usuario (padres e hijas de splits y transferencias), con `account`, `destinationAccount` y `category`, ordenados por `date DESC`. `account_id` incluye transferencias donde sea origen o destino |
| GET | `/transactions/history/splits` | `?description=` | Hijas del último padre dividido con ese `original_description` exacto (para reutilizar la división) |
| POST | `/transactions` | `{account_id, destination_account_id?, amount, type, original_description?, custom_description?, category_id?, date?, budget_month?}` | `source='manual'`. Si `type==='transferencia'`, resta `amount` en `account_id` y suma `amount` en `destination_account_id` (en transacción, sin categoría/presupuesto). Para ingreso/gasto ajusta la cuenta y llama a `checkAndNotifySpending` |
| PUT | `/transactions/:id` | `{custom_description?, category_id?, budget_month?, date?, amount?, type?, account_id?, destination_account_id?}` | **Reajusta saldos** en transacción con mapa de deltas por cuenta (maneja cambios de monto/tipo/cuenta/origen↔destino, salvo hijas de split). Si es padre dividido (`is_split=true`) rechaza cambiar monto o convertir a transferencia (`400`) y propaga cuenta/fecha/tipo a sus hijas |
| DELETE | `/transactions/:id` | — | Si es hija de split, no altera saldo y limpia `is_split` del padre si era la última. Si es normal o padre, revierte saldo (y ambas cuentas si es `transferencia`) y elimina sus hijas si tenía |
| POST | `/transactions/:id/split` | `{splits:[{amount, custom_description?, category_id?, budget_month?}]}` | Rechaza transferencias (`400`). Si ya estaba dividida, borra las hijas anteriores. Crea las hijas (`parent_id`, `source='manual'`, misma cuenta/fecha/tipo) y marca al padre `is_split=true`. **No toca saldos**. La validación de que la suma de las partes sea igual al total solo está en el frontend |

## Categorías: `/categories` 🔒 → `categoryController`
| GET | `/categories` | — | |
|---|---|---|---|
| POST | `/categories` | `{name, icon?, color?, budget_type?}` | `budget_type` por defecto `libre`. Si el nombre ya existe para el usuario → 500 (índice unique) |
| PUT | `/categories/:id` | `{name?, icon?, color?, budget_type?}` | |
| DELETE | `/categories/:id` | — | |

## Presupuesto: `/budget` 🔒 → `budgetController`, `budgetImportController`
| Método | Ruta | Body / Query | Respuesta / notas |
|---|---|---|---|
| GET | `/budget` | `?month=YYYY-MM` (requerido) | `[{...group, items:[{...item, categories:[...], real, status, isAutoPaid}]}]` ordenado por `order`. Incluye grupos sin ítems (`items: []`). Ver el cálculo de `real` en business-rules |
| GET | `/budget/groups` | — | `[{...group, itemsCount}]` (cuenta los ítems de **todos** los meses) |
| POST | `/budget/groups` | `{id?, name, color, textColor, order}` | Upsert. Con `id` actualiza; el frontend lo usa también para reordenar (`{id, order}`) |
| DELETE | `/budget/groups/:id` | — | CASCADE: borra los ítems de todos los meses |
| POST | `/budget/items` | `{id?, concept, budget_group_id, estimated, real_manual, status, month, keyword, category_ids?, notes}` | Upsert en transacción. Valida que el grupo sea del usuario. `category_ids` se filtra a categorías propias y se aplica con `setCategories` |
| GET | `/budget/items/history` | `?concept=&budget_group_id=` | `[{month, estimated, real}]` de todos los meses con el mismo concepto y grupo |
| GET | `/budget/items/:id/transactions` | — | `{item, isManual, summary:{count, totalGastos, totalIngresos, real}, transactions}` con los movimientos exactos que suman al monto `real` del concepto |
| DELETE | `/budget/items/:id` | — | |
| POST | `/budget/import` | `{currentMonth, previousMonth}` | Copia los ítems del mes anterior (con sus categorías, keyword y `notes`; `real_manual=0`, `Pendiente`). Evita duplicar ítems existentes en el mes destino y devuelve `{success, importedCount, skippedCount}` |
| POST | `/budget/analyze-file` | multipart `file` (≤10MB: xlsx/csv/imagen) | Gemini → `{explanation, items:[{grupo, concepto, estimado, real}]}`. No guarda nada |
| POST | `/budget/save-imported` | `{month, items:[{grupo, concepto, estimado, real}]}` | **Borra todos los ítems de ese mes** del usuario, crea los grupos que falten (match case-insensitive, paleta aleatoria) e inserta los ítems (`real` → `real_manual`) |

## Asistente IA: `/ia` 🔒 → `iaController`
| Método | Ruta | Body | Respuesta |
|---|---|---|---|
| POST | `/ia/chat` | multipart: `message?` (texto) y/o `audio?` (archivo, ≤10MB) | `{type:'action_completed', message, expenses:[...]}` si ejecutó herramientas; si no, `{type:'text', message}`. Si falla una herramienta → `400 {error, message}` |
| GET | `/ia/chat/history` | — | `{success, messages:[{id(string), sender, text, timestamp}]}` (los **últimos** 50 mensajes en orden cronológico ASC) |
| DELETE | `/ia/chat/history` | — | Borra el historial |

Detalle en [ai-features.md](ai-features.md).

## Settings: `/settings` 🔒 → `settingsController`
| Método | Ruta | Body | Notas |
|---|---|---|---|
| GET | `/settings` | — | Objeto plano `{ key: value }` (strings). Excluye `pin_lock_hash`/`pin_lock_code` y expone `has_pin: 'true'\|'false'` |
| POST | `/settings` | `{ key: value, ... }` | Upsert de cada par; si recibe `pin_lock_code` (4 dígitos), lo hashea con bcrypt y lo guarda en `pin_lock_hash` |
| POST | `/settings/verify-pin` | `{ pin }` | Valida el PIN contra `pin_lock_hash` (o migra `pin_lock_code` legacy) y responde `{ valid, noPinConfigured? }` |
| DELETE | `/settings/reset` | — | Borra movimientos, cuentas, categorías, grupos, settings e historial de IA (`AiChatMessage`) del usuario |
| POST | `/settings/delete-by-date` | `{startDate, endDate}` (`YYYY-MM-DD`) | Borra los movimientos del rango en transacción, **revirtiendo saldos** (sin revertir doble en splits). Si no hay → 404 |

## Admin: `/admin` 👑 → `adminController`
| GET | `/admin/stats` | → `{totalUsers, totalTransactions, activeUsersThisWeek, totalSystemBalance}` |
|---|---|---|
| GET | `/admin/users` | → `[{id,name,email,role,createdAt,accountsCount,transactionsCount}]` |
| PUT | `/admin/users/:id/role` | `{role:'user'\|'admin'}`. No permite cambiar el propio rol |
| DELETE | `/admin/users/:id` | Borra el usuario y todos sus datos (transacción). No permite borrarse a sí mismo |

`isAdmin` acepta `role` del JWT o, como fallback, consulta la BD (por tokens antiguos).
