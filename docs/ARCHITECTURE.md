# Architecture and file explanations

## Request flow

Browser (React) → REST API (Express) → Prisma ORM → PostgreSQL → JSON response → React view.

PostgreSQL stores application records. Prisma manages database access, transactions, migrations and generated database-client types.

## Data model

The database uses the Prisma schema at:

server/prisma/schema.prisma

The PostgreSQL migration history is stored in:

server/prisma/migrations/

- users: employee identity, password hash, role and active flag.
- auth_sessions: session IDs and expiry.
- projects: event or collection information, author and optional thumbnail reference.
- project_locations: primary and backup drive locations.
- storage_devices: physical drive labels, type, capacity, used bytes, status, serial and notes.
- event_types: project classifications.
- tags and project_tags: many-to-many project tagging.
- password_reset_requests: password recovery requests.

The database uses PostgreSQL foreign keys, unique constraints and indexes.

API validation requires exactly one primary copy and restricts duplicate copy types and drives within a project.

Project changes and related location/tag changes use Prisma transactions.

## Backend file guide

| File                      | Responsibility                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| src/server.js             | Validate configuration, check database connectivity, start HTTP listener and shut down cleanly. |
| src/app.js                | Compose middleware, routes and error handling.                                                  |
| src/config/env.js         | Load private server/.env and resolve application configuration.                                 |
| src/config/prisma.js      | Prisma Client instance for PostgreSQL.                                                          |
| src/middleware/auth.js    | Validate JWT, active session/user and permissions.                                              |
| src/routes/auth.js        | Login, logout, current user and login throttling.                                               |
| src/routes/projects.js    | Project CRUD and private thumbnail handling.                                                    |
| src/services/projects.js  | Project relationships, search and child-record updates.                                         |
| src/routes/catalog.js     | Device, user, tag and event-type endpoints.                                                     |
| src/utils/validation.js   | Zod schemas for input validation.                                                               |
| prisma/schema.prisma      | PostgreSQL data model.                                                                          |
| prisma/migrations         | Versioned PostgreSQL schema migrations.                                                         |
| prisma/seed.js            | Initial event-type and tag reference data.                                                      |
| scripts/check-postgres.js | Check PostgreSQL connectivity.                                                                  |
| scripts/create-admin.js   | Create an administrator using Prisma.                                                           |

## Database migration

Use:

```powershell
npm run db:migrate
```

This executes Prisma migration deployment followed by the idempotent reference-data seed.

Do not edit the database directly to make schema changes. Update schema.prisma, create a Prisma migration in development, and commit the migration files.
