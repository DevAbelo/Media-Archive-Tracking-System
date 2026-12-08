import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";
export const serverRoot = fileURLToPath(new URL("../../", import.meta.url));
dotenv.config({ path: path.join(serverRoot, ".env"), quiet: true });
export const env = {
  production: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT || 5000),
  host: process.env.HOST || "127.0.0.1",
  origins: (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((s) => s.trim()),
  jwtSecret: process.env.JWT_SECRET || "",
  uploads: path.resolve(
    serverRoot,
    process.env.UPLOAD_DIR || "uploads/thumbnails",
  ),
};
export function validateEnv() {
  if (env.jwtSecret.length < 48)
    throw new Error(
      "Set JWT_SECRET to a random value of at least 48 characters in server/.env.",
    );
  if (!process.env.DB_NAME || !process.env.DB_USER)
    throw new Error("Set DB_NAME and DB_USER in server/.env.");
}
