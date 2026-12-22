# Media Archive Tracking System

A complete source project for a company catalog of physical HDD/SSD media. Photos, footage, and editing project files remain on your drives. Only metadata and small reference images are stored by this application.

**Start with [START_HERE_WINDOWS.md](START_HERE_WINDOWS.md).**

## Included
- React + Vite + Tailwind responsive frontend, Axios, React Router.
- Express REST API and MySQL schema with a migration runner.
- Login/logout, bcrypt password hashing, JWTs with revocable database sessions.
- Admin, cinematographer, and editor roles. Staff can create and search projects; only owners/admins can edit them.
- Device inventory, capacity, manual usage, status, and device project pages.
- Project CRUD, one primary and optional backup location on different drives.
- Search by client/project/event type/date/drive/folder/tag; combined filters and pagination.
- Private thumbnails: JPEG/PNG/WebP, max 2 MB and 20 megapixels, decoded and re-encoded to WebP.
- Admin user creation, password resets, deactivation, tags, and event types.
- Dashboard, loading/error/empty states, mobile layout, tests, and deployment notes.

## Read next
- [Software Requirements Specification (PDF)](docs/SRS.pdf)
- [Go-Live & Hosting Plan (PDF)](docs/Go-Live-and-Hosting-Plan.pdf) — recommended hosting, backups, step-by-step deployment
- [Architecture and file explanations](docs/ARCHITECTURE.md)
- [REST API reference](docs/API.md)
- [Cloud deployment](docs/DEPLOYMENT.md)
- [Testing and verification](docs/TESTING.md)

## Commands (run from project root)
| Command | Purpose |
|---|---|
| `npm ci` | Install locked dependencies for both workspaces |
| `npm run db:migrate` | Apply database migrations |
| `npm run admin:create` | Interactively create an initial administrator |
| `npm run dev` | Start API and frontend together |
| `npm run build` | Build frontend into client/dist |
| `npm start` | Start only the API |
| `npm test` | Run validation and permission unit tests |
| `npm run test:integration` | Run API tests against a dedicated empty test database |

## Deliberate MVP decisions
- The login token is held in React memory, never browser persistent storage. Reloading or opening another tab requires login again. Normal in-app navigation preserves the session. Sessions expire after eight hours; logout revokes the current session in MySQL.
- Accounts are created by admins; there is no public signup, password recovery email, or MFA.
- Drive capacity uses decimal units: 1 TB = 1,000 GB; available space is calculated.
- Backup entries are metadata; copying and verifying actual media is an employee task.
- Deactivate users instead of deleting authors. Devices/tags/event types referenced by projects cannot be deleted.
- Only one primary and one optional backup are accepted by V1. The relation table can be extended later.
- Cloud hosting is documented, not provisioned. For Render use a persistent mounted disk for thumbnails or implement an object-storage adapter before using an ephemeral instance with real uploads.
- The app is a tested MVP source delivery, not a security audit or a guarantee of production suitability. Review deployment settings and complete the acceptance checklist before storing company records.

No real credentials or company data are included. Dependencies are installed by `npm ci`; node_modules is deliberately excluded from the ZIP.
