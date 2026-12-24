import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { pool } from "../config/db.js";
import { env } from "../config/env.js";
import { authenticate } from "../middleware/auth.js";
import { loginSchema, forgotPasswordSchema } from "../utils/validation.js";
import { assert } from "../utils/errors.js";
const router = Router();
const dummyHash = await bcrypt.hash(randomUUID(), 12);
router.post(
  "/login",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many login attempts. Try again in 15 minutes." },
  }),
  async (req, res) => {
    const data = loginSchema.parse(req.body);
    const [rows] = await pool.execute("SELECT * FROM users WHERE email=?", [
      data.email,
    ]);
    const u = rows[0];
    const valid = await bcrypt.compare(
      data.password,
      u?.password_hash || dummyHash,
    );
    assert(valid && u?.is_active, 401, "Incorrect email or password.");
    const jti = randomUUID();
    await pool.execute(
      "DELETE FROM auth_sessions WHERE expires_at<=UTC_TIMESTAMP()",
    );
    await pool.execute(
      "INSERT INTO auth_sessions(id,user_id,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR))",
      [jti, u.id],
    );
    const token = jwt.sign({}, env.jwtSecret, {
      algorithm: "HS256",
      subject: String(u.id),
      jwtid: jti,
      expiresIn: "8h",
      issuer: "media-archive",
      audience: "media-archive-web",
    });
    res.json({
      token,
      user: { id: u.id, name: u.name, email: u.email, role: u.role },
    });
  },
);
router.post(
  "/forgot-password",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many requests. Try again in 15 minutes." },
  }),
  async (req, res) => {
    const { email } = forgotPasswordSchema.parse(req.body);
    // Repeat requests keep one row. Unknown, inactive and admin emails add nothing.
    await pool.execute(
      "INSERT IGNORE INTO password_reset_requests(user_id) SELECT id FROM users WHERE email=? AND is_active=1 AND role IN ('cinematographer','editor')",
      [email],
    );
    // Same answer every time, so this can't be used to discover accounts.
    res.json({
      message:
        "If that is an active staff account, your administrator will see the request.",
    });
  },
);
router.get("/me", authenticate, (req, res) => res.json(req.user));
router.post("/logout", authenticate, async (req, res) => {
  await pool.execute("DELETE FROM auth_sessions WHERE id=?", [req.sessionId]);
  res.status(204).end();
});
export default router;
