import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { canEdit } from "../middleware/auth.js";
import { assert } from "../utils/errors.js";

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
    counts: {
      new_files: counts.new,
      existing_files: counts.existing,
      possible_duplicates: counts.possible_duplicate,
    },
    files: classified.map(({ file, status, matched_file }) => ({
      relative_path: file.relativePath,
      name: file.filename,
      extension: file.extension,
      category: file.category,
      size: Number(file.size),
      last_modified: file.fileModifiedAt?.toISOString() ?? null,
      status,
      matched_file,
    })),
  });
});

// Register approved scanner files.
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

    const mediaImport = await tx.mediaImport.create({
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

    return mediaImport;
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

export default router;
