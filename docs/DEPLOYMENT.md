# Deployment guide — after local acceptance

No online accounts, services, or secrets are created by this source archive.

## Architecture
Netlify (built React) → HTTPS Render API → persistent cloud MySQL.
Reference thumbnails need persistent storage independent of temporary deployments.

## 1. MySQL
Choose a persistent MySQL-compatible provider after checking its current fees, TLS requirements, connection limits, region, retention, inactivity and backup policy. This delivery does not promise a free production database. Create an empty database and a restricted application user. Apply migrations against that database, then create an administrator. For a migration from local use, export/import existing records instead of re-entering them; preserve IDs and copy thumbnails too.

Set DB_SSL=true for a remote database and supply DB_SSL_CA if required. Never disable certificate validation to work around a TLS error. Schema uses standard MySQL features; test your provider's compatibility before moving real data.

## 2. Render API
- Connect your own repository.
- Root directory: repository root.
- Build command: `npm ci --workspace server --include-workspace-root=false`.
- Start command: `npm start --workspace server`.
- Set NODE_ENV=production, HOST=0.0.0.0, JWT_SECRET, all DB variables, CLIENT_URL=https://YOUR_SITE.netlify.app.
- Use the platform PORT value.
- Set TRUST_PROXY=1 only when deployed behind the expected single trusted proxy; do not blindly enable trust for arbitrary forwarded headers.
- Apply migrations deliberately before startup using the same environment, through an authorized shell or a controlled deployment job. The server does not silently modify the schema when starting.

### Required thumbnail persistence decision
The current implementation writes private WebP files into UPLOAD_DIR. A Render free web service has an ephemeral filesystem and cannot attach a persistent disk. Do not use that directory for real company thumbnails on the free tier.

The implemented production path is a **paid persistent disk** mounted at `/var/data`, with `UPLOAD_DIR=/var/data/thumbnails`. An alternative is private object storage, but its adapter is not implemented in this archive. Free Render services also sleep after inactivity, causing delayed first requests. Select the paid persistent option or finish an object-storage integration before deploying uploads.

The current API is single-instance: in-memory throttling and local disk are not configured for horizontal scaling.

## 3. Netlify frontend
- Repository root build with `npm run build`; publish `client/dist` (netlify.toml included).
- Set VITE_API_URL=https://YOUR_API.onrender.com/api before building. Vite embeds this public URL in the client bundle; put no secrets in VITE_* variables.
- Rebuild after changing VITE_API_URL.
- `client/public/_redirects` supplies the SPA fallback for direct project URLs.
- Set the exact frontend HTTPS origin in Render CLIENT_URL. For multiple trusted frontend origins, use a comma-separated list. Avoid broad wildcard origins.

## 4. Acceptance
Verify login, logout revocation, user deactivation, permissions via direct API requests, primary/backup location search, date filters, mobile rendering and upload behavior. Restart/redeploy the API and verify records AND thumbnails still exist. Confirm the MySQL service is not publicly open to arbitrary clients. Keep the setup credentials and JWT secret out of Git.

## Office installation instead
You may serve the built React app and API behind an HTTPS reverse proxy on the office host and keep MySQL on that host. Other devices access the hostname in their browsers. MAMP is a development convenience, not a required production component. This ZIP does not automate Windows service management or HTTPS certificate provisioning.

## Data preservation
Automatic backup tooling is outside V1. The live database and thumbnail directory together are the application data. Keep a tested manual export/copy before upgrades; physical media backups are a separate responsibility.

## References checked during preparation
- https://render.com/docs/free
- https://render.com/docs/disks
- https://docs.netlify.com/build/frameworks/framework-setup-guides/react/
- https://vite.dev/guide/
- https://tailwindcss.com/docs/installation/using-vite
