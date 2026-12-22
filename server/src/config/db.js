import "./env.js";
import mysql from "mysql2/promise";
import fs from "node:fs";
export const pool = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 50,
  charset: "utf8mb4",
  timezone: "Z",
  dateStrings: true,
  ssl:
    process.env.DB_SSL === "true"
      ? {
          rejectUnauthorized: true,
          ...(process.env.DB_SSL_CA
            ? { ca: fs.readFileSync(process.env.DB_SSL_CA, "utf8") }
            : {}),
        }
      : undefined,
});
// Send TIMESTAMP values (created_at, updated_at) as UTC on every connection,
// whatever the MySQL server's own time zone is. The browser converts them
// to the Africa/Addis_Ababa calendar day. Stored values and DATE columns
// such as event_date are not affected by this setting.
pool.on("connection", (connection) => {
  connection.query("SET time_zone = '+00:00'");
});
export async function transaction(work) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const result = await work(db);
    await db.commit();
    return result;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}
