# BUZE FILMS — Media Archive Tracking System

A web application that records **what is stored on which hard drive, in which folder**, for BUZE FILMS' physical archive of HDDs and SSDs.

The footage, photos and editing project files remain on the physical drives. The application stores catalog information, storage locations, staff records and small reference images.

> **Status:** Version 1 with BUZE FILMS branding, Ethiopian calendar support and PostgreSQL migration.
>
> The system supports project records, primary and backup storage locations, staff management, search and reference images. Further functionality is described in the [Software Requirements Specification v1.2](docs/SRS.pdf).

## What the system does

- **Storage devices:** Register HDDs and SSDs with their labels, type, capacity, used space, status, serial number and notes. Capacity and used space can be entered in TB or GB, and free space is calculated automatically.
- **Projects:** Record client name, event name, event type, date, tags, description, notes, a primary storage location and an optional backup location on another drive.
- **Reference images:** Store one reference image per project. Images are processed into private WebP files, with metadata stripped by the server.
- **Search:** Search by client, project, event type, date, storage device, folder or tag. Filters can be combined and results are paginated.
- **Staff accounts:** Support admin, cinematographer and editor roles. Administrators manage staff accounts, reset passwords and deactivate users. There is no public sign-up.
- **Calendar:** Each user can choose Gregorian or Ethiopian calendar display through Preferences. Ethiopian mode supports all 13 months, including Pagume and leap years. Dates are stored as Gregorian dates in the database.
- **Branding:** BUZE FILMS colours, company logo, Playfair Display and Inter fonts. The interface supports desktop and mobile screens.

## Technology stack

| Component        | Technology        |
| ---------------- | ----------------- |
| Frontend         | React + Vite      |
| Styling          | Tailwind CSS      |
| Backend          | Node.js + Express |
| Database         | PostgreSQL        |
| Database ORM     | Prisma            |
| Validation       | Zod               |
| Authentication   | JWT + bcrypt      |
| Image processing | Sharp             |
| API testing      | Supertest         |
| Runtime          | Node.js 22.12+    |

### Database architecture

The application uses PostgreSQL for persistent application data.

Prisma is responsible for:

- Database connections.
- Database queries and record updates.
- Transactions.
- Database schema management.
- Versioned database migrations.

The Prisma schema is located at:

`server/prisma/schema.prisma`

Database migrations are stored in:

`server/prisma/migrations/`

The application uses the `DATABASE_URL` environment variable to connect to PostgreSQL.

MySQL and the old MySQL connection pool are not part of the target application architecture.

## Start it on Windows (development)

### Requirements

Install the following:

1. [Node.js 22.12 or newer](https://nodejs.org/)
2. [PostgreSQL 16 or newer](https://www.postgresql.org/download/windows/)
3. [Git](https://git-scm.com/)
4. [Visual Studio Code](https://code.visualstudio.com/) (recommended)

### First-time setup

**1. Clone the repository**

```powershell
git clone https://github.com/DevAbelo/Media-Archive-Tracking-System.git
cd Media-Archive-Tracking-System
```

**2. Install dependencies**

```powershell
npm ci
```

**3. Create the PostgreSQL application user and database**

Open PostgreSQL using pgAdmin or psql and execute:

```sql
CREATE USER media_archive_app
WITH PASSWORD 'REPLACE_WITH_A_STRONG_PASSWORD';

CREATE DATABASE media_archive
OWNER media_archive_app;
```

Use a unique, strong password for the application database user.

If the database or user already exists, inspect the existing configuration instead of recreating or deleting it.

**4. Configure the backend environment**

Copy the example environment file:

```powershell
Copy-Item server/.env.example server/.env
```

Edit `server/.env`:

```env
NODE_ENV=development
PORT=5000
HOST=127.0.0.1
CLIENT_URL=http://localhost:5173

DATABASE_URL="postgresql://media_archive_app:YOUR_PASSWORD@127.0.0.1:5432/media_archive?schema=public"

JWT_SECRET=
UPLOAD_DIR=uploads/thumbnails
TRUST_PROXY=0
```

Replace `YOUR_PASSWORD` with the PostgreSQL application user's password.

Generate a secure JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the generated value into `JWT_SECRET`.

Keep `server/.env` private. Never commit it to Git.

**5. Configure the frontend**

Copy the frontend environment example:

```powershell
Copy-Item client/.env.example client/.env
```

The frontend API URL should be:

```env
VITE_API_URL=/api
```

**6. Apply database migrations**

From the project root:

```powershell
npm run db:migrate
```

This applies the pending Prisma migrations and initializes the database reference data.

**7. Create the first administrator**

```powershell
npm run admin:create
```

Follow the prompts to create the administrator account.

### Every day

1. Make sure the PostgreSQL service is running.
2. Open PowerShell in the project directory.
3. Start the application:

```powershell
npm run dev
```

4. Wait for the API and frontend startup messages.
5. Open:

   http://localhost:5173

6. Sign in with your administrator or staff account.

To stop the application, press `Ctrl + C` in the terminal.

The PostgreSQL service can remain running independently of the application.

## Commands

Run these commands from the project root unless otherwise specified.

| Command                    | Purpose                                                                         |
| -------------------------- | ------------------------------------------------------------------------------- |
| `npm ci`                   | Install dependencies for the frontend and backend using the lockfile.           |
| `npm run dev`              | Start the API and frontend together in development mode.                        |
| `npm run db:migrate`       | Apply pending PostgreSQL migrations and seed reference data.                    |
| `npm run admin:create`     | Create an administrator interactively.                                          |
| `npm test`                 | Run server validation tests and frontend tests.                                 |
| `npm run test:integration` | Run backend API integration tests against a dedicated PostgreSQL test database. |
| `npm run build`            | Build the frontend into `client/dist`.                                          |
| `npm start`                | Start only the Express API.                                                     |

Additional backend commands can be run from the server workspace:

```powershell
npm run db:check -w server
```

This checks PostgreSQL connectivity.

### Prisma commands

Validate the Prisma schema:

```powershell
npx prisma validate --schema server/prisma/schema.prisma
```

Generate the Prisma client:

```powershell
npx prisma generate --schema server/prisma/schema.prisma
```

Apply pending migrations:

```powershell
npx prisma migrate deploy --schema server/prisma/schema.prisma
```

Do not use `prisma db push` as a replacement for the versioned migration history in production.

## Integration testing

Integration tests interact with the database and create temporary records.

**Never run integration tests against the production database.**

Create a dedicated PostgreSQL test database:

```sql
CREATE DATABASE media_archive_test
OWNER media_archive_app;
```

Configure the test database connection in PowerShell:

```powershell
$env:DATABASE_URL = "postgresql://media_archive_app:YOUR_PASSWORD@127.0.0.1:5432/media_archive_test?schema=public"
```

Then apply the migrations and run the tests:

```powershell
npm run db:migrate
npm run test:integration
```

The integration test environment must use the dedicated test database. Test records are created and removed during execution.

When testing is complete, clear the temporary environment variable:

```powershell
Remove-Item Env:DATABASE_URL
```

If integration tests are skipped, that does not count as a successful integration test run.

## Documents

- **[Software Requirements Specification v1.2 (PDF)](docs/SRS.pdf):** System requirements, business decisions and acceptance criteria.
- **[Go-Live & Hosting Plan v2.0 (PDF)](docs/Go-Live-and-Hosting-Plan.pdf):** Deployment planning, office operation, backups and future hosting options.
- [Architecture and file guide](docs/ARCHITECTURE.md)
- [REST API reference](docs/API.md)
- [Testing documentation](docs/TESTING.md)
- [Cloud deployment notes](docs/DEPLOYMENT.md)

The PDFs are generated from the HTML source documents in `docs/source/`.

## Project layout

```text
Media-Archive-Tracking-System/
│
├── client/                     React + Vite frontend
│   ├── src/
│   │   ├── pages/               Application screens
│   │   └── lib/                 Calendar and image utilities
│   ├── public/brand/            BUZE FILMS logo and icons
│   └── tests/                   Frontend tests
│
├── server/                     Express API
│   ├── prisma/
│   │   ├── schema.prisma        PostgreSQL database schema
│   │   ├── migrations/          Versioned database migrations
│   │   └── seed.js              Reference-data initialization
│   │
│   ├── scripts/
│   │   ├── check-postgres.js    PostgreSQL connection check
│   │   └── create-admin.js      Administrator creation
│   │
│   ├── src/
│   │   ├── config/              Application and Prisma configuration
│   │   ├── middleware/          Authentication and authorization
│   │   ├── routes/              REST API endpoints
│   │   ├── services/            Business logic
│   │   └── utils/               Validation and utilities
│   │
│   └── tests/                   Backend tests
│
├── docs/
│   ├── source/                  Documentation source files
│   ├── SRS.pdf
│   ├── Go-Live-and-Hosting-Plan.pdf
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── TESTING.md
│   └── DEPLOYMENT.md
│
├── package.json                Root workspace configuration
├── package-lock.json           Dependency lockfile
└── README.md                   Project documentation
```

## Roadmap

The following improvements are based on the Software Requirements Specification v1.2 and subsequent development decisions.

1. **Content-type tracking:** Track camera raw footage, raw photos, JPG files, edited video, editing project files and software.
2. **Removed-from-drive tracking:** Record files removed when a drive is full and maintain a cleanup list.
3. **Activity history:** Track who created, edited or removed records and when. Activity history should not be removable through ordinary application operations.
4. **Drive scanning:** Develop a desktop scanner to search filenames and folders across physical drives.
5. **Shared editing:** Allow editors and cinematographers to edit projects, with administrator-controlled deletion.
6. **Offline scanning:** Store scan results locally when offline and upload them when a connection becomes available.
7. **Office installation:** Support Windows 10–11 and automatic daily database backups.
8. **Deployment:** Support the selected web hosting and PostgreSQL hosting architecture.

## Security notes

- Passwords are stored as bcrypt hashes.
- Sessions expire after 8 hours and are revoked on sign-out, deactivation or password reset.
- Every protected API request checks the user's authentication session and permissions.
- Secrets and database credentials are stored in `server/.env`, which must be excluded from Git.
- PostgreSQL connections must use trusted credentials and appropriate network restrictions.
- Production database connections should use TLS when supported by the database provider.
- Reference images are private and available only to authenticated staff with appropriate access.
- Database backups and thumbnail backups must both be maintained.
- Integration tests must use a separate test database.
- Actual media files are not uploaded to the web application as part of the archive catalog.

No real passwords or company data should be stored in this repository.

## Database migration policy

PostgreSQL is the application's database.

Prisma migrations are the authoritative record of database structure changes.

When changing the database:

1. Update `server/prisma/schema.prisma`.
2. Create a new Prisma migration during development.
3. Review the generated migration SQL.
4. Commit the schema and migration files together.
5. Apply migrations in the target environment using `npm run db:migrate`.

Do not delete previously applied production migrations or manually modify the database schema without recording the change in Prisma migration history.

---

**BUZE FILMS — Media Archive Tracking System**  
Internal media archive management and storage tracking.
