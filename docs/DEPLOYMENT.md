# Deployment guide — PostgreSQL

No online accounts, services or secrets are created by this source archive.

## Architecture

React frontend → HTTPS Express API → Prisma ORM → PostgreSQL.

The database must use persistent storage. Thumbnail files also require persistent storage independent of temporary application deployments.

## 1. PostgreSQL database

Choose a PostgreSQL provider after checking:

- Pricing and storage limits.
- TLS requirements.
- Connection limits.
- Region and latency.
- Backup and retention policies.
- Availability and recovery options.

Create an empty database and a restricted application user.

Configure the backend using DATABASE_URL.

Example:

```env
DATABASE_URL="postgresql://APP_USER:APP_PASSWORD@HOST:5432/DATABASE_NAME?sslmode=require"
```

Use the connection string supplied by your provider. Do not disable TLS certificate validation to work around connection errors.

## 2. Apply database migrations

From an authorized deployment environment, run:

```powershell
npm run db:migrate
```

This applies pending Prisma migrations and seeds reference data.

Do not use `prisma db push` as a replacement for production migration history.

Create the administrator separately:

```powershell
npm run admin:create
```

## 3. Render API

- Connect your repository.
- Root directory: repository root.
- Build command: `npm ci`.
- Start command: `npm start`.
- Set NODE_ENV=production.
- Set HOST=0.0.0.0.
- Set DATABASE_URL.
- Set JWT_SECRET.
- Set CLIENT_URL to the exact frontend HTTPS origin.
- Set TRUST_PROXY only according to the trusted proxy configuration.
- Apply database migrations deliberately before serving application traffic.

## 4. Thumbnail persistence

The implementation stores private WebP files in UPLOAD_DIR.

A temporary or ephemeral application filesystem is unsuitable for company thumbnails.

Use a persistent disk or implement a private object-storage adapter before production deployment.

For a persistent disk mounted at `/var/data`, configure:

```env
UPLOAD_DIR=/var/data/thumbnails
```

## 5. Frontend deployment

Build the React application:

```powershell
npm run build
```

Publish `client/dist`.

Set VITE_API_URL to the public API URL followed by `/api`.

Never put database credentials, JWT secrets or other private values in VITE\_ variables.

## 6. Acceptance checks

Verify:

- Login and logout.
- Session revocation.
- User deactivation.
- User permissions.
- Project creation and partial updates.
- Primary and backup locations.
- Search and date filters.
- Thumbnail upload and retrieval.
- Database persistence after restart.
- Thumbnail persistence after restart.

Keep PostgreSQL inaccessible to arbitrary public clients. Use strong credentials and provider-supported network restrictions.

## 7. Data preservation

Back up PostgreSQL and the thumbnail directory.

A database backup alone does not preserve the thumbnail files.

Test restoration before relying on backups for recovery.

Physical media stored on archive drives are separate from application database backups.
