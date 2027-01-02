import test, { after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcrypt";
import { createHash, randomUUID } from "node:crypto";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { validateEnv } from "../src/config/env.js";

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

function hashPath(relativePath) {
  return createHash("sha256")
    .update(relativePath.normalize("NFC").toLocaleLowerCase("en-US"), "utf8")
    .digest("hex");
}

test(
  "Media scanner preview, duplicate detection, import and project permissions",
  { skip: !enabled },
  async () => {
    validateEnv();

    const marker = `MediaTest-${randomUUID().slice(0, 8)}`;
    const secret = `Test-only-${randomUUID()}`;
    const passwordHash = await bcrypt.hash(secret, 12);

    const adminEmail = `${marker}-admin@example.test`.toLowerCase();
    const editorEmail = `${marker}-editor@example.test`.toLowerCase();

    let adminId;
    let editorId;
    let eventTypeId;
    let deviceId;
    let projectId;
    let projectLocationId;

    const adminAgent = request.agent(app);
    const editorAgent = request.agent(app);

    async function login(agent, email) {
      const csrfResponse = await agent.get("/api/auth/csrf");

      assert.equal(
        csrfResponse.status,
        200,
        "Could not obtain the CSRF token.",
      );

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
        `Login failed: ${JSON.stringify(response.body)}`,
      );

      return response.body.csrfToken;
    }

    function mutate(agent, csrfToken, method, url) {
      return agent[method](url).set("X-CSRF-Token", csrfToken);
    }

    try {
      // 1. Create test users.

      const admin = await prisma.user.create({
        data: {
          name: `${marker} Admin`,
          email: adminEmail,
          passwordHash,
          role: "admin",
          isActive: true,
        },
      });

      adminId = admin.id;

      const editor = await prisma.user.create({
        data: {
          name: `${marker} Editor`,
          email: editorEmail,
          passwordHash,
          role: "editor",
          isActive: true,
        },
      });

      editorId = editor.id;

      const adminCsrf = await login(adminAgent, adminEmail);
      const editorCsrf = await login(editorAgent, editorEmail);

      // 2. Create a project and storage location.

      const eventType = await prisma.eventType.create({
        data: {
          name: `${marker} Event`,
        },
      });

      eventTypeId = eventType.id;

      const device = await prisma.storageDevice.create({
        data: {
          name: `${marker} Drive`,
          type: "HDD",
          capacity: 4000000000000n,
          usedSpace: 0n,
          status: "active",
          serialNumber: `${marker}-SERIAL`,
          notes: "Media import integration test.",
        },
      });

      deviceId = device.id;

      const project = await prisma.project.create({
        data: {
          clientName: marker,
          eventName: `${marker} Project`,
          eventTypeId,
          description: "Media import integration test.",
          notes: "",
          createdBy: adminId,
        },
      });

      projectId = project.id;

      const location = await prisma.projectLocation.create({
        data: {
          projectId,
          storageDeviceId: deviceId,
          folderPath: `Archive/${marker}`,
          copyType: "primary",
        },
      });

      projectLocationId = location.id;

      // 3. Seed existing files using complete device-relative paths.
      //    One exact path and one same-name/same-size possible duplicate.

      const existingScanPath = `FolderA/${marker}-existing.mp4`;
      const duplicateScanPath = `FolderA/${marker}-duplicate.mp4`;

      const existingPath = `${location.folderPath}/${existingScanPath}`;
      const possibleDuplicatePath = `${location.folderPath}/${duplicateScanPath}`;

      await prisma.mediaFile.createMany({
        data: [
          {
            projectLocationId,
            storageDeviceId: device.id,
            relativePath: existingPath,
            relativePathHash: hashPath(existingPath),
            filename: `${marker}-existing.mp4`,
            extension: "MP4",
            category: "video",
            size: 1000n,
          },
          {
            projectLocationId,
            storageDeviceId: device.id,
            relativePath: possibleDuplicatePath,
            relativePathHash: hashPath(possibleDuplicatePath),
            filename: `${marker}-duplicate.mp4`,
            extension: "MP4",
            category: "video",
            size: 2000n,
          },
        ],
      });

      const sourceScanId = randomUUID();

      const files = [
        {
          relative_path: existingScanPath,
          name: `${marker}-existing.mp4`,
          extension: "MP4",
          category: "video",
          size: 1000,
          last_modified: Date.now(),
        },
        {
          relative_path: `FolderB/${marker}-duplicate.mp4`,
          name: `${marker}-duplicate.mp4`,
          extension: "MP4",
          category: "video",
          size: 2000,
          last_modified: Date.now(),
        },
        {
          relative_path: `FolderB/${marker}-new.mp4`,
          name: `${marker}-new.mp4`,
          extension: "MP4",
          category: "video",
          size: 3000,
          last_modified: Date.now(),
        },
      ];

      const payload = {
        project_location_id: projectLocationId,
        device_relative_root_path: location.folderPath,
        source_scan_id: sourceScanId,
        files,
      };

      // 4. Verify an unauthorized editor cannot preview another user's project.

      let response = await mutate(
        editorAgent,
        editorCsrf,
        "post",
        "/api/media-imports/preview",
      ).send(payload);

      assert.equal(
        response.status,
        403,
        "A user must not preview another user's project inventory.",
      );

      // 5. Preview as the project owner.

      const beforePreview = await prisma.mediaFile.count({
        where: { projectLocationId },
      });

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        "/api/media-imports/preview",
      ).send(payload);

      assert.equal(
        response.status,
        200,
        `Preview failed: ${JSON.stringify(response.body)}`,
      );

      assert.equal(response.body.total_files, 3);
      assert.equal(response.body.counts.existing_files, 1);
      assert.equal(response.body.counts.possible_duplicates, 1);
      assert.equal(response.body.counts.new_files, 1);

      assert.deepEqual(
        response.body.files.map((file) => file.status),
        ["existing", "possible_duplicate", "new"],
      );

      const afterPreview = await prisma.mediaFile.count({
        where: { projectLocationId },
      });

      assert.equal(
        afterPreview,
        beforePreview,
        "Preview must not write media records to the database.",
      );

      // 6. Verify an unauthorized editor cannot import.

      response = await mutate(
        editorAgent,
        editorCsrf,
        "post",
        "/api/media-imports",
      ).send(payload);

      assert.equal(
        response.status,
        403,
        "A user must not import into another user's project.",
      );

      // 7. Import as the project owner.
      //    Possible duplicates are excluded by default.

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        "/api/media-imports",
      ).send(payload);

      assert.equal(
        response.status,
        201,
        `Import failed: ${JSON.stringify(response.body)}`,
      );

      assert.equal(response.body.import.total_files, 3);
      assert.equal(response.body.import.new_files, 1);
      assert.equal(response.body.import.existing_files, 1);
      assert.equal(response.body.import.possible_duplicates, 1);

      // Only the genuinely new file should have been inserted.

      const importedNewFile = await prisma.mediaFile.findFirst({
        where: {
          projectLocationId,
          relativePath: `${location.folderPath}/FolderB/${marker}-new.mp4`,
        },
      });

      assert.ok(importedNewFile, "The new file was not registered.");

      const possibleDuplicateWasImported = await prisma.mediaFile.findFirst({
        where: {
          projectLocationId,
          relativePath: `${location.folderPath}/FolderB/${marker}-duplicate.mp4`,
        },
      });

      assert.equal(
        possibleDuplicateWasImported,
        null,
        "Possible duplicates must not be imported by default.",
      );

      const importRecord = await prisma.mediaImport.findUnique({
        where: {
          projectLocationId_sourceScanId: {
            projectLocationId,
            sourceScanId,
          },
        },
      });

      assert.ok(importRecord, "Import history record was not created.");

      // 8. The same scan must not be imported twice.

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        "/api/media-imports",
      ).send(payload);

      assert.equal(
        response.status,
        409,
        "A repeated import of the same scan must be rejected.",
      );

      // 9. A second scan can explicitly include possible duplicates.

      const secondScanPayload = {
        ...payload,
        source_scan_id: randomUUID(),
        files: [files[1]],
        include_possible_duplicates: true,
      };

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        "/api/media-imports",
      ).send(secondScanPayload);

      assert.equal(
        response.status,
        201,
        `Approved possible-duplicate import failed: ${JSON.stringify(response.body)}`,
      );

      assert.equal(response.body.import.possible_duplicates, 1);
      assert.equal(response.body.import.new_files, 1);

      const approvedDuplicate = await prisma.mediaFile.findFirst({
        where: {
          projectLocationId,
          relativePath: `${location.folderPath}/FolderB/${marker}-duplicate.mp4`,
        },
      });

      assert.ok(
        approvedDuplicate,
        "An explicitly approved possible duplicate was not imported.",
      );

      // 10. Reject unsafe relative paths.

      response = await mutate(
        adminAgent,
        adminCsrf,
        "post",
        "/api/media-imports/preview",
      ).send({
        ...payload,
        source_scan_id: randomUUID(),
        files: [
          {
            ...files[2],
            relative_path: "../outside.mp4",
            name: "outside.mp4",
          },
        ],
      });

      assert.equal(response.status, 400, "Path traversal must be rejected.");
    } finally {
      // Remove scanner records before their parent project/location.

      if (projectLocationId) {
        await prisma.mediaImport.deleteMany({
          where: { projectLocationId },
        });

        await prisma.mediaFile.deleteMany({
          where: { projectLocationId },
        });

        await prisma.projectLocation.deleteMany({
          where: { id: projectLocationId },
        });
      }

      if (projectId) {
        await prisma.project.deleteMany({
          where: { id: projectId },
        });
      }

      if (deviceId) {
        await prisma.storageDevice.deleteMany({
          where: { id: deviceId },
        });
      }

      if (eventTypeId) {
        await prisma.eventType.deleteMany({
          where: { id: eventTypeId },
        });
      }

      const userIds = [adminId, editorId].filter(
        (id) => id !== undefined && id !== null,
      );

      if (userIds.length) {
        await prisma.authSession.deleteMany({
          where: {
            userId: { in: userIds },
          },
        });

        await prisma.passwordResetRequest.deleteMany({
          where: {
            userId: { in: userIds },
          },
        });

        await prisma.user.deleteMany({
          where: {
            id: { in: userIds },
          },
        });
      }
    }
  },
);
