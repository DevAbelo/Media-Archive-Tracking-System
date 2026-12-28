import test, { after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { validateEnv } from "../src/config/env.js";
import sharp from "sharp";

// Integration tests are allowed only against a dedicated PostgreSQL test DB.
function isDedicatedTestDatabase() {
  if (process.env.RUN_DB_TESTS !== "1") return false;

  try {
    const databaseName = new URL(process.env.DATABASE_URL).pathname
      .replace(/^\/+/, "")
      .split("?")[0];

    return databaseName.endsWith("_test");
  } catch {
    return false;
  }
}

const enabled = isDedicatedTestDatabase();

after(async () => {
  await prisma.$disconnect();
});

test(
  "Full API workflow with ownership, both copies, private thumbnails and revoked sessions",
  { skip: !enabled },
  async () => {
    validateEnv();

    const marker = "Test-" + randomUUID().slice(0, 8);
    const secret = "Test-only-" + randomUUID();
    const hash = await bcrypt.hash(secret, 12);

    let adminId;
    let editorId;
    let projectId;
    let ownProjectId;
    let deviceIds = [];
    let tagId;

    let adminToken;
    let editorToken;

    const auth = (token) => ({
      Authorization: "Bearer " + token,
    });

    try {
      // Create administrator.
      const admin = await prisma.user.create({
        data: {
          name: marker,
          email: marker + "@example.test",
          passwordHash: hash,
          role: "admin",
          isActive: true,
        },
      });

      adminId = admin.id;

      let response = await request(app)
        .post("/api/auth/login")
        .send({
          email: marker + "@example.test",
          password: secret,
        });

      assert.equal(response.status, 200);
      adminToken = response.body.token;

      // Create editor through the API.
      response = await request(app)
        .post("/api/users")
        .set(auth(adminToken))
        .send({
          name: "Editor",
          email: marker + "-editor@example.test",
          password: secret,
          role: "editor",
        });

      assert.equal(response.status, 201, JSON.stringify(response.body));
      editorId = response.body.id;

      // Editor login.
      response = await request(app)
        .post("/api/auth/login")
        .send({
          email: marker + "-editor@example.test",
          password: secret,
        });

      assert.equal(response.status, 200);
      editorToken = response.body.token;

      assert.ok(editorToken);

      // Authorization checks.
      assert.equal((await request(app).get("/api/projects")).status, 401);

      assert.equal(
        (await request(app).get("/api/users").set(auth(editorToken))).status,
        403,
      );

      // Create two storage devices.
      for (const suffix of ["primary", "backup"]) {
        response = await request(app)
          .post("/api/storage-devices")
          .set(auth(adminToken))
          .send({
            name: marker + "-" + suffix,
            type: "HDD",
            capacity: 4000000000000,
            used_space: 1000000000000,
            status: "active",
          });

        assert.equal(response.status, 201, JSON.stringify(response.body));
        deviceIds.push(response.body.id);
      }

      // Get an existing event type.
      const eventType = await prisma.eventType.findFirst({
        orderBy: { id: "asc" },
        select: { id: true },
      });

      assert.ok(eventType, "Seeded event types must exist.");

      // Create tag.
      response = await request(app)
        .post("/api/tags")
        .set(auth(adminToken))
        .send({ name: marker });

      assert.equal(response.status, 201, JSON.stringify(response.body));
      tagId = response.body.id;

      // Create project.
      const project = {
        client_name: marker,
        event_name: marker + " Wedding",
        event_type_id: eventType.id,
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

      response = await request(app)
        .post("/api/projects")
        .set(auth(adminToken))
        .send(project);

      assert.equal(response.status, 201, JSON.stringify(response.body));

      projectId = response.body.id;

      assert.equal(response.body.locations.length, 2);
      assert.equal(response.body.tags.length, 1);

      // Editor cannot edit or delete another user's project.
      response = await request(app)
        .put("/api/projects/" + projectId)
        .set(auth(editorToken))
        .send(project);

      assert.equal(response.status, 403);

      response = await request(app)
        .delete("/api/projects/" + projectId)
        .set(auth(editorToken));

      assert.equal(response.status, 403);

      // Editor cannot create storage devices.
      response = await request(app)
        .post("/api/storage-devices")
        .set(auth(editorToken))
        .send({});

      assert.equal(response.status, 403);

      // Search and filters.
      response = await request(app)
        .get("/api/projects")
        .set(auth(editorToken))
        .query({
          q: "Backup/" + marker,
          storage_device_id: deviceIds[1],
          tag_id: tagId,
          from: "2026-09-01",
          to: "2026-09-30",
          status: "active",
          type: "HDD",
        });

      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.equal(response.body.total, 1);
      assert.equal(response.body.items[0].id, projectId);

      // Prevent deletion of referenced devices and tags.
      response = await request(app)
        .delete("/api/storage-devices/" + deviceIds[0])
        .set(auth(adminToken));

      assert.equal(response.status, 409);

      response = await request(app)
        .delete("/api/tags/" + tagId)
        .set(auth(adminToken));

      assert.equal(response.status, 409);

      // Duplicate drive location must be rejected.
      response = await request(app)
        .post("/api/projects")
        .set(auth(adminToken))
        .send({
          ...project,
          locations: [
            project.locations[0],
            {
              ...project.locations[1],
              storage_device_id: deviceIds[0],
            },
          ],
        });

      assert.equal(response.status, 400);

      // SQL-injection-style search input must not expose records.
      response = await request(app)
        .get("/api/projects")
        .set(auth(adminToken))
        .query({ q: "' OR 1=1 --" });

      assert.equal(response.body.total, 0);

      // Update project and clear tags.
      response = await request(app)
        .put("/api/projects/" + projectId)
        .set(auth(adminToken))
        .send({
          ...project,
          notes: "Updated",
          tag_ids: [],
        });

      assert.equal(response.status, 200);
      assert.equal(response.body.notes, "Updated");
      assert.equal(response.body.tags.length, 0);

      // Partial update must preserve omitted fields.
      response = await request(app)
        .patch("/api/projects/" + projectId)
        .set(auth(adminToken))
        .send({
          event_name: marker + " Updated Wedding",
        });

      assert.equal(response.status, 200);
      assert.equal(response.body.event_name, marker + " Updated Wedding");
      assert.equal(response.body.client_name, marker);
      assert.equal(response.body.locations.length, 2);

      // Editor cannot upload thumbnails for another user's project.
      response = await request(app)
        .post(`/api/projects/${projectId}/thumbnail`)
        .set(auth(editorToken))
        .attach("thumbnail", Buffer.from("bad"), "x.png");

      assert.equal(response.status, 403);

      // Invalid image must be rejected.
      response = await request(app)
        .post(`/api/projects/${projectId}/thumbnail`)
        .set(auth(adminToken))
        .attach("thumbnail", Buffer.from("not an image"), {
          filename: "x.png",
          contentType: "image/png",
        });

      assert.equal(response.status, 400);

      // Valid thumbnail.
      const image = await sharp({
        create: {
          width: 20,
          height: 20,
          channels: 3,
          background: "#446644",
        },
      })
        .png()
        .toBuffer();

      response = await request(app)
        .post(`/api/projects/${projectId}/thumbnail`)
        .set(auth(adminToken))
        .attach("thumbnail", image, {
          filename: "test.png",
          contentType: "image/png",
        });

      assert.equal(response.status, 200);

      // Thumbnail is protected.
      response = await request(app).get(`/api/projects/${projectId}/thumbnail`);

      assert.equal(response.status, 401);

      response = await request(app)
        .get(`/api/projects/${projectId}/thumbnail`)
        .set(auth(editorToken));

      assert.equal(response.status, 200);
      assert.match(response.headers["content-type"], /image\/webp/);

      // Editor can create and edit their own project.
      response = await request(app)
        .post("/api/projects")
        .set(auth(editorToken))
        .send({
          ...project,
          event_name: "Editor project",
        });

      assert.equal(response.status, 201);
      ownProjectId = response.body.id;

      response = await request(app)
        .put("/api/projects/" + ownProjectId)
        .set(auth(editorToken))
        .send({
          ...project,
          notes: "Owner edit",
        });

      assert.equal(response.status, 200);

      // Administrator cannot demote their own account.
      response = await request(app)
        .put("/api/users/" + adminId)
        .set(auth(adminToken))
        .send({
          name: marker,
          email: marker + "@example.test",
          role: "editor",
          is_active: true,
        });

      assert.equal(response.status, 400);

      // Deactivate editor.
      response = await request(app)
        .put("/api/users/" + editorId)
        .set(auth(adminToken))
        .send({
          name: "Editor",
          email: marker + "-editor@example.test",
          role: "editor",
          is_active: false,
        });

      assert.equal(response.status, 200);

      // Deactivated editor's session must be revoked.
      response = await request(app).get("/api/projects").set(auth(editorToken));

      assert.equal(response.status, 401);

      // Dashboard works for administrator.
      response = await request(app).get("/api/dashboard").set(auth(adminToken));

      assert.equal(response.status, 200);

      // Delete main project.
      response = await request(app)
        .delete("/api/projects/" + projectId)
        .set(auth(adminToken));

      assert.equal(response.status, 204);
      projectId = null;

      // Logout revokes administrator session.
      response = await request(app)
        .post("/api/auth/logout")
        .set(auth(adminToken));

      assert.equal(response.status, 204);

      response = await request(app).get("/api/projects").set(auth(adminToken));

      assert.equal(response.status, 401);
    } finally {
      // Clean up using Prisma, even if a test assertion fails.
      if (ownProjectId) {
        await prisma.project.deleteMany({
          where: { id: ownProjectId },
        });
      }

      if (projectId) {
        await prisma.project.deleteMany({
          where: { id: projectId },
        });
      }

      if (tagId) {
        await prisma.tag.deleteMany({
          where: { id: tagId },
        });
      }

      if (deviceIds.length) {
        await prisma.storageDevice.deleteMany({
          where: { id: { in: deviceIds } },
        });
      }

      if (editorId) {
        await prisma.user.deleteMany({
          where: { id: editorId },
        });
      }

      if (adminId) {
        await prisma.user.deleteMany({
          where: { id: adminId },
        });
      }
    }
  },
);
