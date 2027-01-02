import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { canEdit } from "../middleware/auth.js";
import { assert } from "../utils/errors.js";
import { projectSchema } from "../utils/validation.js";
import { saveRelations } from "../services/projects.js";

const router = Router();
const MAX_FILES_PER_IMPORT = 5000;

const scannedFileSchema = z
  .object({
    relative_path: z.string().trim().min(1).max(1000),
    name: z.string().trim().min(1).max(255),
    extension: z.string().trim().max(20).default(""),
    category: z.enum(["video", "audio", "image"]),
    size: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    last_modified: z
      .number()
      .int()
      .nonnegative()
      .max(8640000000000000)
      .nullable()
      .optional(),
  })
  .strict();

const requestSchema = z
  .object({
    project_location_id: z.number().int().positive().max(2147483647),
    device_relative_root_path: z.string().trim().min(1).max(500),
    source_scan_id: z.uuid(),
    files: z.array(scannedFileSchema).min(1).max(MAX_FILES_PER_IMPORT),
  })
  .strict();

const importSchema = requestSchema.extend({
  include_possible_duplicates: z.boolean().default(false),
});

const newProjectRequestSchema = z
  .object({
    storage_device_id: z.number().int().positive().max(2147483647),
    device_relative_root_path: z.string().trim().min(1).max(500),
    source_scan_id: z.uuid(),
    project: z.unknown(),
    files: z.array(scannedFileSchema).min(1).max(MAX_FILES_PER_IMPORT),
  })
  .strict();

const newProjectImportSchema = newProjectRequestSchema.extend({
  include_possible_duplicates: z.boolean().default(false),
});

function normalizeRelativePath(value, label = "Path") {
  const normalized = value.normalize("NFC").replaceAll("\\", "/");
  const parts = normalized.split("/");

  assert(
    !normalized.startsWith("/") &&
      !/[:\x00-\x1f<>"|?*]/.test(normalized) &&
      parts.every((part) => part && part !== "." && part !== ".."),
    400,
    `${label} must be a valid relative path without drive letters or dot segments.`,
  );

  return normalized;
}

function pathHash(relativePath) {
  return createHash("sha256")
    .update(relativePath.normalize("NFC").toLocaleLowerCase("en-US"), "utf8")
    .digest("hex");
}

function isSameOrChildPath(candidate, parent) {
  const normalizedCandidate = candidate
    .normalize("NFC")
    .replaceAll("\\", "/")
    .replace(/\/+$/, "")
    .toLocaleLowerCase("en-US");

  const normalizedParent = parent
    .normalize("NFC")
    .replaceAll("\\", "/")
    .replace(/\/+$/, "")
    .toLocaleLowerCase("en-US");

  return (
    normalizedCandidate === normalizedParent ||
    normalizedCandidate.startsWith(`${normalizedParent}/`)
  );
}

function normalizeFiles(files, rootPath) {
  const seenPaths = new Set();

  return files.map((file, index) => {
    const scannedPath = normalizeRelativePath(
      file.relative_path,
      `File ${index + 1} path`,
    );

    const filename = file.name.normalize("NFC");
    const pathFilename = scannedPath.split("/").at(-1);

    assert(
      pathFilename.toLocaleLowerCase("en-US") ===
        filename.toLocaleLowerCase("en-US"),
      400,
      `File ${index + 1}: name must match the final segment of relative_path.`,
    );

    const relativePath = normalizeRelativePath(
      `${rootPath}/${scannedPath}`,
      `File ${index + 1} device path`,
    );

    const hash = pathHash(relativePath);

    assert(
      !seenPaths.has(hash),
      400,
      "The submitted file list contains duplicate paths.",
    );

    seenPaths.add(hash);

    const modifiedAt =
      file.last_modified === undefined || file.last_modified === null
        ? null
        : new Date(file.last_modified);

    assert(
      modifiedAt === null || !Number.isNaN(modifiedAt.getTime()),
      400,
      `File ${index + 1}: last_modified is invalid.`,
    );

    return {
      relativePath,
      relativePathHash: hash,
      filename,
      extension: file.extension.replace(/^\./, "").toUpperCase(),
      category: file.category,
      size: BigInt(file.size),
      fileModifiedAt: modifiedAt,
    };
  });
}

async function getAuthorizedLocation(projectLocationId, user, rootPath) {
  const location = await prisma.projectLocation.findUnique({
    where: { id: projectLocationId },
    select: {
      id: true,
      storageDeviceId: true,
      folderPath: true,
      project: {
        select: {
          createdBy: true,
        },
      },
    },
  });

  assert(location, 404, "Project storage location not found.");

  assert(
    canEdit(user, { created_by: location.project.createdBy }),
    403,
    "You do not have permission to import media into this project.",
  );

  assert(
    isSameOrChildPath(rootPath, location.folderPath),
    400,
    "The scan root must be the registered project folder or one of its subfolders.",
  );

  return location;
}

async function getAvailableDevice(storageDeviceId) {
  const device = await prisma.storageDevice.findUnique({
    where: { id: storageDeviceId },
    select: {
      id: true,
      name: true,
      status: true,
    },
  });

  assert(device, 404, "Storage device not found.");

  assert(
    device.status === "active",
    409,
    "The selected storage device is not active.",
  );

  return device;
}

async function classifyFiles(client, storageDeviceId, files) {
  const pathHashes = files.map((file) => file.relativePathHash);
  const candidatePairs = new Map();

  for (const file of files) {
    const key = `${file.filename.toLocaleLowerCase("en-US")}\u0000${file.size}`;

    candidatePairs.set(key, {
      filename: file.filename,
      size: file.size,
    });
  }

  const possibleMatchConditions = [...candidatePairs.values()].map((item) => ({
    filename: {
      equals: item.filename,
      mode: "insensitive",
    },
    size: item.size,
  }));

  const existing = await client.mediaFile.findMany({
    where: {
      storageDeviceId,
      OR: [
        {
          relativePathHash: {
            in: pathHashes,
          },
        },
        ...possibleMatchConditions,
      ],
    },
    select: {
      id: true,
      relativePath: true,
      relativePathHash: true,
      filename: true,
      size: true,
    },
  });

  const byHash = new Map(existing.map((item) => [item.relativePathHash, item]));
  const byNameAndSize = new Map();

  for (const item of existing) {
    const key = `${item.filename.toLocaleLowerCase("en-US")}\u0000${item.size}`;
    const matches = byNameAndSize.get(key) ?? [];

    matches.push(item);
    byNameAndSize.set(key, matches);
  }

  return files.map((file) => {
    const exact = byHash.get(file.relativePathHash);

    if (exact) {
      return {
        file,
        status: "existing",
        matched_file: {
          id: exact.id,
          relative_path: exact.relativePath,
        },
      };
    }

    const possible =
      byNameAndSize.get(
        `${file.filename.toLocaleLowerCase("en-US")}\u0000${file.size}`,
      ) ?? [];

    if (possible.length > 0) {
      return {
        file,
        status: "possible_duplicate",
        matched_file: {
          id: possible[0].id,
          relative_path: possible[0].relativePath,
        },
      };
    }

    return {
      file,
      status: "new",
      matched_file: null,
    };
  });
}

function summarize(classified) {
  return classified.reduce(
    (result, item) => {
      result[item.status] += 1;
      return result;
    },
    {
      new: 0,
      existing: 0,
      possible_duplicate: 0,
    },
  );
}

function formatClassifiedFiles(classified) {
  return classified.map(({ file, status, matched_file }) => ({
    relative_path: file.relativePath,
    name: file.filename,
    extension: file.extension,
    category: file.category,
    size: Number(file.size),
    last_modified: file.fileModifiedAt?.toISOString() ?? null,
    status,
    matched_file,
  }));
}

function formatCounts(counts) {
  return {
    new_files: counts.new,
    existing_files: counts.existing,
    possible_duplicates: counts.possible_duplicate,
  };
}

async function previewNewProject(input) {
  const rootPath = normalizeRelativePath(
    input.device_relative_root_path,
    "Device-relative root path",
  );

  const projectInput = projectSchema.parse({
    ...input.project,
    locations: [
      {
        storage_device_id: input.storage_device_id,
        folder_path: rootPath,
        copy_type: "primary",
      },
    ],
  });

  const device = await getAvailableDevice(input.storage_device_id);
  const files = normalizeFiles(input.files, rootPath);

  const classified = await classifyFiles(prisma, device.id, files);
  const counts = summarize(classified);

  return {
    rootPath,
    projectInput,
    device,
    files,
    classified,
    counts,
  };
}

// Preview selected files against the entire registered storage device.
router.post("/preview", async (req, res) => {
  const input = requestSchema.parse(req.body);

  const rootPath = normalizeRelativePath(
    input.device_relative_root_path,
    "Device-relative root path",
  );

  const location = await getAuthorizedLocation(
    input.project_location_id,
    req.user,
    rootPath,
  );

  const files = normalizeFiles(input.files, rootPath);

  const classified = await classifyFiles(
    prisma,
    location.storageDeviceId,
    files,
  );

  const counts = summarize(classified);

  res.json({
    source_scan_id: input.source_scan_id,
    project_location_id: input.project_location_id,
    storage_device_id: location.storageDeviceId,
    device_relative_root_path: rootPath,
    total_files: files.length,
    counts: formatCounts(counts),
    files: formatClassifiedFiles(classified),
  });
});

// Register approved scanner files in an existing project.
router.post("/", async (req, res) => {
  const input = importSchema.parse(req.body);

  const rootPath = normalizeRelativePath(
    input.device_relative_root_path,
    "Device-relative root path",
  );

  const location = await getAuthorizedLocation(
    input.project_location_id,
    req.user,
    rootPath,
  );

  const files = normalizeFiles(input.files, rootPath);

  const alreadyImported = await prisma.mediaImport.findUnique({
    where: {
      projectLocationId_sourceScanId: {
        projectLocationId: input.project_location_id,
        sourceScanId: input.source_scan_id,
      },
    },
    select: {
      id: true,
    },
  });

  assert(
    !alreadyImported,
    409,
    "This scan has already been imported into this project location.",
  );

  const result = await prisma.$transaction(async (tx) => {
    const classified = await classifyFiles(tx, location.storageDeviceId, files);

    const counts = summarize(classified);

    const candidates = classified.filter(
      (item) =>
        item.status === "new" ||
        (item.status === "possible_duplicate" &&
          input.include_possible_duplicates),
    );

    const created =
      candidates.length > 0
        ? await tx.mediaFile.createMany({
            data: candidates.map(({ file }) => ({
              projectLocationId: input.project_location_id,
              storageDeviceId: location.storageDeviceId,
              relativePath: file.relativePath,
              relativePathHash: file.relativePathHash,
              filename: file.filename,
              extension: file.extension,
              category: file.category,
              size: file.size,
              fileModifiedAt: file.fileModifiedAt,
            })),
            skipDuplicates: true,
          })
        : { count: 0 };

    return tx.mediaImport.create({
      data: {
        projectLocationId: input.project_location_id,
        userId: req.user.id,
        sourceScanId: input.source_scan_id,
        status: "completed",
        totalFiles: files.length,
        newFiles: created.count,
        existingFiles: counts.existing,
        possibleDuplicates: counts.possible_duplicate,
      },
      select: {
        id: true,
        sourceScanId: true,
        totalFiles: true,
        newFiles: true,
        existingFiles: true,
        possibleDuplicates: true,
        createdAt: true,
      },
    });
  });

  res.status(201).json({
    message: "Media inventory import completed.",
    import: {
      id: result.id,
      source_scan_id: result.sourceScanId,
      total_files: result.totalFiles,
      new_files: result.newFiles,
      existing_files: result.existingFiles,
      possible_duplicates: result.possibleDuplicates,
      created_at: result.createdAt,
    },
  });
});

// Preview a new project and its selected scanner files.
// This endpoint does not create or modify database records.
router.post("/new-project/preview", async (req, res) => {
  const input = newProjectRequestSchema.parse(req.body);

  const preview = await previewNewProject(input);

  res.json({
    source_scan_id: input.source_scan_id,
    storage_device_id: preview.device.id,
    storage_device_name: preview.device.name,
    device_relative_root_path: preview.rootPath,
    project: {
      client_name: preview.projectInput.client_name,
      event_name: preview.projectInput.event_name,
      event_type_id: preview.projectInput.event_type_id,
      event_date: preview.projectInput.event_date,
      description: preview.projectInput.description,
      notes: preview.projectInput.notes,
      tag_ids: preview.projectInput.tag_ids,
    },
    total_files: preview.files.length,
    counts: formatCounts(preview.counts),
    files: formatClassifiedFiles(preview.classified),
  });
});

// Create a new project and register its selected media inventory atomically.
router.post("/new-project", async (req, res) => {
  const input = newProjectImportSchema.parse(req.body);

  const rootPath = normalizeRelativePath(
    input.device_relative_root_path,
    "Device-relative root path",
  );

  const projectInput = projectSchema.parse({
    ...input.project,
    locations: [
      {
        storage_device_id: input.storage_device_id,
        folder_path: rootPath,
        copy_type: "primary",
      },
    ],
  });

  const device = await getAvailableDevice(input.storage_device_id);
  const files = normalizeFiles(input.files, rootPath);

  const result = await prisma.$transaction(async (tx) => {
    // Recheck device status inside the transaction.
    const currentDevice = await tx.storageDevice.findUnique({
      where: { id: device.id },
      select: {
        id: true,
        status: true,
      },
    });

    assert(currentDevice, 404, "Storage device not found.");

    assert(
      currentDevice.status === "active",
      409,
      "The selected storage device is not active.",
    );

    // Create the project using the existing project service.
    const project = await tx.project.create({
      data: {
        clientName: projectInput.client_name,
        eventName: projectInput.event_name,
        eventTypeId: projectInput.event_type_id,
        eventDate: projectInput.event_date
          ? new Date(`${projectInput.event_date}T00:00:00.000Z`)
          : null,
        description: projectInput.description,
        notes: projectInput.notes,
        createdBy: req.user.id,
      },
    });

    // Create its primary storage location and project relationships.
    await saveRelations(tx, project.id, projectInput);

    const location = await tx.projectLocation.findFirst({
      where: {
        projectId: project.id,
        copyType: "primary",
      },
      select: {
        id: true,
        storageDeviceId: true,
        folderPath: true,
      },
    });

    assert(location, 500, "Could not create the project storage location.");

    // Check the entire physical device, including other projects.
    const classified = await classifyFiles(tx, location.storageDeviceId, files);

    const counts = summarize(classified);

    const candidates = classified.filter(
      (item) =>
        item.status === "new" ||
        (item.status === "possible_duplicate" &&
          input.include_possible_duplicates),
    );

    const created =
      candidates.length > 0
        ? await tx.mediaFile.createMany({
            data: candidates.map(({ file }) => ({
              projectLocationId: location.id,
              storageDeviceId: location.storageDeviceId,
              relativePath: file.relativePath,
              relativePathHash: file.relativePathHash,
              filename: file.filename,
              extension: file.extension,
              category: file.category,
              size: file.size,
              fileModifiedAt: file.fileModifiedAt,
            })),
            skipDuplicates: true,
          })
        : { count: 0 };

    const mediaImport = await tx.mediaImport.create({
      data: {
        projectLocationId: location.id,
        userId: req.user.id,
        sourceScanId: input.source_scan_id,
        status: "completed",
        totalFiles: files.length,
        newFiles: created.count,
        existingFiles: counts.existing,
        possibleDuplicates: counts.possible_duplicate,
      },
      select: {
        id: true,
        sourceScanId: true,
        totalFiles: true,
        newFiles: true,
        existingFiles: true,
        possibleDuplicates: true,
        createdAt: true,
      },
    });

    return {
      project,
      location,
      mediaImport,
    };
  });

  res.status(201).json({
    message: "Project and media inventory created successfully.",
    project: {
      id: result.project.id,
      client_name: result.project.clientName,
      event_name: result.project.eventName,
      event_type_id: result.project.eventTypeId,
      event_date: result.project.eventDate,
    },
    location: {
      id: result.location.id,
      storage_device_id: result.location.storageDeviceId,
      folder_path: result.location.folderPath,
      copy_type: "primary",
    },
    import: {
      id: result.mediaImport.id,
      source_scan_id: result.mediaImport.sourceScanId,
      total_files: result.mediaImport.totalFiles,
      new_files: result.mediaImport.newFiles,
      existing_files: result.mediaImport.existingFiles,
      possible_duplicates: result.mediaImport.possibleDuplicates,
      created_at: result.mediaImport.createdAt,
    },
  });
});

export default router;
