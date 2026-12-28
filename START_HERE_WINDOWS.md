# Start here — Windows + PostgreSQL

## 1. Requirements

Install:

- Node.js 22.12 or newer.
- PostgreSQL 16 or newer.
- Git (optional).
- Visual Studio Code (recommended).

Open PowerShell in the project root.

Install dependencies:

```powershell
npm ci
```

Create local environment files:

```powershell
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

## 2. Create the PostgreSQL database

Open PostgreSQL using pgAdmin or psql.

Connect as a PostgreSQL administrator and execute:

```sql
CREATE USER media_archive_app
WITH PASSWORD 'REPLACE_WITH_YOUR_OWN_STRONG_PASSWORD';

CREATE DATABASE media_archive
OWNER media_archive_app;
```

Do not use the application database for integration tests.

Create a separate test database:

```sql
CREATE DATABASE media_archive_test
OWNER media_archive_app;
```

If either database or user already exists, inspect it rather than dropping or recreating it.

## 3. Configure server/.env

Set the following values:

```env
NODE_ENV=development
PORT=5000
HOST=127.0.0.1
CLIENT_URL=http://localhost:5173

DATABASE_URL="postgresql://media_archive_app:YOUR_PASSWORD@127.0.0.1:5432/media_archive?schema=public"

JWT_SECRET=PASTE_GENERATED_VALUE_HERE
UPLOAD_DIR=uploads/thumbnails
TRUST_PROXY=0
```

Replace YOUR_PASSWORD with the actual PostgreSQL application-user password.

For a password containing special URL characters, URL-encode those characters in DATABASE_URL.

Generate a secure JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Keep server/.env private. Never commit it.

Leave client/.env as:

```env
VITE_API_URL=/api
```

## 4. Create the database tables and reference data

Run:

```powershell
npm run db:migrate
```

This command:

1. Applies pending Prisma migrations.
2. Seeds the initial event types.
3. Seeds the initial tags.

The command is safe to rerun because the seed operation skips existing reference records.

Create the first administrator:

```powershell
npm run admin:create
```

The script prompts for the administrator name, email and password.

## 5. Check the PostgreSQL connection

Run:

```powershell
npm run db:check
```

Expected result:

```text
PostgreSQL connection successful.
```

## 6. Start the application

```powershell
npm run dev
```

Open:

http://localhost:5173

The API runs at:

http://127.0.0.1:5000

## 7. Run automated tests

Run the normal test suite:

```powershell
npm test
```

For integration testing, configure the dedicated test database first.

In PowerShell:

```powershell
$env:DATABASE_URL = "postgresql://media_archive_app:YOUR_PASSWORD@127.0.0.1:5432/media_archive_test?schema=public"
$env:RUN_DB_TESTS = "1"

npm run db:migrate
npm run test:integration

Remove-Item Env:DATABASE_URL
Remove-Item Env:RUN_DB_TESTS
```

The integration test requires a database name ending in `_test`.

Do not run integration tests against the production database.

## 8. Understand the folders

- client: React frontend.
- server: Express API and Prisma database access.
- server/prisma/schema.prisma: database model definitions.
- server/prisma/migrations: PostgreSQL migration history.
- server/prisma/seed.js: initial reference data.
- server/uploads/thumbnails: locally stored thumbnail images.
- docs: architecture, API, testing and deployment documentation.

For a code reading path, start with:

client/src/main.jsx → client/src/App.jsx → client/src/pages/Projects.jsx

Then follow a request through:

server/src/app.js → server/src/routes/projects.js → server/src/services/projects.js → server/src/config/prisma.js

## Common problems

| Symptom                   | What to check                                                  |
| ------------------------- | -------------------------------------------------------------- |
| ECONNREFUSED              | Confirm PostgreSQL is running and the port is correct.         |
| Authentication failed     | Check the PostgreSQL username and password in DATABASE_URL.    |
| Database does not exist   | Create media_archive using PostgreSQL.                         |
| Table does not exist      | Run npm run db:migrate.                                        |
| Prisma client error       | Run npx prisma generate --schema server/prisma/schema.prisma.  |
| JWT secret error          | Generate a secure JWT_SECRET.                                  |
| Port already in use       | Stop the other process or change the application port.         |
| Thumbnail upload rejected | Use a valid JPEG, PNG or WebP within the application's limits. |
