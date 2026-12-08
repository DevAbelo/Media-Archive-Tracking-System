# Start here — Windows + MAMP

## 1. Extract and open
Extract the ZIP into a normal folder such as `D:\Projects\media-archive-system`. Open that folder in VS Code. Do not run commands inside the ZIP viewer.

Use Node.js 22.12+ (or a compatible newer LTS release). Open a PowerShell terminal in the project root:

```powershell
npm ci
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

If PowerShell blocks npm.ps1, use `npm.cmd` instead of `npm` in these commands. Avoid changing machine-wide execution policy just for this project.

## 2. Start MAMP MySQL and create the database
Start MAMP. Check its MySQL port in preferences. Open MAMP's phpMyAdmin/MySQL console and execute:

```sql
CREATE DATABASE media_archive CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'media_archive_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_YOUR_OWN_STRONG_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
ON media_archive.* TO 'media_archive_app'@'localhost';
```

Replace the password placeholder locally. If your MAMP database account lacks user-management permissions, connect with the local MySQL administrator to run these statements. These commands create a new database and user; they do not erase existing databases. If either already exists, inspect it rather than dropping it.

## 3. Configure server/.env
Enter the actual values for your computer:

```env
NODE_ENV=development
PORT=5000
HOST=127.0.0.1
CLIENT_URL=http://localhost:5173
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=media_archive
DB_USER=media_archive_app
DB_PASSWORD="YOUR_LOCAL_PASSWORD"
DB_SSL=false
JWT_SECRET=PASTE_GENERATED_VALUE_HERE
UPLOAD_DIR=uploads/thumbnails
TRUST_PROXY=0
```

Replace DB_PORT if MAMP uses another port. Quote a password containing `#` so dotenv does not interpret it as a comment.

Generate your own JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy that output into JWT_SECRET. Keep server/.env private. Leave `client/.env` as `VITE_API_URL=/api`: Vite forwards `/api` requests to the local API.

## 4. Create the tables and first admin

```powershell
npm run db:migrate
npm run admin:create
```

The migration prints `Database ready.` and creates all tables plus event types and tags. It does not create fabricated projects, drives, or default passwords.

The administrator script prompts for your name, email, and password. Password entry is hidden. Use at least 12 characters; bcrypt accepts at most 72 UTF-8 bytes. The script creates a new admin and never overwrites an existing account.

## 5. Run the application

```powershell
npm run dev
```

Keep the terminal running. Open **http://localhost:5173** and sign in using the account you just created.

The API runs on **http://127.0.0.1:5000**. You can open `/api/health` there; it returns `{"status":"ok"}`. Health is a basic liveness check, not a full database readiness probe.

## 6. Try the complete workflow
1. Open Storage devices. Register `HDD-03`, capacity `4000` GB, used `3200` GB.
2. Register `HDD-08` for backup.
3. Add a project named `Abel & Hana Wedding` and select Wedding.
4. Set primary drive HDD-03 and folder `Wedding/2026/Abel_Hana`.
5. Add backup drive HDD-08 and folder `Backups/2026/Abel_Hana`.
6. Optionally upload a JPEG, PNG, or WebP under 2 MB and 20 megapixels.
7. Save, then search `Abel`, `HDD-08`, or the backup folder. The project should appear once with both locations.
8. Create an editor account under Team. Sign out and sign in as that editor. Verify they can search and add projects but cannot change the admin's project or manage users/drives.

Copying media onto drives is separate from saving a location record.

## 7. Understand the folders
- `client`: the pages and controls displayed in your browser.
- `server`: API endpoints, authentication, validation, MySQL queries, and thumbnails.
- `server/database/migrations`: reproducible SQL schema changes.
- `server/uploads/thumbnails`: locally saved reference images; keep these when transferring the installation.
- `docs`: architecture, API, testing, and deployment explanations.
- `package-lock.json`: the dependency versions used for reproducible installation.

For a code reading path, start with client/src/main.jsx → App.jsx → pages/Projects.jsx. Then follow a request to server/src/app.js → routes/projects.js → services/projects.js → config/db.js.

## Common problems
| Symptom | What to check |
|---|---|
| `ECONNREFUSED` from MySQL | Start MAMP MySQL and check DB_HOST/DB_PORT. |
| `Access denied for user` | Check DB_USER/DB_PASSWORD and that the user has access to media_archive. |
| `Unknown database` | Create media_archive in step 2. |
| `Table ... doesn't exist` | Run npm run db:migrate. |
| JWT secret error | Generate a secret and put it in server/.env. |
| Port 5173 or 5000 already used | Stop the other development server, or change the matching client proxy/API settings. |
| Login page returns after refreshing | Intentional: this MVP holds the JWT only in memory. |
| Thumbnail upload rejected | Use one real JPEG/PNG/WebP <=2 MB and <=20 megapixels. |
| Can't delete drive/tag/event type | A project references it. Change the references, or deactivate the drive. |
| Browser cannot reach API | Keep npm run dev running and use the displayed local frontend URL. |

## Phone testing on office Wi-Fi
Development testing only: set `HOST=0.0.0.0` in server/.env. Stop `npm run dev`. Run the API with `npm start` in one terminal, and `npm run dev -w client -- --host 0.0.0.0` in another. Use `ipconfig` to find the Windows LAN IPv4 address and open `http://YOUR_PC_IP:5173` on a phone connected to the same Wi-Fi. Allow the frontend port only on a trusted private network if Windows Firewall asks. Do not forward these development ports through the internet router. The PC must remain on. Clipboard copy may be unavailable over plain HTTP; paths remain selectable.

For real company deployment, use HTTPS and the production guide rather than leaving Vite's development server exposed.

## Optional Git setup
After setup succeeds:

```powershell
git init
git add .
git status
```

Confirm `.env`, node_modules and uploads are excluded, then commit:

```powershell
git commit -m "Add media archive MVP"
```

No GitHub repository is created or pushed by this archive.
