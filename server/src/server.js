import { validateEnv, env } from "./config/env.js";
import { pool } from "./config/db.js";
import { app } from "./app.js";
validateEnv();
await pool.query("SELECT 1");
const server = app.listen(env.port, env.host, () =>
  console.log(`API listening on http://${env.host}:${env.port}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(async () => {
      await pool.end();
      process.exit(0);
    }),
  );
