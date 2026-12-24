import { Router } from "express";
import bcrypt from "bcrypt";
import { pool, transaction } from "../config/db.js";
import { admin } from "../middleware/auth.js";
import {
  deviceSchema,
  userSchema,
  labelSchema,
  parseId,
} from "../utils/validation.js";
import { assert } from "../utils/errors.js";
export const devices = Router();
devices.get("/", async (req, res) => {
  const [rows] =
    await pool.query(`SELECT d.*,d.capacity-d.used_space available_space,
 (SELECT COUNT(*) FROM project_locations l WHERE l.storage_device_id=d.id) project_count FROM storage_devices d ORDER BY d.name`);
  res.json(rows);
});
devices.get("/:id", async (req, res) => {
  const [rows] = await pool.execute(
    "SELECT *,capacity-used_space available_space FROM storage_devices WHERE id=?",
    [parseId(req.params.id)],
  );
  assert(rows[0], 404, "Drive not found.");
  res.json(rows[0]);
});
devices.post("/", admin, async (req, res) => {
  const d = deviceSchema.parse(req.body);
  const [r] = await pool.execute(
    "INSERT INTO storage_devices(name,type,capacity,used_space,status,serial_number,notes) VALUES (?,?,?,?,?,?,?)",
    Object.values(d),
  );
  res.status(201).json({ id: r.insertId });
});
devices.put("/:id", admin, async (req, res) => {
  const d = deviceSchema.parse(req.body);
  const [r] = await pool.execute(
    "UPDATE storage_devices SET name=?,type=?,capacity=?,used_space=?,status=?,serial_number=?,notes=? WHERE id=?",
    [...Object.values(d), parseId(req.params.id)],
  );
  assert(r.affectedRows, 404, "Drive not found.");
  res.json({ message: "Drive updated." });
});
devices.delete("/:id", admin, async (req, res) => {
  const [r] = await pool.execute("DELETE FROM storage_devices WHERE id=?", [
    parseId(req.params.id),
  ]);
  assert(r.affectedRows, 404, "Drive not found.");
  res.status(204).end();
});
export const users = Router();
users.use(admin);
users.get("/", async (req, res) => {
  const [rows] = await pool.query(
    `SELECT u.id,u.name,u.email,u.role,u.is_active,u.created_at,r.requested_at reset_requested_at
 FROM users u LEFT JOIN password_reset_requests r ON r.user_id=u.id ORDER BY u.name`,
  );
  res.json(rows);
});
users.post("/", async (req, res) => {
  const u = userSchema.parse(req.body);
  assert(u.password, 400, "A password is required.");
  const hash = await bcrypt.hash(u.password, 12);
  const [r] = await pool.execute(
    "INSERT INTO users(name,email,password_hash,role,is_active) VALUES (?,?,?,?,?)",
    [u.name, u.email, hash, u.role, u.is_active],
  );
  res.status(201).json({ id: r.insertId });
});
users.put("/:id", async (req, res) => {
  const id = parseId(req.params.id),
    u = userSchema.parse(req.body);
  assert(
    id !== req.user.id || (u.role === "admin" && u.is_active),
    400,
    "You cannot deactivate or demote your own administrator account.",
  );
  const hash = u.password ? await bcrypt.hash(u.password, 12) : null;
  await transaction(async (db) => {
    const [r] = await db.execute(
      "UPDATE users SET name=?,email=?,role=?,is_active=?,password_hash=COALESCE(?,password_hash) WHERE id=?",
      [u.name, u.email, u.role, u.is_active, hash, id],
    );
    assert(r.affectedRows, 404, "User not found.");
    if (hash || !u.is_active)
      await db.execute("DELETE FROM auth_sessions WHERE user_id=?", [id]);
    if (hash || !u.is_active || u.role === "admin")
      await db.execute("DELETE FROM password_reset_requests WHERE user_id=?", [
        id,
      ]);
  });
  res.json({ message: "User updated." });
});

users.delete("/:id/reset-request", async (req, res) => {
  await pool.execute("DELETE FROM password_reset_requests WHERE user_id=?", [
    parseId(req.params.id),
  ]);
  res.status(204).end();
});

export function labels(table) {
  // Table name comes only from these internal route registrations, never user input.
  const router = Router();
  router.get("/", async (req, res) => {
    const [rows] = await pool.query(`SELECT * FROM ${table} ORDER BY name`);
    res.json(rows);
  });
  router.post("/", admin, async (req, res) => {
    const d = labelSchema.parse(req.body);
    const [r] = await pool.execute(`INSERT INTO ${table}(name) VALUES (?)`, [
      d.name,
    ]);
    res.status(201).json({ id: r.insertId });
  });
  router.put("/:id", admin, async (req, res) => {
    const d = labelSchema.parse(req.body);
    const [r] = await pool.execute(`UPDATE ${table} SET name=? WHERE id=?`, [
      d.name,
      parseId(req.params.id),
    ]);
    assert(r.affectedRows, 404, "Label not found.");
    res.json({ message: "Updated." });
  });
  router.delete("/:id", admin, async (req, res) => {
    const [r] = await pool.execute(`DELETE FROM ${table} WHERE id=?`, [
      parseId(req.params.id),
    ]);
    assert(r.affectedRows, 404, "Label not found.");
    res.status(204).end();
  });
  return router;
}
