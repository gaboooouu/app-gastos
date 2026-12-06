# Arquitectura

## Diagrama general

```mermaid
flowchart LR
  subgraph Browser["Frontend React (Vite, :3000)"]
    UI["Pages + Components"] --> AX["apiClient (axios + JWT)"]
    AUTH["AuthContext + localStorage"] --> AX
  end
  AX -->|"HTTP /api/*"| API["Express 5 (server.js, :4000)"]
  API --> MW["authenticateToken / isAdmin"]
  MW --> CTRL["controllers/*"]
  CTRL --> ORM["Sequelize models"]
  ORM --> DB[("SQLite local | PostgreSQL prod")]
  CTRL --> GEM["Google Gemini (@google/genai)"]
  CTRL --> NOTIF["services/notificationService"] --> MAIL["services/emailService (SMTP nodemailer)"]
```

Patrón backend: **routes → controllers → models**. No hay capa de servicios para el dominio, salvo email/notificaciones. La lógica vive en los controllers.

## Estructura de carpetas (archivos relevantes)

```
App de gastos/
├── AGENTS.md                 ← entrada para IA
├── docs/ai/                  ← esta documentación
├── .gitignore                ← ignora node_modules, dist, *.sqlite, .env*, *.zip, logs, .vscode
├── Backend/
│   ├── server.js             ← bootstrap Express: helmet, compression, morgan, CORS, rutas, error handler, ALTER TABLEs SQLite, sync(), listen
│   ├── config/database.js    ← elige dialecto: DATABASE_URL → Postgres | DB_NAME → Postgres | si no → SQLite (Backend/database.sqlite)
│   ├── middlewares/auth.js   ← authenticateToken (Bearer JWT → req.user={id,email,role}), isAdmin, JWT_SECRET
│   ├── models/               ← User, Account, Category, Transaction, Setting, BudgetGroup, BudgetItem, BudgetItemCategory, AiChatMessage; index.js define relaciones
│   ├── routes/               ← un router por recurso (ver api-reference.md)
│   ├── controllers/
│   │   ├── authController.js        ← register (+ seed de categorías y grupos por defecto), login, me, deleteAccount
│   │   ├── accountController.js     ← CRUD cuentas
│   │   ├── balanceController.js     ← suma de saldos del usuario
│   │   ├── transactionController.js ← CRUD movimientos, ajuste de saldo (crear/editar/borrar), split, historial de splits
│   │   ├── categoryController.js    ← CRUD categorías
│   │   ├── budgetController.js      ← presupuesto mensual, cálculo del "real", grupos/ítems, importar mes anterior, historial de ítem
│   │   ├── budgetImportController.js← analizar archivo con Gemini (JSON schema) + guardar importación
│   │   ├── iaController.js          ← asistente IA con function calling (≈720 líneas, el archivo más grande del backend)
│   │   ├── settingsController.js    ← settings clave/valor, hash/verificación de PIN, reset de datos, borrar movimientos por rango de fechas
│   │   └── adminController.js       ← stats globales, lista de usuarios, cambio de rol, borrado de usuario
│   ├── services/
│   │   ├── notificationService.js   ← checkAndNotifySpending(userId): límite semanal libre, alertas 90%/100%
│   │   └── emailService.js          ← sendLimitNotification (HTML inline, SMTP 465 secure)
│   ├── check_db.js, debug_history.js, list_groups.js, seed_history.js, seed_march.js, test_history_api.js
│   │                                ← scripts sueltos de debug/seed (NO forman parte de la app; IDs hardcodeados)
│   ├── *.json (accounts_debug, accs, cats, debug, debug_tx, trans, webhooks)  ← volcados de debug / ejemplos de payload Fintoc
│   └── *.zip, database.sqlite(.old)  ← backups/artefactos locales (ignorados por git)
└── frontend/
    ├── index.html            ← carga fuentes Inter + Material Symbols (CDN)
    ├── vite.config.js        ← plugin react, server.port 3000
    ├── tailwind.config.js    ← colores primary #13ec80, primary-dark #0ea85d, background-light #F0F2F5; darkMode 'class' (no se usa)
    ├── public/.htaccess      ← rewrite SPA → index.html (Apache/cPanel)
    ├── src/main.jsx          ← createRoot + StrictMode
    ├── src/App.jsx           ← router y layout (ver frontend.md)
    ├── src/index.css         ← Tailwind + clases neumórficas: neu-card, neu-button, neu-input, neu-inset-panel, hide-scrollbar, custom-scrollbar
    ├── src/api/axios.js      ← apiClient: baseURL VITE_API_URL || http://localhost:4000/api; inyecta JWT; 401 → logout + /login
    ├── src/context/AuthContext.jsx ← sesión, sync de settings a localStorage, expiración de 24h sin PIN
    ├── src/pages/            ← Dashboard, Accounts, Transactions, Budget, Reports, Settings, Info, AiChat (widget), AdminDashboard, Login, Register
    ├── src/components/       ← modales (Transaction, EditTransaction, Split, Account, EditAccount, Categories, CategoryList, EditCategory, ImportBudget, ItemHistory, ManageGroups), Sidebar, MobileNavbar, PinLock, ProtectedRoute, AdminRoute, Skeleton
    ├── w.json                ← copia idéntica de Backend/webhooks.json (basura)
    └── build.log, build_utf8.txt, *.zip ← artefactos viejos
```

## Variables de entorno

**Backend (`Backend/.env`)**

| Variable | Uso |
|---|---|
| `NODE_ENV` | `production` activa CORS estricto, logs `combined` y oculta los mensajes de error |
| `PORT` | Puerto (por defecto 4000) |
| `JWT_SECRET` | Firma JWT. **Obligatorio en producción** (`NODE_ENV=production`); en desarrollo usa fallback con warning si no está en `.env` |
| `DATABASE_URL` o `DB_NAME`/`DB_USER`/`DB_PASS`/`DB_HOST`/`DB_PORT`, `DB_SSL` | PostgreSQL. Si faltan, se usa SQLite |
| `GEMINI_API_KEY` | Asistente IA e importador |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, `NOTIFICATION_EMAIL` | Emails de alerta (`NOTIFICATION_EMAIL` es el fallback del destinatario) |

**Frontend (`frontend/.env`)**: `VITE_API_URL` (incluye `/api`). Ver plantillas en `Backend/.env.example` y `frontend/.env.example`.

## CORS

Orígenes permitidos en producción: `localhost:3000`, `localhost:5173`, `127.0.0.1:5500` y `https://app-gastos.raydot.cl`. En desarrollo se permite cualquier origen. Las peticiones sin `Origin` también se permiten.

## Despliegue

Desplegado en VPS propio con **Coolify** (redeploy automático al hacer push a `main`):
- **Frontend (`app-gastos-frontend`):** `https://app-gastos.raydot.cl` (build Vite, incluye `public/.htaccess` de respaldo para rewrite SPA).
- **Backend (`app-gastos-backend`):** `https://finvue.raydot.cl` (health check en `GET /health`, `trust proxy = 1`).
- **Base de datos:** **PostgreSQL** gestionada en Coolify.
- Los `.zip` locales son respaldos antiguos (ignorados por git).

## Historia relevante (git)

1. Commit inicial → asistente IA con voz, splits e historial → refresco en tiempo real vía evento `transaction-updated`.
2. **Portal admin y remoción de Fintoc y webhooks** (`2553901` y limpieza posterior de Fintoc y notificaciones Android).
3. Categorías creadas por IA, *agent loop* de herramientas, importador de presupuestos con IA y gestión de grupos de presupuesto (último commit).
