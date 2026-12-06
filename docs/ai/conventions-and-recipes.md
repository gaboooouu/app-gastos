# Convenciones y recetas

## Convenciones de código

### Backend
- **CommonJS** (`require`/`module.exports`). Los controllers exportan funciones `async (req, res)`, con dos estilos mezclados: `const fn = ...; module.exports = {fn}` y `exports.fn = ...` (en los controllers de presupuesto).
- Cada handler tiene su propio `try/catch` y responde `res.status(xxx).json({ error: 'mensaje en español' })`. Hay mensajes en inglés en código antiguo (accounts, transactions).
- **Aislamiento por usuario:** `where: { ..., user_id: req.user.id }` en **cada** consulta. Para BudgetItem se hace `include: [{ model: BudgetGroup, as: 'group', where: { user_id } }]`.
- Las operaciones que tocan saldo o varias tablas usan `const t = await sequelize.transaction()` y pasan `{ transaction: t }` a todas las queries, con `commit`/`rollback`.
- Los DECIMAL se convierten con `parseFloat()` antes de operar. Los montos se guardan en positivo (`Math.abs`).
- Nombres en BD en `snake_case` (`user_id`, `budget_month`), salvo `BudgetGroup.textColor` y los timestamps.
- Logs con `console.error`/`console.log` y emojis. No hay logger estructurado.

### Frontend
- Componentes funcionales con `export default function Nombre(props)` y hooks. Archivos `.jsx` en PascalCase.
- HTTP **solo** mediante `apiClient` (`import apiClient from '../api/axios'`), con rutas sin `/api`.
- Feedback al usuario con `toast.success/error` (`react-hot-toast`). Si hay mensaje del backend: `error.response?.data?.error`.
- Tras mutar datos, llamar a `onSuccess()` (refresco local) y/o emitir `transaction-updated`.
- Estilos solo con Tailwind y las clases `neu-*`. No hay CSS modules ni styled-components.
- Textos visibles en español (Chile).

## Recetas

### Agregar un endpoint
1. Crear el handler en `Backend/controllers/<recurso>Controller.js`, filtrando por `req.user.id`.
2. Registrarlo en `Backend/routes/<recurso>.js`.
3. Si es un recurso nuevo: `app.use('/api/<recurso>', authenticateToken, router)` en `server.js`.
4. Documentarlo en `docs/ai/api-reference.md`.

### Agregar una columna a un modelo
1. Agregar el campo en `Backend/models/<Modelo>.js`.
2. Agregar en `server.js → bootServer()` (bloque `isSqlite`):
   `await sequelize.query("ALTER TABLE <Tabla> ADD COLUMN <col> <TIPO>;").catch(() => {});`
3. En PostgreSQL de producción, agregar la columna a mano (no hay migraciones ni `sync({alter})`).
4. Actualizar `docs/ai/data-model.md`.

### Agregar un modelo nuevo
1. Crear `models/X.js` con `sequelize.define` e incluir `user_id`.
2. En `models/index.js`: importarlo, crear `User.hasMany(X, { foreignKey:'user_id', onDelete:'CASCADE' })` y `X.belongsTo(User)`, y exportarlo.
3. Incluir su borrado en `authController.deleteAccount`, `adminController.deleteUser` y (si aplica) `settingsController.resetAllData`.

### Agregar una página
1. Crear `frontend/src/pages/X.jsx`.
2. Agregar `<Route path="/x" element={<X/>}/>` dentro del `<Routes>` interno de `App.jsx`.
3. Agregar un `NavLink` en `Sidebar.jsx` (y en `MobileNavbar.jsx` si es una página principal).
4. Si muestra movimientos o saldos, escuchar `transaction-updated` para refrescarse.

### Agregar un setting de usuario
- Backend: no requiere cambios (`POST /settings` acepta cualquier clave). Los valores se guardan como string.
- Frontend: leerlo en `fetchSettings` y guardarlo en `handleSaveSettings` de `Settings.jsx`. Si se necesita antes de renderizar (como el PIN), sincronizarlo a localStorage en `AuthContext` (en `initializeAuth` y en `login`).
- Documentarlo en `business-rules.md §6`.

### Agregar un icono de categoría
Agregarlo al import de `react-icons/fa` y al `iconMap` en **todos** los archivos que lo duplican (Dashboard, Transactions, TransactionModal, EditTransactionModal, SplitTransactionModal, CategoriesModal, CategoryListModal, EditCategoryModal), y a la lista `icono_sugerido` del tool `crearCategoria` en `iaController.js`. Lo ideal es extraerlo primero a un `src/utils/icons.jsx`.

### Agregar una herramienta al asistente IA
Ver [ai-features.md](ai-features.md#consideraciones-al-modificar-la-ia).

## Verificación
- No hay tests automatizados. Para verificar:
  - `cd frontend; npm run lint` y `npm run build`.
  - Levantar el backend y probar los endpoints con el JWT de un usuario de prueba.
- Los scripts `Backend/seed_*.js` y `debug_*.js` usan IDs hardcodeados de una BD local antigua. No confiar en ellos.
