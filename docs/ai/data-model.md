# Modelo de datos (Sequelize)

Definido en `Backend/models/*.js`. Las relaciones están en `Backend/models/index.js`. Todos los modelos tienen `createdAt`/`updatedAt` (`timestamps: true`), salvo `BudgetItemCategory`.

## Diagrama ER

```mermaid
erDiagram
  User ||--o{ Account : "user_id (CASCADE)"
  User ||--o{ Category : "user_id (CASCADE)"
  User ||--o{ Transaction : "user_id (CASCADE)"
  User ||--o{ BudgetGroup : "user_id (CASCADE)"
  User ||--o{ Setting : "user_id (CASCADE)"
  User ||--o{ AiChatMessage : "user_id (CASCADE)"
  Account ||--o{ Transaction : "account_id (CASCADE)"
  Account ||--o{ Transaction : "destination_account_id (SET NULL)"
  Category ||--o{ Transaction : "category_id"
  Transaction ||--o{ Transaction : "parent_id (split, sin FK declarada)"
  BudgetGroup ||--o{ BudgetItem : "budget_group_id (CASCADE)"
  BudgetItem }o--o{ Category : "BudgetItemCategory"
```

## Tablas

### User (`Users`)
| Campo | Tipo | Notas |
|---|---|---|
| id | INTEGER PK | |
| name | STRING | requerido |
| email | STRING unique | `isEmail` |
| password_hash | STRING | bcrypt (salt 10) |
| role | STRING | `'user'` (por defecto) \| `'admin'`. No hay endpoint para crear el primer admin: se hace a mano en la BD |

### Account (`Accounts`)
| Campo | Tipo | Notas |
|---|---|---|
| id | INTEGER PK | |
| name | STRING | |
| balance | DECIMAL(15,2) | **Saldo almacenado**, se ajusta en cada movimiento. Llega como **string** al frontend: usar `Number()`/`parseFloat()` |
| currency | STRING | por defecto `'CLP'` |
| type | STRING | por defecto `'manual'` |
| user_id | INTEGER **null** | nullable por compatibilidad con registros existentes |

### Category (`Categories`)
| Campo | Tipo | Notas |
|---|---|---|
| name | STRING | **unique (name, user_id)** |
| icon | STRING | Nombre de icono de `react-icons/fa` (`FaHamburger`…, 20 opciones) |
| color | STRING | Clase(s) Tailwind, p.ej. `bg-red-200` o `bg-emerald-100 text-emerald-600` |
| budget_type | ENUM `fijo`,`libre`,`ahorro` | por defecto `libre`. **`libre` = ocio**, cuenta para el límite semanal |
| user_id | INTEGER | requerido |

### Transaction (`Transactions`)
| Campo | Tipo | Notas |
|---|---|---|
| amount | DECIMAL(15,2) | Siempre **positivo**. El signo lo da `type` |
| date | DATE | por defecto NOW. La IA usa `YYYY-MM-DDT12:00:00` para evitar desfases de zona horaria |
| original_description | STRING | requerido |
| custom_description | STRING null | nombre amigable editable. El frontend muestra `custom_description \|\| original_description` |
| type | ENUM `ingreso`,`gasto`,`transferencia` | `'transferencia'` mueve dinero entre `account_id` (origen) y `destination_account_id` (destino) |
| destination_account_id | INTEGER null | FK → Account destino cuando `type='transferencia'` |
| source | STRING | por defecto `'manual'` |
| budget_month | STRING `'YYYY-MM'` null | Fuerza el mes de presupuesto. Si es null, se usa el mes de `date` |
| parent_id | INTEGER null | id del padre si es una parte de un split |
| is_split | BOOLEAN | `true` = padre dividido (excluir de sumas) |
| account_id | FK → Account | |
| category_id | FK → Category null | |
| user_id | INTEGER **null** | nullable (legado) |

### Setting (`Settings`)
Clave/valor por usuario, **unique (key, user_id)**. `value` es TEXT y **siempre string** (`'true'`/`'false'`, números como texto). Las claves conocidas están en [business-rules.md](business-rules.md#6-settings-claves-conocidas).

### BudgetGroup (`BudgetGroups`)
`name`, `color` (por defecto `bg-slate-100/50`), `textColor` (por defecto `text-slate-700`), `order` INTEGER, `user_id` requerido.

### BudgetItem (`BudgetItems`)
| Campo | Tipo | Notas |
|---|---|---|
| concept | STRING | nombre del ítem |
| estimated | DECIMAL | monto presupuestado |
| real_manual | DECIMAL | "real" manual, se usa **solo si el ítem no tiene categorías** |
| status | ENUM `Pendiente`,`Pagado` | El backend puede forzar `Pagado` (auto) si real ≥ estimado |
| month | STRING `'YYYY-MM'` | cada mes tiene sus propias filas (no son recurrentes) |
| keyword | STRING null | filtro adicional (ILIKE) sobre las descripciones de los movimientos |
| budget_group_id | INTEGER | requerido. **No hay `user_id`**: la propiedad se valida por el grupo |
| notes | TEXT null | nota/comentario |
| is_optional | BOOLEAN | por defecto `false`. Si `true`, marca el gasto como opcional/prescindible (se hereda al importar mes) |

### BudgetItemCategory
Tabla puente M:N `budget_item_id` ↔ `category_id`, sin timestamps.

### AiChatMessage (`ai_chat_messages`)
`user_id`, `sender` ENUM `user`,`ai`, `text` TEXT. Es el historial persistente del asistente.

## Migraciones / evolución del esquema

- **No hay herramienta de migraciones.** `server.js → bootServer()` ejecuta `sequelize.sync()` (sin `alter`), que solo crea tablas nuevas.
- En **SQLite**, antes del `sync`, se ejecutan `ALTER TABLE ... ADD COLUMN` con `.catch(() => {})` para columnas añadidas después: `Transactions.budget_month/parent_id/is_split/destination_account_id/user_id`, `BudgetItems.budget_group_id/notes/is_optional` y `user_id` en Accounts, Categories, BudgetGroups y Settings.
- En **PostgreSQL**, tras `sequelize.sync()`, se agregan idempotentemente `Transactions.destination_account_id`, `BudgetItems.is_optional` y el valor `'transferencia'` en `enum_Transactions_type`. Para otros cambios estructurales en PostgreSQL se añaden columnas a mano.

## Seed al registrar un usuario (`authController.register`)
- **8 categorías:** Supermercado, Entretenimiento, Sueldo / Ingreso, Servicios Básicos (fijo), Hogar / Arriendo (fijo), Transporte, Ahorro / Inversiones (ahorro), Otros Gastos. Usan iconos `Fa*` compatibles con el frontend.
- **4 grupos de presupuesto:** Casa y Hogar, Servicios y Cuentas, Estilo de Vida, Inversiones y Ahorro.
