# BUZE FILMS — Media Archive Tracking System

A web app that records **what is stored on which hard drive, in which folder**, for BUZE FILMS' physical archive of HDDs and SSDs. The footage, photos and editing project files stay on the drives. The app stores only catalog information and small reference images.

> **Status:** working version 1 with BUZE FILMS branding and Ethiopian calendar support.
> The next features (copy types, "removed from drive", change history and drive scan / file search) are specified in the [SRS v1.2](docs/SRS.pdf) and are not built yet.

## What it does today
- **Drives**: register each HDD/SSD with its label, type, status, serial number and notes. Capacity and used space can be entered in **TB or GB**, and free space is calculated for you.
- **Projects**: name, client, event type, date, tags, notes, a **primary location** (drive + folder) and an optional **backup location** on another drive.
- **Reference image**: one photo per project, chosen or dragged into the photo box. Any size works: the browser shrinks it before upload, and the server strips its metadata and stores a small private WebP.
- **Search**: by client, project, event type, date, drive, folder or tag. Filters can be combined and results are paginated. Searches can be bookmarked.
- **Staff accounts**: admin, cinematographer and editor roles. Admins create accounts, reset passwords and deactivate staff. There is no public sign-up.
- **Calendar**: each user chooses **Gregorian or Ethiopian** (gear icon → Preferences). Ethiopian mode covers all 13 months, including Pagume and leap years. Dates are always stored as Gregorian, so switching never changes a record.
- **Branding**: BUZE FILMS colours, logo, Playfair Display and Inter fonts. The layout works on phones too.

## Start it on Windows (development)
You need [Node.js 22+](https://nodejs.org), [Git](https://git-scm.com) and [MAMP](https://www.mamp.info) (for MySQL).

**First time only**
1. `git clone https://github.com/DevAbelo/Media-Archive-Tracking-System.git` and open the folder.
2. `npm ci` to install everything.
3. Start MySQL in MAMP. Create a database `media_archive` and a MySQL user for the app (see [START_HERE_WINDOWS.md](START_HERE_WINDOWS.md)).
4. Copy `server/.env.example` to `server/.env` and fill in the database password and a random `JWT_SECRET`.
5. `npm run db:migrate` creates the tables. Then `npm run admin:create` creates your admin account.

**Every day**
1. Open MAMP and click **Start** (MySQL).
2. In a terminal in the project folder, run `npm run dev`.
3. Wait for `API listening on http://127.0.0.1:5000` and `Local: http://127.0.0.1:5173/`.
4. Open **http://localhost:5173** and sign in.
5. To stop, press **Ctrl + C** in the terminal and click **Stop** in MAMP.

Refreshing the page signs you out. This is a known limitation, listed in the SRS as FR-AU-5.

## Commands (run from the project folder)
| Command | Purpose |
|---|---|
| `npm ci` | Install locked dependencies for both parts (client and server) |
| `npm run dev` | Start the API and the web app together, restarting the API when server code changes |
| `npm run db:migrate` | Apply database migrations |
| `npm run admin:create` | Create an administrator interactively |
| `npm test` | Run server validation tests and Ethiopian calendar tests |
| `npm run test:integration` | Run API tests against a separate, empty test database |
| `npm run build` | Build the web app into `client/dist` |
| `npm start` | Start only the API |

## Documents
- **[Software Requirements Specification v1.2 (PDF)](docs/SRS.pdf)**: what the system must do, the owner's decisions and acceptance tests.
- **[Go-Live & Hosting Plan v2.0 (PDF)](docs/Go-Live-and-Hosting-Plan.pdf)**: running it on an office PC, daily backups to USB and cloud, and later online options.
- [Architecture and file guide](docs/ARCHITECTURE.md) · [REST API reference](docs/API.md) · [Testing](docs/TESTING.md) · [Cloud deployment notes](docs/DEPLOYMENT.md)
- The PDFs are generated from the HTML in [docs/source/](docs/source/).

## Project layout
```
client/          React + Vite + Tailwind web app
  src/pages/     Screens (Projects, Devices, Settings, Login …)
  src/lib/       Ethiopian calendar conversion, image shrinking
  public/brand/  BUZE FILMS logo and icons
  tests/         Calendar tests
server/          Express API (Node.js) + MySQL
  src/routes/    API endpoints
  database/      SQL migrations
  tests/         Validation and integration tests
docs/            SRS, go-live plan, architecture, API
```

## Roadmap (from SRS v1.2)
1. **Copies by content type**: camera raw footage, raw photos, JPG, edited video, editing project files, software. Backups are optional.
2. **Mark as removed from drive**: for raw files deleted when a drive is full, with a clean-up list.
3. **History**: who created, edited or removed what, and when. It can't be deleted.
4. **Drive scan and file & folder search**: find any file name on any drive.
5. **Shared editing**: editors and cinematographers can edit any project. Only admins delete.
6. **Office-PC installation** with automatic daily backups.

## Security notes
- Passwords are stored as bcrypt hashes. Sessions expire after 8 hours and are revoked on sign-out, deactivation or password reset.
- Every API request checks the session and the user's permissions on the server.
- Secrets live only in `server/.env`, which is ignored by Git. Never commit it.
- Reference images are private: only signed-in staff can see them.
- The office installation must not expose MySQL to the network (see the Go-Live plan).

No real passwords or company data are stored in this repository.
