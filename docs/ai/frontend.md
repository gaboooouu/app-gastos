# Frontend (React 19 + Vite + Tailwind)

## Árbol de la app y rutas (`src/App.jsx`)

```
<Router>
  <AuthProvider>
    <Toaster position="top-right"/>
    <Routes>
      /login     → Login       (pública)
      /register  → Register    (pública)
      /*         → <ProtectedRoute><PinLock>
                     Header móvil (lg:hidden) + <Sidebar isOpen onClose/>
                     <main> <Routes>
                        /               → Dashboard
                        /cuentas        → Accounts
                        /transacciones  → Transactions
                        /presupuesto    → Budget
                        /reportes       → Reports
                        /ajustes        → Settings
                        /info           → Info
                        /admin          → <AdminRoute><AdminDashboard/></AdminRoute>
                     </Routes></main>
                     <MobileNavbar/>   (barra inferior móvil: / cuentas transacciones presupuesto ajustes)
                     <QuickAddTransaction/> (botón flotante global '+' arriba de AiChat)
                     <AiChat/>         (widget flotante global, NO es una ruta)
                   </PinLock></ProtectedRoute>
```

- No hay lazy loading. Las rutas están en español.
- Si agregas una página: registra la ruta en `App.jsx`, el enlace en `Sidebar.jsx` y, si corresponde, en `MobileNavbar.jsx`.

## Infraestructura

| Archivo | Rol |
|---|---|
| `api/axios.js` | `apiClient` con `baseURL = VITE_API_URL \|\| 'http://localhost:4000/api'`. Agrega `Authorization: Bearer <localStorage.token>`. Ante un 401 borra `token`/`user` y redirige a `/login` |
| `context/AuthContext.jsx` | `useAuth()` → `{ user, loading, login(token, user), logout(), isAuthenticated }`. Sincroniza settings con localStorage y expira la sesión a las 24 h si no hay PIN (ver business-rules §5) |
| `components/ProtectedRoute.jsx` | spinner mientras `loading`; si no hay usuario → `/login` |
| `components/AdminRoute.jsx` | exige `user.role === 'admin'`; si no → `/` |
| `components/PinLock.jsx` | pantalla de PIN de 4 dígitos (framer-motion) |

## Comunicación entre componentes
- **Evento global `transaction-updated`**: después de cualquier mutación se hace `window.dispatchEvent(new Event('transaction-updated'))`. Lo escuchan Accounts, Budget, Dashboard, Reports y Transactions, que vuelven a pedir sus datos. Lo emite AiChat (y los callbacks `onSuccess` de las páginas refrescan localmente).
- **Evento global `open-ai-chat`**: el Sidebar lo emite y AiChat lo escucha para abrirse.
- **`categoryUpdateHash`**: contador en Dashboard/Transactions que se pasa a los modales para que vuelvan a pedir `/categories` tras crear una.
- No hay Redux, React Query ni otra librería de estado: cada página usa `useState`/`useEffect` y su propio `fetchData`.

## localStorage / sessionStorage
| Clave | Escribe | Lee |
|---|---|---|
| `token`, `user` | AuthContext.login | axios, AuthContext |
| `login_timestamp` | AuthContext.login | AuthContext (expiración de 24 h) |
| `pin_lock_enabled` | AuthContext (sync), Settings (al guardar) | PinLock |
| `weeklyFreeLimit` | AuthContext, Dashboard, Settings | Dashboard |
| `sessionStorage.isAppUnlocked` | PinLock | PinLock (se limpia en logout) |

## Páginas (`src/pages/`)

| Página | Líneas | Propósito | API |
|---|---|---|---|
| **Dashboard.jsx** | ~525 | Saludo, saldo total, barra de "Límite semanal para ocio" (editable), carrusel de cuentas (`snap-start`, resetea scroll a 0), últimos 6 movimientos (excluye hijas de split) | GET `/balance/total`, `/accounts`, `/transactions`, `/settings`; POST `/settings {weekly_free_limit}`; DELETE `/accounts/:id` (doble confirmación, borra movimientos) |
| **Accounts.jsx** | ~225 | Grilla de cuentas con saldo total en el cliente, crear/editar/eliminar (doble confirmación) y acceso rápido a **Transferir** (desde header o menú de tarjeta) | GET `/accounts`, DELETE `/accounts/:id` (doble confirmación, borra los movimientos) |
| **Transactions.jsx** | ~620 | Historial con barra sticky compacta de Saldo Total + chips de saldos por cuenta (filtro rápido al hacer clic), búsqueda y filtros (`SearchableSelect` en cuenta/categoría, filtro tipo incluye `transferencia`), paginación en el cliente (15 + "Ver más"), tarjetas compactas expandibles en mobile (edición solo desde lápiz) | GET `/transactions`, `/accounts`, `/categories`. Oculta las hijas (`!t.parent_id`) |
| **Budget.jsx** | ~1120 (la más compleja) | Presupuesto mensual: comparativo **Liquidez vs Por Pagar** (por total o cuenta), switch global `includeOptional`, tarjetas en mobile (`md:hidden`) y tabla sticky en desktop (`hidden md:block`), desglose de movimientos sumados por concepto (`BudgetItemTransactionsModal`), recarga silenciosa (`silent: true`) para preservar scroll tras mutaciones, buscador de categorías/grupos en modal | GET `/budget?month=`, `/budget/items/:id/transactions`, `/categories`, `/accounts`; POST `/budget/groups`, `/budget/items`, `/budget/import`; DELETE `/budget/items/:id` |
| **Reports.jsx** | ~295 | Gráficos recharts: torta de gasto por categoría, barras de uso de cuentas, ingresos vs gastos. Filtro de fechas: all/7days/30days (por defecto)/1year/custom | GET `/transactions`, `/accounts` |
| **Settings.jsx** | ~393 | Límite semanal, emails de alerta, PIN (4 dígitos), borrar por fechas, "Zona peligrosa" (reset de datos, borrar cuenta) | GET/POST `/settings`, POST `/settings/delete-by-date`, DELETE `/settings/reset`, DELETE `/auth/delete-account` |
| **AiChat.jsx** | ~427 | Chat flotante (FAB). Pantalla completa en móvil, panel de 400×600 en desktop. Grabación de voz con `MediaRecorder` (webm, fallback mp4) | GET/DELETE `/ia/chat/history`, POST `/ia/chat` (FormData) |
| **AdminDashboard.jsx** | ~316 | 4 tarjetas de stats y tabla de usuarios con buscador, cambio de rol y borrado | `/admin/stats`, `/admin/users`, PUT `/admin/users/:id/role`, DELETE `/admin/users/:id` |
| **Info.jsx** | ~240 | Manual de ayuda estático con buscador (`HELP_SECTIONS`). Buena fuente de las reglas desde la perspectiva del usuario | — |
| **Login.jsx / Register.jsx** | ~137 / ~242 | Formularios. Register valida la contraseña en vivo (las mismas reglas que el backend) | POST `/auth/login`, `/auth/register` → `login(token, user)` → `/` |

### Detalles útiles de Budget.jsx
- El "real" viene calculado del backend (`item.real`). El frontend solo suma totales.
- En el modal de ítem:
  - Si hay categorías seleccionadas, se muestra el input `keyword` (se convierte a MAYÚSCULAS).
  - Si no hay, se muestra `real_manual`.
- `PALETTES`: 7 pares `{color, textColor}` para los grupos nuevos (también existen en el backend del importador).
- El modal de ítem y el de nuevo grupo están **inline** en la página. Los demás son componentes.

## Componentes (`src/components/`)

| Componente | Props | API / notas |
|---|---|---|
| `CurrencyInput` | `value, onChange, placeholder?, className?, disabled?, required?, allowNegative?` | Input monetario CLP (`inputMode="numeric"`): formatea `$15.000` en vivo, elimina ceros iniciales y no muestra decimales |
| `SearchableSelect` | `options, value, onChange, placeholder?, searchPlaceholder?, emptyOptions?, buttonClassName?, dropdownClassName?` | Selector desplegable reutilizable con buscador (ignora tildes/mayúsculas) y dirección automática arriba/abajo |
| `QuickAddTransaction` | — | Botón flotante global `+` sobre `AiChat`; carga `/accounts`, abre `TransactionModal` + `CategoriesModal` y emite `transaction-updated` |
| `TransactionModal` | `isOpen, onClose, accounts, onSuccess, onOpenNewCategory, categoryUpdateHash, initialType?, initialAccountId?` | GET `/categories`; POST `/transactions`. Pestañas `Gasto`, `Ingreso` y `Transferir` (entre cuentas propias, con mensaje informativo, swap origen/destino y previsualización de saldos) |
| `EditTransactionModal` | `isOpen, onClose, transaction, accounts, onSuccess, onOpenNewCategory, categoryUpdateHash` | PUT `/transactions/:id` (soporta gastos, ingresos y transferencias entre cuentas; monto deshabilitado si `is_split`); DELETE `/transactions/:id` |
| `SplitTransactionModal` | `isOpen, onClose, transaction, categories, onSplitSuccess` | Si ya está dividida, carga las hijas con GET `/transactions?parent_id=`. "Cargar historia": GET `/transactions/history/splits?description=`. Usa `SearchableSelect` en categoría por parte |
| `AccountModal` | `isOpen, onClose, onSuccess` | POST `/accounts` |
| `EditAccountModal` | `isOpen, onClose, account, onSuccess` | PUT `/accounts/:id {name, balance}` |
| `CategoriesModal` | `isOpen, onClose, onSuccess, zIndexClass='z-[60]'` | Crea una categoría: POST `/categories {name, icon, color, budget_type}`. Selector de 20 iconos Fa y colores |
| `CategoryListModal` | `isOpen, onClose, onOpenNewCategory, updateHash` | Lista, edita (abre `EditCategoryModal`) y borra categorías |
| `EditCategoryModal` | `isOpen, onClose, category, onSuccess` | PUT `/categories/:id` |
| `ImportBudgetModal` | `isOpen, onClose, onSuccess, month` | Dos pasos: subir (drag&drop) → `/budget/analyze-file` → previsualizar y editar → `/budget/save-imported` |
| `ItemHistoryModal` | `isOpen, onClose, concept, budgetGroupId` | GET `/budget/items/history`. Gráfico recharts de estimado vs real por mes |
| `ManageGroupsModal` | `isOpen, onClose, onSuccess` | GET `/budget/groups` y DELETE `/budget/groups/:id`, con advertencia si `itemsCount > 0` |
| `Sidebar` | `isOpen, onClose` | Navegación. Botón "Asistente IA" (emite `open-ai-chat`). Enlace a Admin si el usuario es admin. Logout |
| `MobileNavbar` | — | Barra inferior en móvil (`lg:hidden`) |
| `PinLock`, `ProtectedRoute`, `AdminRoute` | `children` | ver arriba |
| `Skeleton` | `className` | placeholder `animate-pulse` |

## Convenciones de UI
- **Estilo neumórfico** sobre el fondo `#F0F2F5`. Usa las clases `neu-card`, `neu-button`, `neu-input` y `neu-inset-panel` de `index.css`. Color de acento: `primary` (#13ec80) y `primary-dark`. Los gastos van en rojo (`red-500`).
- **Iconos:**
  - UI general: `<span className="material-symbols-outlined">icon_name</span>` (fuente cargada por CDN en `index.html`).
  - Categorías: `iconMap` con 20 iconos de `react-icons/fa`, **duplicado** en Dashboard, Transactions y 6 modales (Transaction, EditTransaction, Split, Categories, CategoryList, EditCategory). Si el icono no está en el mapa, se muestra el Material Symbol `work`.
- **Toasts:** `import toast from 'react-hot-toast'`.
- **Moneda:** helper compartido `formatCLP` en `src/utils/currency.js` (CLP sin decimales) e input `CurrencyInput` para montos.
- **Fechas:** para evitar el corrimiento por zona horaria se usa `t.date.split('T')[0] + 'T00:00:00'`. Reports no lo hace.
- **Responsive:** mobile-first con breakpoint `lg` para el layout (Sidebar fijo en desktop, header y barra inferior en móvil). Las acciones de fila se ven siempre en móvil y solo al hacer hover en desktop.
- **Modales:** `fixed inset-0` con backdrop `bg-slate-900/50 backdrop-blur-sm`. z-index entre `z-50` y `z-[120]`. Los modales anidados (crear categoría desde otro modal) usan `zIndexClass`.
- Las confirmaciones destructivas usan `window.confirm` (a veces doble).
