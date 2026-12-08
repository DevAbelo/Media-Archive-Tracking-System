# Testing and verification

## Checks completed for this delivery

| Check | Result |
|---|---|
| Dependency installation with npm | Passed; root lockfile included |
| Vite production build | Passed |
| Unit tests | 9 passed |
| SQL migration on MariaDB 10.11.14 (MySQL-compatible) | Passed |
| Migration rerun | Passed; already applied migration skipped |
| API integration test | Passed, using a dedicated temporary test database |
| Browser workflow in headless Chromium | Passed |
| Desktop viewport | Checked at 1440 px |
| Mobile project list | Checked at 390 and 320 px, no horizontal overflow |
| Mobile navigation/profile | Corrected overlap and rechecked |
| Production npm dependency audit | Zero known advisories reported at delivery |

API integration coverage includes: login, staff creation, denied unauthenticated access, denied admin operations for editors, drive registration, project with primary and backup locations, combined search on backup path/drive/tag/date, duplicate-copy validation, relational deletion protection, SQL-injection string treated as search text, project update, invalid and valid image uploads, private image retrieval, owner editing, blocked cross-owner editing/deletion, account deactivation, self-demotion prevention, dashboard, record deletion, logout and revoked-token rejection.

Browser coverage: actual frontend/API/database login, register two drives, create project with backup, search through dashboard without losing session, edit notes, logout, desktop and phone-width rendering. Synthetic QA records were used. Screenshots in `docs/previews` show test data, not a preloaded company database.

## Not verified here
- Your exact Windows/MAMP MySQL version, credentials or filesystem.
- Live Netlify/Render deployment, custom domains, remote database TLS or persistent disk configuration.
- Real phone hardware, Safari or Firefox.
- Load/stress testing, independent penetration testing or disaster recovery.

MariaDB compatibility testing does not replace running the workflow once against your MAMP MySQL installation.

## Unit tests
From the project root:

```powershell
npm test
```

## Database integration tests
These tests insert and delete test records. **Use a separate empty database ending in `_test`, never the company database.**

1. Create `media_archive_test` using your local MySQL admin, and grant your test account the schema privileges.
2. Configure server/.env for that test database, or override the database name in PowerShell. Use separate test credentials if possible.
3. Run:

```powershell
$env:DB_NAME = "media_archive_test"
npm run db:migrate
$env:RUN_DB_TESTS = "1"
npm run test:integration
Remove-Item Env:RUN_DB_TESTS
Remove-Item Env:DB_NAME
```

The integration test is skipped unless RUN_DB_TESTS=1 and the effective database name ends with `_test`. It does not start MySQL for you. If it is skipped, that is not a passing integration result. Set JWT_SECRET in server/.env before running it.

## Manual acceptance checklist
- Admin can add a drive, register a project and manage users/tags/event types.
- Editor can create a project, edit their own project and search all records.
- Editor cannot edit another creator's project, delete projects or manage drives/users.
- A project's backup must use another drive.
- Searching either folder or drive finds that project once.
- Date ranges and combined filters give expected results.
- Refresh returns to login (intentional in-memory authentication).
- Thumbnail retrieval without authorization returns 401.
- Deactivation and password reset invalidate that user's sessions.
- Logout prevents replay of the old token.
- A drive/tag/event type in use cannot be deleted.
- Restart the API and verify records and thumbnails remain available.
- Complete the same search workflow on an office phone.
