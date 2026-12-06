# Problemas conocidos, deuda técnica y trampas

> Actualizado el **2026-12-06** tras la limpieza de Fintoc/webhooks y la resolución de los bugs críticos y funcionales.
> Prioridad: 🔴 bug con impacto en datos o seguridad · 🟠 bug funcional · 🟡 inconsistencia/deuda.

## Backend

| Prio | Problema | Ubicación |
|---|---|---|
| 🟡 | `JWT_SECRET` mantiene un fallback en desarrollo si no está en `.env` (en producción `NODE_ENV=production` falla al arrancar si falta). | `middlewares/auth.js` |
| 🟡 | `user_id` es nullable en `Account` y `Transaction` por compatibilidad con registros antiguos. | `models/Account.js`, `models/Transaction.js` |
| 🟡 | No hay validación de esquema (Joi/zod), rate limiting ni suite de tests automatizados. | — |
| 🟡 | Archivos basura en el repo: `Backend/*.json` de debug, scripts `seed_*`/`debug_*`/`test_*`, `frontend/w.json`, `build.log`, `build_utf8.txt`. | raíz de Backend/frontend |

## Frontend

| Prio | Problema | Ubicación |
|---|---|---|
| 🟡 | El saldo total se calcula de 2 formas: `/balance/total` (Dashboard) y la suma en el cliente (Accounts, Transactions). | `Dashboard.jsx`, `Accounts.jsx`, `Transactions.jsx` |
| 🟡 | Hay lógica duplicada: `iconMap` (8 archivos), `formatCurrency`, el comparador de orden por fecha, el patrón `fetchData` + listener, y el payload de upsert de ítem (3 veces en Budget). | varios |
| 🟡 | Los dropdowns de acciones en tarjetas de cuentas (`Accounts`, `Dashboard`) y categorías (`CategoryListModal`) no se cierran al hacer clic afuera. | `Accounts.jsx`, `Dashboard.jsx`, `CategoryListModal.jsx` |
| 🟡 | Tailwind tiene `darkMode: 'class'`, pero no hay modo oscuro implementado. | `tailwind.config.js` |
