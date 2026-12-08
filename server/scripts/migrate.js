import { pool } from "../src/config/db.js";
import { readdir, readFile } from "node:fs/promises";
const db = await pool.getConnection();
try {
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(190) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
  );
  const [lock] = await db.query(
    "SELECT GET_LOCK('media_archive_migrations', 10) acquired",
  );
  if (!lock[0].acquired)
    throw new Error("Another migration process is running.");
  for (const name of (
    await readdir(new URL("../database/migrations/", import.meta.url))
  )
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    const [existing] = await db.execute(
      "SELECT name FROM schema_migrations WHERE name=?",
      [name],
    );
    if (existing.length) continue;
    const sql = await readFile(
      new URL("../database/migrations/" + name, import.meta.url),
      "utf8",
    );
    // These controlled migrations contain no semicolons within SQL strings.
    for (const statement of sql
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean))
      await db.query(statement);
    await db.execute("INSERT INTO schema_migrations(name) VALUES (?)", [name]);
    console.log("Applied", name);
  }
  console.log("Database ready.");
} finally {
  await db.query("SELECT RELEASE_LOCK('media_archive_migrations')");
  db.release();
  await pool.end();
}
