# Testing and verification

## Current verification status

The PostgreSQL migration must be tested against the actual target PostgreSQL installation.

Do not treat skipped integration tests as passing tests.

## Unit tests

From the project root:

```powershell
npm test
```

## PostgreSQL connection check

```powershell
npm run db:check
```

Expected output:

```text
PostgreSQL connection successful.
```

## Database integration tests

Integration tests insert and delete records.

Use a separate database named `media_archive_test`, never the production database.

### 1. Create the test database

Using PostgreSQL administrator access:

```sql
CREATE DATABASE media_archive_test
OWNER media_archive_app;
```

If the database already exists, inspect it instead of dropping it.

### 2. Configure the test connection

From PowerShell in the project root:

```powershell
$env:DATABASE_URL = "postgresql://media_archive_app:YOUR_PASSWORD@127.0.0.1:5432/media_archive_test?schema=public"
$env:RUN_DB_TESTS = "1"
```

### 3. Apply migrations

```powershell
npm run db:migrate
```

### 4. Run integration tests

```powershell
npm run test:integration
```

### 5. Clear temporary environment variables

```powershell
Remove-Item Env:DATABASE_URL
Remove-Item Env:RUN_DB_TESTS
```

Integration tests are skipped unless:

- RUN_DB_TESTS is set to `1`.
- DATABASE_URL points to a database whose name ends in `_test`.

If tests are skipped, this is not a passing integration result.

## Production build

```powershell
npm run build
```

## Prisma validation

```powershell
npx prisma validate --schema server/prisma/schema.prisma
npx prisma generate --schema server/prisma/schema.prisma
```

## Manual acceptance checklist

- Admin can register drives and manage users.
- Staff can create and search projects.
- Project partial updates preserve omitted attributes.
- A project's backup uses another drive.
- Searching by folder or drive finds the correct project.
- Date ranges and combined filters return expected results.
- Thumbnail retrieval without authorization returns 401.
- Deactivation and password reset invalidate sessions.
- Logout prevents replay of the old token.
- Referenced drives, tags and event types cannot be deleted.
- Records and thumbnails remain available after restarting the API.
- The frontend works on desktop and mobile.

## Final verification

Before declaring the migration complete:

1. Run unit tests.
2. Run integration tests against PostgreSQL.
3. Run the production build.
4. Check that Prisma migrations are applied.
5. Search the repository for remaining MySQL dependencies.
