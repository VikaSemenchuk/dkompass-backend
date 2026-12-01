# DKompass: Backend

Two independent Express + TypeScript services sharing one MongoDB cluster and one JWT secret.

| Service | Folder | Port | Responsibility |
| --- | --- | --- | --- |
| Auth | `auth/` | 5002 | Registration, login, email codes |
| API | `api/` | 5001 | PVOG data, flows, chat |

## Quick start

```bash
(cd auth && npm install && cp .env.example .env)
(cd api && npm install && cp .env.example .env)
```

Use the same `JWT_SECRET` in both `.env` files. Never commit `.env`.
