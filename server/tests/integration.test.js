import test, { after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import { app } from "../src/app.js";
import { pool } from "../src/config/db.js";
import { env, validateEnv } from "../src/config/env.js";
import sharp from "sharp";
// Explicit gate: these tests create/delete records, only in a dedicated test DB.
const enabled =
  process.env.RUN_DB_TESTS === "1" && process.env.DB_NAME?.endsWith("_test");
after(async () => {
  await pool.end();
});
test(
  "Full API workflow with ownership, both copies, private thumbnails and revoked sessions",
  { skip: !enabled },
  async () => {
    validateEnv();
    const marker = "Test-" + randomUUID().slice(0, 8);
    const secret = "Test-only-" + randomUUID();
    const hash = await bcrypt.hash(secret, 12);
    let adminId,
      editorId,
      projectId,
      deviceIds = [],
      tagId;
    let a, e;
    const auth = (token) => ({ Authorization: "Bearer " + token });
    try {
      const [admin] = await pool.execute(
        "INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,?)",
        [marker, marker + "@example.test", hash, "admin"],
      );
      adminId = admin.insertId;
      let r = await request(app)
        .post("/api/auth/login")
        .send({ email: marker + "@example.test", password: secret });
      assert.equal(r.status, 200);
      a = r.body.token;
      r = await request(app)
        .post("/api/users")
        .set(auth(a))
        .send({
          name: "Editor",
          email: marker + "-editor@example.test",
          password: secret,
          role: "editor",
        });
      assert.equal(r.status, 201);
      editorId = r.body.id;
      r = await request(app)
        .post("/api/auth/login")
        .send({ email: marker + "-editor@example.test", password: secret });
      e = r.body.token;
      assert.ok(e);
      assert.equal((await request(app).get("/api/projects")).status, 401);
      assert.equal(
        (await request(app).get("/api/users").set(auth(e))).status,
        403,
      );
      for (const suffix of ["primary", "backup"]) {
        r = await request(app)
          .post("/api/storage-devices")
          .set(auth(a))
          .send({
            name: marker + "-" + suffix,
            type: "HDD",
            capacity: 4000000000000,
            used_space: 1000000000000,
            status: "active",
          });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        deviceIds.push(r.body.id);
      }
      const [types] = await pool.query(
        "SELECT id FROM event_types ORDER BY id LIMIT 1",
      );
      r = await request(app)
        .post("/api/tags")
        .set(auth(a))
        .send({ name: marker });
      assert.equal(r.status, 201);
      tagId = r.body.id;
      const p = {
        client_name: marker,
        event_name: marker + " Wedding",
        event_type_id: types[0].id,
        event_date: "2026-09-20",
        tag_ids: [tagId],
        locations: [
          {
            storage_device_id: deviceIds[0],
            folder_path: "Wedding/" + marker,
            copy_type: "primary",
          },
          {
            storage_device_id: deviceIds[1],
            folder_path: "Backup/" + marker,
            copy_type: "backup",
          },
        ],
      };
      r = await request(app).post("/api/projects").set(auth(a)).send(p);
      assert.equal(r.status, 201, JSON.stringify(r.body));
      projectId = r.body.id;
      assert.equal(r.body.locations.length, 2);
      assert.equal(r.body.tags.length, 1);
      assert.equal(
        (
          await request(app)
            .put("/api/projects/" + projectId)
            .set(auth(e))
            .send(p)
        ).status,
        403,
      );
      assert.equal(
        (
          await request(app)
            .delete("/api/projects/" + projectId)
            .set(auth(e))
        ).status,
        403,
      );
      assert.equal(
        (await request(app).post("/api/storage-devices").set(auth(e)).send({}))
          .status,
        403,
      );
      r = await request(app)
        .get("/api/projects")
        .set(auth(e))
        .query({
          q: "Backup/" + marker,
          storage_device_id: deviceIds[1],
          tag_id: tagId,
          from: "2026-09-01",
          to: "2026-09-30",
          status: "active",
          type: "HDD",
        });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.total, 1);
      assert.equal(r.body.items[0].id, projectId);
      assert.equal(
        (
          await request(app)
            .delete("/api/storage-devices/" + deviceIds[0])
            .set(auth(a))
        ).status,
        409,
      );
      assert.equal(
        (
          await request(app)
            .delete("/api/tags/" + tagId)
            .set(auth(a))
        ).status,
        409,
      );
      assert.equal(
        (
          await request(app)
            .post("/api/projects")
            .set(auth(a))
            .send({
              ...p,
              locations: [
                p.locations[0],
                { ...p.locations[1], storage_device_id: deviceIds[0] },
              ],
            })
        ).status,
        400,
      );
      assert.equal(
        (
          await request(app)
            .get("/api/projects")
            .set(auth(a))
            .query({ q: "' OR 1=1 --" })
        ).body.total,
        0,
      );
      r = await request(app)
        .put("/api/projects/" + projectId)
        .set(auth(a))
        .send({ ...p, notes: "Updated", tag_ids: [] });
      assert.equal(r.status, 200);
      assert.equal(r.body.notes, "Updated");
      assert.equal(r.body.tags.length, 0);
      assert.equal(
        (
          await request(app)
            .post(`/api/projects/${projectId}/thumbnail`)
            .set(auth(e))
            .attach("thumbnail", Buffer.from("bad"), "x.png")
        ).status,
        403,
      );
      assert.equal(
        (
          await request(app)
            .post(`/api/projects/${projectId}/thumbnail`)
            .set(auth(a))
            .attach("thumbnail", Buffer.from("not an image"), {
              filename: "x.png",
              contentType: "image/png",
            })
        ).status,
        400,
      );
      const image = await sharp({
        create: { width: 20, height: 20, channels: 3, background: "#446644" },
      })
        .png()
        .toBuffer();
      assert.equal(
        (
          await request(app)
            .post(`/api/projects/${projectId}/thumbnail`)
            .set(auth(a))
            .attach("thumbnail", image, {
              filename: "test.png",
              contentType: "image/png",
            })
        ).status,
        200,
      );
      assert.equal(
        (await request(app).get(`/api/projects/${projectId}/thumbnail`)).status,
        401,
      );
      r = await request(app)
        .get(`/api/projects/${projectId}/thumbnail`)
        .set(auth(e));
      assert.equal(r.status, 200);
      assert.match(r.headers["content-type"], /image\/webp/);
      r = await request(app)
        .post("/api/projects")
        .set(auth(e))
        .send({ ...p, event_name: "Editor project" });
      assert.equal(r.status, 201);
      const ownId = r.body.id;
      try {
        assert.equal(
          (
            await request(app)
              .put("/api/projects/" + ownId)
              .set(auth(e))
              .send({ ...p, notes: "Owner edit" })
          ).status,
          200,
        );
      } finally {
        await request(app)
          .delete("/api/projects/" + ownId)
          .set(auth(a));
      }
      assert.equal(
        (
          await request(app)
            .put("/api/users/" + adminId)
            .set(auth(a))
            .send({
              name: marker,
              email: marker + "@example.test",
              role: "editor",
              is_active: true,
            })
        ).status,
        400,
      );
      assert.equal(
        (
          await request(app)
            .put("/api/users/" + editorId)
            .set(auth(a))
            .send({
              name: "Editor",
              email: marker + "-editor@example.test",
              role: "editor",
              is_active: false,
            })
        ).status,
        200,
      );
      assert.equal(
        (await request(app).get("/api/projects").set(auth(e))).status,
        401,
      );
      assert.equal(
        (await request(app).get("/api/dashboard").set(auth(a))).status,
        200,
      );
      assert.equal(
        (
          await request(app)
            .delete("/api/projects/" + projectId)
            .set(auth(a))
        ).status,
        204,
      );
      projectId = null;
      assert.equal(
        (await request(app).post("/api/auth/logout").set(auth(a))).status,
        204,
      );
      assert.equal(
        (await request(app).get("/api/projects").set(auth(a))).status,
        401,
      );
    } finally {
      if (projectId)
        await pool.execute("DELETE FROM projects WHERE id=?", [projectId]);
      if (tagId) await pool.execute("DELETE FROM tags WHERE id=?", [tagId]);
      for (const id of deviceIds)
        await pool.execute("DELETE FROM storage_devices WHERE id=?", [id]);
      if (editorId)
        await pool.execute("DELETE FROM users WHERE id=?", [editorId]);
      if (adminId)
        await pool.execute("DELETE FROM users WHERE id=?", [adminId]);
    }
  },
);
