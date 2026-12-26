import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { admin, canEdit } from "../middleware/auth.js";
import {
  projectSchema,
  projectUpdateSchema,
  filterSchema,
  parseId,
} from "../utils/validation.js";
import { assert, HttpError } from "../utils/errors.js";
import {
  getProject,
  hydrate,
  saveRelations,
  searchWhere,
} from "../services/projects.js";

const router = Router();

// --------------------------------------------------
// PROJECT AUTHORIZATION
// --------------------------------------------------

async function editable(req, res, next) {
  req.project = await getProject(parseId(req.params.id));

  assert(
    canEdit(req.user, req.project),
    403,
    "You can edit only projects you created.",
  );

  next();
}

// --------------------------------------------------
// THUMBNAIL FILE CLEANUP
// --------------------------------------------------

async function removeFile(name) {
  if (!name) return;

  await unlink(path.join(env.uploads, path.basename(name))).catch((error) => {
    if (error.code !== "ENOENT") {
      console.error("Thumbnail cleanup failed:", error.code);
    }
  });
}

// --------------------------------------------------
// LIST AND SEARCH PROJECTS
// --------------------------------------------------

router.get("/", async (req, res) => {
  const filters = filterSchema.parse(req.query);
  const where = searchWhere(filters);

  const [total, rows] = await Promise.all([
    prisma.project.count({ where }),

    prisma.project.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      select: { id: true },
    }),
  ]);

  res.json({
    items: await hydrate(rows),
    total,
    page: filters.page,
    limit: filters.limit,
  });
});

// --------------------------------------------------
// GET ONE PROJECT
// --------------------------------------------------

router.get("/:id", async (req, res) => {
  const project = await getProject(parseId(req.params.id));

  res.json(project);
});

// --------------------------------------------------
// CREATE PROJECT
// --------------------------------------------------

router.post("/", async (req, res) => {
  const data = projectSchema.parse(req.body);

  const projectId = await prisma.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        clientName: data.client_name,
        eventName: data.event_name,
        eventTypeId: data.event_type_id,
        eventDate: data.event_date
          ? new Date(`${data.event_date}T00:00:00.000Z`)
          : null,
        description: data.description,
        notes: data.notes,
        createdBy: req.user.id,
      },
      select: { id: true },
    });

    await saveRelations(tx, project.id, data);

    return project.id;
  });

  res.status(201).json(await getProject(projectId));
});

// --------------------------------------------------
// UPDATE PROJECT
// --------------------------------------------------

async function updateProject(req, res) {
  const data = projectUpdateSchema.parse(req.body);
  const id = req.project.id;

  await prisma.$transaction(async (tx) => {
    // Serialize concurrent edits to this project.
    await tx.$queryRaw`
      SELECT id
      FROM projects
      WHERE id = ${id}
      FOR UPDATE
    `;

    // Build an update containing only supplied attributes.
    const updateData = {
      ...(data.client_name !== undefined && {
        clientName: data.client_name,
      }),
      ...(data.event_name !== undefined && {
        eventName: data.event_name,
      }),
      ...(data.event_type_id !== undefined && {
        eventTypeId: data.event_type_id,
      }),
      ...(data.event_date !== undefined && {
        eventDate: data.event_date
          ? new Date(`${data.event_date}T00:00:00.000Z`)
          : null,
      }),
      ...(data.description !== undefined && {
        description: data.description,
      }),
      ...(data.notes !== undefined && {
        notes: data.notes,
      }),
    };

    if (Object.keys(updateData).length > 0) {
      await tx.project.update({
        where: { id },
        data: updateData,
      });
    }

    // Only supplied relationships are changed.
    await saveRelations(tx, id, data);
  });

  res.json(await getProject(id));
}

router.patch("/:id", editable, updateProject);

// --------------------------------------------------
// DELETE PROJECT
// --------------------------------------------------

router.delete("/:id", admin, async (req, res) => {
  const id = parseId(req.params.id);

  const thumbnailPath = await prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({
      where: { id },
      select: { thumbnailPath: true },
    });

    assert(project, 404, "Project not found.");

    await tx.project.delete({
      where: { id },
    });

    return project.thumbnailPath;
  });

  await removeFile(thumbnailPath);

  res.status(204).end();
});

// --------------------------------------------------
// THUMBNAIL UPLOAD CONFIGURATION
// --------------------------------------------------

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 1,
    fields: 0,
  },
  fileFilter(req, file, callback) {
    callback(
      null,
      ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype),
    );
  },
});

// --------------------------------------------------
// UPLOAD / REPLACE THUMBNAIL
// --------------------------------------------------

router.post(
  "/:id/thumbnail",
  editable,
  upload.single("thumbnail"),
  async (req, res) => {
    assert(req.file, 400, "Choose a JPEG, PNG or WebP image, up to 2 MB.");

    let buffer;

    try {
      const metadata = await sharp(req.file.buffer, {
        limitInputPixels: 20000000,
      }).metadata();

      assert(
        ["jpeg", "png", "webp"].includes(metadata.format),
        400,
        "Unsupported image format.",
      );

      buffer = await sharp(req.file.buffer, {
        limitInputPixels: 20000000,
      })
        .rotate()
        .resize(800, 800, {
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 80 })
        .toBuffer();
    } catch (error) {
      if (error instanceof HttpError) throw error;

      throw new HttpError(
        400,
        "Invalid image. Use a JPEG, PNG or WebP under 20 megapixels.",
      );
    }

    await mkdir(env.uploads, {
      recursive: true,
    });

    const name = `${randomUUID()}.webp`;
    const filePath = path.join(env.uploads, name);

    await writeFile(filePath, buffer, {
      flag: "wx",
    });

    let oldThumbnail;

    try {
      oldThumbnail = await prisma.$transaction(async (tx) => {
        const project = await tx.project.findUnique({
          where: { id: req.project.id },
          select: { thumbnailPath: true },
        });

        assert(project, 404, "Project not found.");

        await tx.project.update({
          where: { id: req.project.id },
          data: { thumbnailPath: name },
        });

        return project.thumbnailPath;
      });
    } catch (error) {
      await removeFile(name);
      throw error;
    }

    await removeFile(oldThumbnail);

    res.json({
      message: "Thumbnail saved.",
    });
  },
);

// --------------------------------------------------
// GET THUMBNAIL
// --------------------------------------------------

router.get("/:id/thumbnail", async (req, res) => {
  const project = await prisma.project.findUnique({
    where: {
      id: parseId(req.params.id),
    },
    select: {
      thumbnailPath: true,
    },
  });

  assert(project?.thumbnailPath, 404, "No thumbnail found.");

  res.set("Cache-Control", "private, no-store");

  res.sendFile(path.join(env.uploads, path.basename(project.thumbnailPath)));
});

// --------------------------------------------------
// DELETE THUMBNAIL
// --------------------------------------------------

router.delete("/:id/thumbnail", editable, async (req, res) => {
  const oldThumbnail = await prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({
      where: { id: req.project.id },
      select: { thumbnailPath: true },
    });

    assert(project, 404, "Project not found.");

    await tx.project.update({
      where: { id: req.project.id },
      data: { thumbnailPath: null },
    });

    return project.thumbnailPath;
  });

  await removeFile(oldThumbnail);

  res.status(204).end();
});

export default router;
