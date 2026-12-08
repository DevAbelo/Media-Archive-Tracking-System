import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import { env } from "../config/env.js";
import { HttpError, assert } from "../utils/errors.js";
export async function authenticate(req, res, next) {
  const token = req.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  assert(token, 401, "Please sign in.");
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ["HS256"],
      issuer: "media-archive",
      audience: "media-archive-web",
    });
  } catch {
    throw new HttpError(401, "Your session expired. Please sign in again.");
  }
  const [rows] = await pool.execute(
    `SELECT u.id,u.name,u.email,u.role,u.is_active FROM users u
  JOIN auth_sessions s ON s.user_id=u.id WHERE u.id=? AND s.id=? AND s.expires_at>UTC_TIMESTAMP()`,
    [payload.sub, payload.jti],
  );
  assert(rows[0]?.is_active, 401, "Your session is no longer active.");
  req.user = rows[0];
  req.sessionId = payload.jti;
  next();
}
export function admin(req, res, next) {
  assert(req.user.role === "admin", 403, "Administrator access required.");
  next();
}
export function canEdit(user, project) {
  return (
    user.role === "admin" || Number(user.id) === Number(project.created_by)
  );
}
