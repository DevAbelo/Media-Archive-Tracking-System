import test, { after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { validateEnv } from "../src/config/env.js";
import sharp from "sharp";

function isDedicatedTestDatabase() {
  if (process.env.RUN_DB_TESTS !== "1") return false;

  const databaseUrl = process.env.DATABASE_URL || "";
  const branch = process.env.NEON_BRANCH || "";

  try {
    const databaseName = new URL(databaseUrl).pathname
      .replace(/^\/+/, "")
      .split("?")[0];

    return databaseName.endsWith("_test") || branch === "integration-test";
  } catch {
    return false;
  }
}

const enabled = isDedicatedTestDatabase();

after(async () => {
  await prisma.$disconnect();
});

test(
  "Full API workflow using cookie authentication, CSRF and project ownership",
  { skip: !enabled },
  async () => {
    validateEnv();

    const marker = "Test-" + randomUUID().slice(0, 8);

    // Login validation normalizes email addresses to lowercase.
    const adminEmail = (marker + "@example.test").toLowerCase();
    const editorEmail = (marker + "-editor@example.test").toLowerCase();

    const secret = "Test-only-" + randomUUID();
    const hash = await bcrypt.hash(secret, 12);

    let adminId;
    let editorId;
    let projectId;
    let ownProjectId;
    let tagId;
    let eventTypeId;

    const deviceIds = [];

    const adminAgent = request.agent(app);
    const editorAgent = request.agent(app);

    let adminCsrf;
    let editorCsrf;

    async function login(agent, email) {
      const csrfResponse = await agent.get("/api/auth/csrf");

      assert.equal(csrfResponse.status, 200, "Could not obtain CSRF token.");
      assert.ok(csrfResponse.body.csrfToken);

      const response = await agent
        .post("/api/auth/login")
        .set("X-CSRF-Token", csrfResponse.body.csrfToken)
        .send({
          email,
          password: secret,
        });

      assert.equal(
        response.status,
        200,
        `Login failed for ${email}: ${response.status} - ${JSON.stringify(response.body)}`,
      );

      assert.ok(response.body.user);
      assert.equal(response.body.token, undefined);

      return response.body.csrfToken;
    }

    function mutate(agent, token, method, url) {
      return agent[method](url).set("X-CSRF-Token", token);
    }

    try {
      // --------------------------------------------------
      // 1. Create administrator directly in the database
      // --------------------------------------------------

      const admin = await prisma.user.create({
        data: {
          name: marker,
          email: adminEmail,
          passwordHash: hash,
          role: "admin",
          isActive: true,
        },
      });

      adminId = admin.id;

      const storedAdmin = await prisma.user.findUnique({
        where: {
          email: adminEmail,
        },
      });

      assert.ok(
        storedAdmin,
        "TEST ERROR: Admin user was not found in the database.",
      );

      assert.equal(
        storedAdmin.isActive,
        true,
        "TEST ERROR: Admin account is inactive.",
      );

      const adminPasswordMatches = await bcrypt.compare(
        secret,
        storedAdmin.passwordHash,
      );

      assert.equal(
        adminPasswordMatches,
        true,
        "TEST ERROR: Admin password hash does not match.",
      );

      // Administrator login
      adminCsrf = await login(adminAgent, adminEmail);

      // --------------------------------------------------
      // 2. Create editor through the API
      // --------------------------------------------------

      let response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        "/api/users",
      ).send({
        name: "Editor",
        email: editorEmail,
        password: secret,
        role: "editor",
      });

      assert.equal(
        response.status,
        201,
        `Editor creation failed: ${JSON.stringify(response.body)}`,
      );

      editorId = response.body.id;

      const storedEditor = await prisma.user.findUnique({
        where: {
          id: editorId,
        },
      });

      assert.ok(storedEditor, "Editor account was not found after creation.");

      assert.equal(
        storedEditor.isActive,
        true,
        "Editor account was created as inactive.",
      );

      assert.equal(
        storedEditor.email,
        editorEmail,
        "Editor email was stored incorrectly.",
      );

      assert.equal(
        await bcrypt.compare(secret, storedEditor.passwordHash),
        true,
        "Editor password hash does not match the submitted password.",
      );

      // Editor login
      editorCsrf = await login(editorAgent, editorEmail);

      // --------------------------------------------------
      // 3. Authentication and role protection
      // --------------------------------------------------

      assert.equal(
        (await request(app).get("/api/projects")).status,
        401,
        "Unauthenticated requests must be rejected.",
      );

      assert.equal(
        (await editorAgent.get("/api/users")).status,
        403,
        "Editors must not access administrator-only user management.",
      );

      // --------------------------------------------------
      // 4. Create storage devices
      // --------------------------------------------------

      for (const suffix of ["primary", "backup"]) {
        response = await mutate(
          adminAgent,
          adminCsrf,
          "post",
          "/api/storage-devices",
        ).send({
          name: marker + "-" + suffix,
          type: "HDD",
          capacity: 4000000000000,
          used_space: 1000000000000,
          status: "active",
        });

        assert.equal(
          response.status,
          201,
          `Storage device creation failed: ${JSON.stringify(response.body)}`,
        );

        deviceIds.push(response.body.id);
      }

      // --------------------------------------------------
      // 5. Create a unique event type for this test
      // --------------------------------------------------

      const eventType = await prisma.eventType.create({
        data: {
          name: `${marker}-Event`,
        },
      });

      eventTypeId = eventType.id;

      // --------------------------------------------------
      // 6. Create tag
      // --------------------------------------------------

      response = await mutate(adminAgent, adminCsrf, "post", "/api/tags").send({
        name: marker,
      });

      assert.equal(
        response.status,
        201,
        `Tag creation failed: ${JSON.stringify(response.body)}`,
      );

      tagId = response.body.id;

      // --------------------------------------------------
      // 7. Prepare project data
      // --------------------------------------------------

      const project = {
        client_name: marker,
        event_name: marker + " Wedding",
        event_type_id: eventTypeId,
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

      // --------------------------------------------------
      // 8. Create project as administrator
      // --------------------------------------------------

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        "/api/projects",
      ).send(project);

      assert.equal(
        response.status,
        201,
        `Project creation failed: ${JSON.stringify(response.body)}`,
      );

      projectId = response.body.id;

      assert.equal(response.body.locations.length, 2);
      assert.equal(response.body.tags.length, 1);

      // --------------------------------------------------
      // 9. Project ownership protection
      // --------------------------------------------------

      // Editor cannot edit another user's project.
      response = await mutate(
        editorAgent,
        editorCsrf,
        "patch",
        "/api/projects/" + projectId,
      ).send({
        notes: "Unauthorized edit",
      });

      assert.equal(response.status, 403);

      // Editor cannot delete another user's project.
      response = await mutate(
        editorAgent,
        editorCsrf,
        "delete",
        "/api/projects/" + projectId,
      );

      assert.equal(response.status, 403);

      // --------------------------------------------------
      // 10. Administrator-only storage management
      // --------------------------------------------------

      response = await mutate(
        editorAgent,
        editorCsrf,
        "post",
        "/api/storage-devices",
      ).send({});

      assert.equal(response.status, 403);

      // --------------------------------------------------
      // 11. Project search and filters
      // --------------------------------------------------

      response = await editorAgent.get("/api/projects").query({
        q: "Backup/" + marker,
        storage_device_id: deviceIds[1],
        tag_id: tagId,
        from: "2026-09-01",
        to: "2026-09-30",
        status: "active",
        type: "HDD",
      });

      assert.equal(
        response.status,
        200,
        `Project search failed: ${JSON.stringify(response.body)}`,
      );

      assert.equal(response.body.total, 1);
      assert.equal(response.body.items[0].id, projectId);

      // --------------------------------------------------
      // 12. Prevent deletion of referenced records
      // --------------------------------------------------

      response = await mutate(
        adminAgent,
        adminCsrf,
        "delete",
        "/api/storage-devices/" + deviceIds[0],
      );

      assert.equal(response.status, 409);

      response = await mutate(
        adminAgent,
        adminCsrf,
        "delete",
        "/api/tags/" + tagId,
      );

      assert.equal(response.status, 409);

      // --------------------------------------------------
      // 13. Reject duplicate primary locations
      // --------------------------------------------------

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        "/api/projects",
      ).send({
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

      // --------------------------------------------------
      // 14. Search input safety
      // --------------------------------------------------

      response = await adminAgent.get("/api/projects").query({
        q: "' OR 1=1 --",
      });

      assert.equal(response.status, 200);
      assert.equal(response.body.total, 0);

      // --------------------------------------------------
      // 15. Administrator can update project
      // --------------------------------------------------

      response = await mutate(
        adminAgent,
        adminCsrf,
        "patch",
        "/api/projects/" + projectId,
      ).send({
        notes: "Updated",
        tag_ids: [],
      });

      assert.equal(response.status, 200);
      assert.equal(response.body.notes, "Updated");
      assert.equal(response.body.tags.length, 0);

      // --------------------------------------------------
      // 16. Partial update preserves omitted fields
      // --------------------------------------------------

      response = await mutate(
        adminAgent,
        adminCsrf,
        "patch",
        "/api/projects/" + projectId,
      ).send({
        event_name: marker + " Updated Wedding",
      });

      assert.equal(response.status, 200);
      assert.equal(response.body.event_name, marker + " Updated Wedding");
      assert.equal(response.body.client_name, marker);
      assert.equal(response.body.locations.length, 2);

      // --------------------------------------------------
      // 17. Thumbnail ownership protection
      // --------------------------------------------------

      response = await mutate(
        editorAgent,
        editorCsrf,
        "post",
        `/api/projects/${projectId}/thumbnail`,
      ).attach("thumbnail", Buffer.from("bad"), "x.png");

      assert.equal(response.status, 403);

      // --------------------------------------------------
      // 18. Reject invalid thumbnail
      // --------------------------------------------------

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        `/api/projects/${projectId}/thumbnail`,
      ).attach("thumbnail", Buffer.from("not an image"), {
        filename: "x.png",
        contentType: "image/png",
      });

      assert.equal(response.status, 400);

      // --------------------------------------------------
      // 19. Upload valid thumbnail
      // --------------------------------------------------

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

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        `/api/projects/${projectId}/thumbnail`,
      ).attach("thumbnail", image, {
        filename: "test.png",
        contentType: "image/png",
      });

      assert.equal(
        response.status,
        200,
        `Thumbnail upload failed: ${JSON.stringify(response.body)}`,
      );

      // --------------------------------------------------
      // 20. Thumbnail authentication
      // --------------------------------------------------

      response = await request(app).get(`/api/projects/${projectId}/thumbnail`);

      assert.equal(response.status, 401);

      response = await editorAgent.get(`/api/projects/${projectId}/thumbnail`);

      assert.equal(response.status, 200);
      assert.match(response.headers["content-type"], /image\/webp/);

      // --------------------------------------------------
      // 21. Editor creates their own project
      // --------------------------------------------------

      response = await mutate(
        editorAgent,
        editorCsrf,
        "post",
        "/api/projects",
      ).send({
        ...project,
        event_name: "Editor project",
      });

      assert.equal(
        response.status,
        201,
        `Editor project creation failed: ${JSON.stringify(response.body)}`,
      );

      ownProjectId = response.body.id;

      // --------------------------------------------------
      // 22. Editor can edit their own project
      // --------------------------------------------------

      response = await mutate(
        editorAgent,
        editorCsrf,
        "patch",
        "/api/projects/" + ownProjectId,
      ).send({
        notes: "Owner edit",
      });

      assert.equal(response.status, 200);
      assert.equal(response.body.notes, "Owner edit");

      // --------------------------------------------------
      // 23. Administrator can edit any project
      // --------------------------------------------------

      response = await mutate(
        adminAgent,
        adminCsrf,
        "patch",
        "/api/projects/" + ownProjectId,
      ).send({
        notes: "Admin edit",
      });

      assert.equal(response.status, 200);

      // --------------------------------------------------
      // 24. CSRF protection
      // --------------------------------------------------

      response = await adminAgent.post("/api/tags").send({
        name: marker + "-csrf-test",
      });

      assert.equal(response.status, 403);

      // --------------------------------------------------
      // 25. Logout and session revocation
      // --------------------------------------------------

      response = await mutate(
        editorAgent,
        editorCsrf,
        "post",
        "/api/auth/logout",
      );

      assert.equal(response.status, 204);

      response = await editorAgent.get("/api/auth/me");

      assert.equal(response.status, 401);
    } finally {
      // --------------------------------------------------
      // 26. Clean up test records in foreign-key-safe order
      // --------------------------------------------------

      const cleanupProjectIds = [projectId, ownProjectId].filter(
        (id) => id !== undefined && id !== null,
      );

      if (cleanupProjectIds.length) {
        await prisma.projectLocation.deleteMany({
          where: {
            projectId: {
              in: cleanupProjectIds,
            },
          },
        });

        await prisma.projectTag.deleteMany({
          where: {
            projectId: {
              in: cleanupProjectIds,
            },
          },
        });

        await prisma.project.deleteMany({
          where: {
            id: {
              in: cleanupProjectIds,
            },
          },
        });
      }

      if (tagId !== undefined && tagId !== null) {
        await prisma.tag.deleteMany({
          where: {
            id: tagId,
          },
        });
      }

      if (eventTypeId !== undefined && eventTypeId !== null) {
        await prisma.eventType.deleteMany({
          where: {
            id: eventTypeId,
          },
        });
      }

      if (deviceIds.length) {
        await prisma.storageDevice.deleteMany({
          where: {
            id: {
              in: deviceIds,
            },
          },
        });
      }

      const cleanupUserIds = [editorId, adminId].filter(
        (id) => id !== undefined && id !== null,
      );

      if (cleanupUserIds.length) {
        await prisma.authSession.deleteMany({
          where: {
            userId: {
              in: cleanupUserIds,
            },
          },
        });

        await prisma.passwordResetRequest.deleteMany({
          where: {
            userId: {
              in: cleanupUserIds,
            },
          },
        });

        await prisma.user.deleteMany({
          where: {
            id: {
              in: cleanupUserIds,
            },
          },
        });
      }
    }
  },
);
