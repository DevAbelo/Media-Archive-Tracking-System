import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import { pool, transaction } from "../config/db.js";
import { env } from "../config/env.js";
import { admin, canEdit } from "../middleware/auth.js";
import { projectSchema, filterSchema, parseId } from "../utils/validation.js";
import { assert, HttpError } from "../utils/errors.js";
import {
  getProject,
  hydrate,
  saveRelations,
  searchWhere,
} from "../services/projects.js";
const router = Router();
async function editable(req, res, next) {
  req.project = await getProject(parseId(req.params.id));
  assert(
    canEdit(req.user, req.project),
    403,
    "You can edit only projects you created.",
  );
  next();
}
async function removeFile(name) {
  if (name)
    await unlink(path.join(env.uploads, path.basename(name))).catch((e) => {
      if (e.code !== "ENOENT")
        console.error("Thumbnail cleanup failed:", e.code);
    });
}
router.get("/", async (req, res) => {
  const f = filterSchema.parse(req.query),
    where = searchWhere(f);
  const base = " FROM projects p JOIN event_types e ON e.id=p.event_type_id";
  const [count] = await pool.execute(
    "SELECT COUNT(*) total" + base + where.sql,
    where.values,
  );
  const [rows] = await pool.query(
    "SELECT p.*,e.name event_type" +
      base +
      where.sql +
      " ORDER BY p.created_at DESC,p.id DESC LIMIT ? OFFSET ?",
    [...where.values, f.limit, (f.page - 1) * f.limit],
  );
  res.json({
    items: await hydrate(rows),
    total: count[0].total,
    page: f.page,
    limit: f.limit,
  });
});
router.get("/:id", async (req, res) =>
  res.json(await getProject(parseId(req.params.id))),
);
router.post("/", async (req, res) => {
  const p = projectSchema.parse(req.body);
  const id = await transaction(async (db) => {
    const [r] = await db.execute(
      "INSERT INTO projects(client_name,event_name,event_type_id,event_date,description,notes,created_by) VALUES (?,?,?,?,?,?,?)",
      [
        p.client_name,
        p.event_name,
        p.event_type_id,
        p.event_date,
        p.description,
        p.notes,
        req.user.id,
      ],
    );
    await saveRelations(db, r.insertId, p);
    return r.insertId;
  });
  res.status(201).json(await getProject(id));
});
router.put("/:id", editable, async (req, res) => {
  const p = projectSchema.parse(req.body),
    id = req.project.id;
  await transaction(async (db) => {
    // Serialize concurrent edits before replacing child records.
    await db.execute("SELECT id FROM projects WHERE id=? FOR UPDATE", [id]);
    await db.execute(
      "UPDATE projects SET client_name=?,event_name=?,event_type_id=?,event_date=?,description=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
      [
        p.client_name,
        p.event_name,
        p.event_type_id,
        p.event_date,
        p.description,
        p.notes,
        id,
      ],
    );
    await saveRelations(db, id, p);
  });
  res.json(await getProject(id));
});
router.delete("/:id", admin, async (req, res) => {
  const id = parseId(req.params.id);
  let old;
  await transaction(async (db) => {
    const [r] = await db.execute(
      "SELECT thumbnail_path FROM projects WHERE id=? FOR UPDATE",
      [id],
    );
    assert(r[0], 404, "Project not found.");
    old = r[0].thumbnail_path;
    await db.execute("DELETE FROM projects WHERE id=?", [id]);
  });
  await removeFile(old);
  res.status(204).end();
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0 },
  fileFilter(req, file, cb) {
    cb(null, ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype));
  },
});
router.post(
  "/:id/thumbnail",
  editable,
  upload.single("thumbnail"),
  async (req, res) => {
    assert(req.file, 400, "Choose a JPEG, PNG or WebP image, up to 2 MB.");
    let buffer;
    try {
      const meta = await sharp(req.file.buffer, {
        limitInputPixels: 20000000,
      }).metadata();
      assert(
        ["jpeg", "png", "webp"].includes(meta.format),
        400,
        "Unsupported image format.",
      );
      buffer = await sharp(req.file.buffer, { limitInputPixels: 20000000 })
        .rotate()
        .resize(800, 800, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    } catch {
      throw new HttpError(
        400,
        "Invalid image. Use a JPEG, PNG or WebP under 20 megapixels.",
      );
    }
    await mkdir(env.uploads, { recursive: true });
    const name = randomUUID() + ".webp";
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path.join(env.uploads, name), buffer, { flag: "wx" });
    let old;
    try {
      await transaction(async (db) => {
        const [r] = await db.execute(
          "SELECT thumbnail_path FROM projects WHERE id=? FOR UPDATE",
          [req.project.id],
        );
        assert(r[0], 404, "Project not found.");
        old = r[0].thumbnail_path;
        await db.execute(
          "UPDATE projects SET thumbnail_path=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
          [name, req.project.id],
        );
      });
    } catch (e) {
      await removeFile(name);
      throw e;
    }
    await removeFile(old);
    res.json({ message: "Thumbnail saved." });
  },
);
router.get("/:id/thumbnail", async (req, res) => {
  const [rows] = await pool.execute(
    "SELECT thumbnail_path FROM projects WHERE id=?",
    [parseId(req.params.id)],
  );
  assert(rows[0]?.thumbnail_path, 404, "No thumbnail found.");
  res.set("Cache-Control", "private, no-store");
  res.sendFile(path.join(env.uploads, path.basename(rows[0].thumbnail_path)));
});
router.delete("/:id/thumbnail", editable, async (req, res) => {
  let old;
  await transaction(async (db) => {
    const [r] = await db.execute(
      "SELECT thumbnail_path FROM projects WHERE id=? FOR UPDATE",
      [req.project.id],
    );
    assert(r[0], 404, "Project not found.");
    old = r[0].thumbnail_path;
    await db.execute(
      "UPDATE projects SET thumbnail_path=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?",
      [req.project.id],
    );
  });
  await removeFile(old);
  res.status(204).end();
});
export default router;
