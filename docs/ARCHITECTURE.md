# Architecture and file explanations

## Request flow
Browser (React) → REST API (Express) → parameterized MySQL queries → JSON response → React view.

MAMP runs MySQL during Windows development. MAMP/PHP/Apache do not process this application's API requests. Express is a separate Node process.

## Data model
```mermaid
erDiagram
 USERS ||--o{ PROJECTS : creates
 USERS ||--o{ AUTH_SESSIONS : signs_in
 EVENT_TYPES ||--o{ PROJECTS : classifies
 PROJECTS ||--|{ PROJECT_LOCATIONS : locates
 STORAGE_DEVICES ||--o{ PROJECT_LOCATIONS : holds
 PROJECTS ||--o{ PROJECT_TAGS : labels
 TAGS ||--o{ PROJECT_TAGS : categorizes
```

- users: employee identity, bcrypt hash, role and active flag.
- auth_sessions: session IDs and expiry; a signed JWT must also match a live database session. Logout removes the session. Account deactivation and password reset revoke sessions.
- projects: a single record describing an event or collection, its author, and optional thumbnail reference.
- project_locations: a primary/backup drive and relative folder for that project. Different folders can be used for each physical copy.
- storage_devices: stable physical labels, type, capacity, used bytes, status, serial and notes. Free space is derived.
- event_types: one classification per project.
- tags / project_tags: a many-to-many relationship. No comma-separated tag storage.
- schema_migrations: tracks applied SQL migration filenames.

Every SQL relation uses InnoDB foreign keys. API validation requires exactly one primary copy; unique keys restrict duplicate copy types and drives within a project. Project plus location/tag changes use transactions. The schema does not itself enforce the cross-row existence of a primary location; write through the API.

## Backend file guide
| File | Responsibility |
|---|---|
| src/server.js | Validate configuration, check database connectivity, start HTTP listener, shut down cleanly. |
| src/app.js | Compose middleware/routes, dashboard, consistent error responses. |
| src/config/env.js | Load private server/.env, resolve storage paths. |
| src/config/db.js | MySQL connection pool and transaction helper. |
| src/middleware/auth.js | Validate JWT, active session/user, admin/ownership checks. |
| src/routes/auth.js | Login, logout, current user, login throttling. |
| src/routes/projects.js | Project CRUD and private thumbnail handling. |
| src/services/projects.js | Join project locations/tags; build parameterized search; save child rows. |
| src/routes/catalog.js | Device, user, tag and event-type endpoints. |
| src/utils/validation.js | Zod schemas: required fields, lengths, IDs, dates, bytes, locations. |
| database/migrations/001_initial.sql | Tables, keys, indexes, initial labels. |
| scripts/migrate.js | Run each migration once; named database lock prevents simultaneous runners. |
| scripts/create-admin.js | Create a real administrator without shipped credentials. |

## Frontend file guide
| File | Responsibility |
|---|---|
| src/main.jsx | React entry, router, auth provider, final error boundary. |
| src/App.jsx | Routes and admin UI access. API separately enforces permissions. |
| src/services/api.js | Axios requests, in-memory bearer token, session-expired notification. |
| src/context/AuthContext.jsx | Current user, login and logout. |
| src/components/Layout.jsx | Responsive navigation and workspace shell. |
| src/components/UI.jsx | Reusable fields/messages, fetching, thumbnail blobs, location cards. |
| src/pages/Projects.jsx | URL query filters and paginated results. |
| src/pages/ProjectForm.jsx | Create/edit projects and both locations, then optional upload. |
| src/pages/ProjectDetail.jsx | Primary/backup locations, copy path, author and details. |
| src/pages/Devices.jsx | Inventory, manual capacity, per-drive project list. |
| src/pages/Settings.jsx | Tags/event types and administrator team management. |
| src/styles.css | Tailwind import and common visual styles. |

## Security choices and boundaries
- Passwords are bcrypt hashes. Password inputs have byte-length limits to avoid silent bcrypt truncation.
- JWTs have issuer/audience checks and HS256 algorithm restriction. Expired/revoked/disabled sessions fail even with a valid signature.
- Bearer tokens are not automatically attached by browsers across sites; there is no cookie authentication in this version. CORS is not authorization.
- All archive endpoints and thumbnail retrieval require authentication. No public static uploads folder is exposed.
- Uploads have size/pixel limits and are decoded, resized, stripped of metadata and encoded as WebP. Uploaded names are replaced with random UUIDs.
- Folder paths are metadata, never used as filesystem commands or traversed by the API.
- User deletion is replaced by deactivation. Linked catalogs use restrictive foreign keys.
- Concurrent saves use row locks and atomic child replacement; last successful edit wins. There is no edit-version conflict UI in V1.
- Single-process in-memory request throttling is used; clustered deployments need a shared rate-limit store.

## Teaching sequence
1. Read a component and trace its API request.
2. Inspect the corresponding route and validation schema.
3. Run the query in a database inspector using test data.
4. Change one UI field and trace it through the complete flow.
5. Run tests and make a small descriptive Git commit after each working change.
