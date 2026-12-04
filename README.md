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
| `npm run seed:translations` | Load the translations from `data/` into MongoDB (run after `npm run seed`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled build |

### Data model

Five collections, linked by references:

```
situations  <──  categories  <──  services
 (level 1)        (level 2)        (level 3, PVOG)
```

| Collection | Key fields | Notes |
| --- | --- | --- |
| `situations` | `key`, `name`, `description`, `intentExamples` | `key` is unique, e.g. `situation.umzug-wohnen` |
| `categories` | `key`, `name`, `description`, `intentExamples`, `situationId` | `situationId` references `situations._id` |
| `services` | `pvogId`, `name`, `teaser`, `description`, `details`, `categoryId`, `previousStep`, `mayBeRelevant`, `fetchedAt` | `pvogId` is the PVOG identifier (unique); `categoryId` references `categories._id` |
| `servicetranslations` | `serviceId`, `lang`, `name`, `teaser`, `description`, `simple`, `translatedAt` | One document per service and language. `serviceId` references `services._id`. Unique index `{ serviceId, lang }` |
| `graphtranslations` | `key`, `entityType`, `lang`, `name`, `description`, `translatedAt` | One document per situation or category and language. `entityType` is `situation` or `category`. Unique index `{ key, entityType, lang }` |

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

### Translations

The German originals stay in `situations`, `categories` and `services` and are never changed. Translations (English `en`, Ukrainian `uk`) are stored in separate collections and are applied on top of the original in memory.

The translations are made by AI, so the frontend must show a label "AI translation" when `isAiTranslated` is `true`.

Source files in `api/data/`:

| File | Content |
| --- | --- |
| `translations_uk.json`, `translations_en.json` | Services: `pvogId`, `name`, `teaser`, `description`, `simple` |
| `graph_translations_uk.json`, `graph_translations_en.json` | Situations and categories: `key`, `entityType`, `name`, `description` |

Load them after the main seed:

```bash
cd api
npm run seed
npm run seed:translations
```

Expected output: `Translations seed done: 62 service translations, 18 graph translations`. Entries with an unknown `pvogId` or `key` are skipped and listed in the console. The script is safe to run repeatedly (upsert).

Translated: scenario "Umzug & Wohnen" (31 services) and its 9 graph elements.

### Endpoints

Base path: `/api`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/graph` | Whole tree: `{ lang, isAiTranslated, situations, categories, services }`. Services are returned without `details` and `description`. |
| `GET` | `/api/services/:_id` | One full service by its MongoDB `_id`. Returns `404` with `{ "error": "Service not found" }` if it does not exist. |

Relations in the responses: `category.situationId` equals `situation._id`, and `service.categoryId` equals `category._id` (ids are strings in JSON).

`description` and `details` contain HTML from PVOG. Sanitize it on the frontend before rendering.

#### Language parameter

Both endpoints accept `?lang=de|en|uk`.

| Value | Result |
| --- | --- |
| `de` or no parameter | German original |
| `en`, `uk` | Original with translated fields applied on top |
| anything else | `400` with `{ "error": "Invalid lang. Use de, en or uk." }` |

Translated fields: `name`, `teaser`, `description` and `simple` (only for a single service). All other fields, including `details` and `fetchedAt`, stay as in the original. `details` is not translated yet and is always German.

Response fields:

| Field | Meaning |
| --- | --- |
| `lang` | Language actually returned (`de`, `en` or `uk`) |
| `isAiTranslated` | `true` for `en` and `uk`, `false` for `de` |
| `translationMissing` | `true` only when a translation was requested but does not exist, so the German original is returned |

Fallback: if there is no translation, the German original is returned. In `/api/graph` the fallback works per item, so an element without a translation stays German while the rest is translated.

Examples:

```bash
curl "http://localhost:5001/api/graph?lang=uk"
curl "http://localhost:5001/api/services/<_id>?lang=en"
```

### Project structure

```
api/
  data/              source JSON files (l1_, l2_, l3_)
  src/
    app.ts           Express app entry point
    db.ts            MongoDB connection
    models/          Mongoose models, imported through the #models alias
    routes/          Express routes, imported through the #routes alias
    schemas/         zod schemas for validating requests, imported through the #schemas alias
    scripts/
      seed.ts              database seeding script
      seedTranslations.ts  translations seeding script
```
