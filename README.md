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

Requires Node.js 22.18 or newer (TypeScript files run directly, without a build step in development).

## API service (`api/`)

### Environment variables

| Variable | Description |
| --- | --- |
| `PORT` | Port of the service (default `5001`) |
| `CLIENT_URL` | Frontend origin allowed by CORS (e.g. `http://localhost:5173`) |
| `MONGODB_URI` | MongoDB connection string (without the database name) |
| `DB_NAME` | Database name |
| `JWT_SECRET` | Shared with the auth service |
| `NODE_ENV` | `development` |

### Scripts

Run from the `api/` folder.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the API with auto-restart on changes |
| `npm run seed` | Load the JSON files from `data/` into MongoDB |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled build |

### Data model

Three collections, linked by references:

```
situations  <──  categories  <──  services
 (level 1)        (level 2)        (level 3, PVOG)
```

| Collection | Key fields | Notes |
| --- | --- | --- |
| `situations` | `key`, `name`, `description`, `intentExamples` | `key` is unique, e.g. `situation.umzug-wohnen` |
| `categories` | `key`, `name`, `description`, `intentExamples`, `situationId` | `situationId` references `situations._id` |
| `services` | `pvogId`, `name`, `teaser`, `description`, `details`, `categoryId`, `previousStep`, `mayBeRelevant`, `fetchedAt` | `pvogId` is the PVOG identifier (unique); `categoryId` references `categories._id` |

Notes:

- `Service` uses `strict: false`, so every other field from PVOG (for example `onlineServiceLinks`) is stored unchanged.
- `fetchedAt` is the time of the last import and must be shown to users.
- `previousStep` is `null` or the `pvogId` of another service.
- `mayBeRelevant` holds `pvogId` values. Placeholders like `{{L3_ID}}` from the source files are dropped.

### Seeding the database

Put the source files into `api/data/`. The file name prefix decides the level:

| Prefix | Collection |
| --- | --- |
| `l1_*.json` | `situations` |
| `l2_*.json` | `categories` |
| `l3_*.json` | `services` |

Then run:

```bash
cd api
npm run seed
```

Expected output: `Seed done: 5 situations, 4 categories, 31 services`.

The seed is safe to run repeatedly: documents are matched by `key` (situations, categories) or `pvogId` (services) and updated instead of duplicated. In the files, `id` becomes `key` or `pvogId`, and `parentId` becomes an `ObjectId` reference. New files with the same prefixes are picked up automatically.

### Endpoints

Base path: `/api`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/graph` | Whole tree: `{ situations, categories, services }`. Services are returned without `details` and `description`. |
| `GET` | `/api/services/:_id` | One full service by its MongoDB `_id`. Returns `404` with `{ "error": "Service not found" }` if it does not exist. |

Relations in the responses: `category.situationId` equals `situation._id`, and `service.categoryId` equals `category._id` (ids are strings in JSON).

`description` and `details` contain HTML from PVOG. Sanitize it on the frontend before rendering.

### Project structure

```
api/
  data/              source JSON files (l1_, l2_, l3_)
  src/
    app.ts           Express app entry point
    db.ts            MongoDB connection
    models/          Mongoose models, imported through the #models alias
    routes/          Express routes, imported through the #routes alias
    scripts/
      seed.ts        database seeding script
```
