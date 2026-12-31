import { Router } from "express";
import bcrypt from "bcrypt";

import { prisma } from "../config/prisma.js";
import { admin } from "../middleware/auth.js";
import {
  deviceSchema,
  deviceUpdateSchema,
  userSchema,
  userUpdateSchema,
  labelSchema,
  parseId,
} from "../utils/validation.js";
import { assert } from "../utils/errors.js";

// Convert PostgreSQL BigInt values into safe JSON numbers.
function serializeDevice(device) {
  return {
    id: device.id,
    name: device.name,
    type: device.type,
    capacity: Number(device.capacity),
    used_space: Number(device.usedSpace),
    available_space: Number(device.capacity - device.usedSpace),
    status: device.status,
    serial_number: device.serialNumber,
    notes: device.notes,
    created_at: device.createdAt,
    updated_at: device.updatedAt,
    ...(device._count ? { project_count: device._count.projectLocations } : {}),
  };
}

function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    is_active: user.isActive,
    created_at: user.createdAt,
    reset_requested_at: user.passwordResetRequest?.requestedAt ?? null,
  };
}

// --------------------------------------------------
// STORAGE DEVICES
// --------------------------------------------------

export const devices = Router();

devices.get("/", async (req, res) => {
  const rows = await prisma.storageDevice.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: { projectLocations: true },
      },
    },
  });

  res.json(rows.map(serializeDevice));
});

devices.get("/:id", async (req, res) => {
  const device = await prisma.storageDevice.findUnique({
    where: { id: parseId(req.params.id) },
  });

  assert(device, 404, "Drive not found.");

  res.json(serializeDevice(device));
});

devices.post("/", admin, async (req, res) => {
  const data = deviceSchema.parse(req.body);

  const device = await prisma.storageDevice.create({
    data: {
      name: data.name,
      type: data.type,
      capacity: BigInt(data.capacity),
      usedSpace: BigInt(data.used_space),
      status: data.status,
      serialNumber: data.serial_number,
      notes: data.notes,
    },
  });

  res.status(201).json({ id: device.id });
});

async function updateDevice(req, res) {
  const id = parseId(req.params.id);
  const data = deviceUpdateSchema.parse(req.body);

  const existing = await prisma.storageDevice.findUnique({
    where: { id },
  });

  assert(existing, 404, "Drive not found.");

  const capacity =
    data.capacity !== undefined ? BigInt(data.capacity) : existing.capacity;

  const usedSpace =
    data.used_space !== undefined
      ? BigInt(data.used_space)
      : existing.usedSpace;

  assert(capacity > 0n, 400, "Capacity must be greater than zero.");
  assert(usedSpace >= 0n, 400, "Used space cannot be negative.");
  assert(usedSpace <= capacity, 400, "Used space cannot exceed capacity.");

  const updated = await prisma.storageDevice.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.capacity !== undefined && { capacity }),
      ...(data.used_space !== undefined && { usedSpace }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.serial_number !== undefined && {
        serialNumber: data.serial_number,
      }),
      ...(data.notes !== undefined && { notes: data.notes }),
    },
  });

  res.json({
    message: "Drive updated.",
    device: serializeDevice(updated),
  });
}

devices.patch("/:id", admin, updateDevice);

devices.delete("/:id", admin, async (req, res) => {
  const id = parseId(req.params.id);

  const device = await prisma.storageDevice.findUnique({
    where: { id },
  });

  assert(device, 404, "Drive not found.");

  const linkedLocation = await prisma.projectLocation.findFirst({
    where: { storageDeviceId: id },
    select: { id: true },
  });

  assert(
    !linkedLocation,
    409,
    "Cannot delete this drive because it is assigned to one or more project locations.",
  );

  await prisma.storageDevice.delete({
    where: { id },
  });

  res.status(204).end();
});

// --------------------------------------------------
// USERS
// --------------------------------------------------

export const users = Router();

users.use(admin);

users.get("/", async (req, res) => {
  const rows = await prisma.user.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      passwordResetRequest: {
        select: { requestedAt: true },
      },
    },
  });

  res.json(rows.map(serializeUser));
});

users.post("/", async (req, res) => {
  const data = userSchema.parse(req.body);

  assert(data.password, 400, "A password is required.");

  const passwordHash = await bcrypt.hash(data.password, 12);

  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash,
      role: data.role,
      isActive: data.is_active,
    },
  });

  res.status(201).json({ id: user.id });
});

async function updateUser(req, res) {
  const id = parseId(req.params.id);
  const data = userUpdateSchema.parse(req.body);

  const existing = await prisma.user.findUnique({
    where: { id },
  });

  assert(existing, 404, "User not found.");

  const nextRole = data.role ?? existing.role;
  const nextIsActive = data.is_active ?? existing.isActive;

  assert(
    id !== req.user.id || (nextRole === "admin" && nextIsActive),
    400,
    "You cannot deactivate or demote your own administrator account.",
  );

  const passwordHash =
    data.password !== undefined
      ? await bcrypt.hash(data.password, 12)
      : undefined;

  const updateData = {
    ...(data.name !== undefined && { name: data.name }),
    ...(data.email !== undefined && { email: data.email }),
    ...(data.role !== undefined && { role: data.role }),
    ...(data.is_active !== undefined && {
      isActive: data.is_active,
    }),
    ...(passwordHash !== undefined && { passwordHash }),
  };

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: updateData,
    });

    if (
      passwordHash !== undefined ||
      (data.is_active !== undefined && !data.is_active)
    ) {
      await tx.authSession.deleteMany({
        where: { userId: id },
      });
    }

    if (
      passwordHash !== undefined ||
      (data.is_active !== undefined && !data.is_active) ||
      nextRole === "admin"
    ) {
      await tx.passwordResetRequest.deleteMany({
        where: { userId: id },
      });
    }
  });

  res.json({ message: "User updated." });
}

users.patch("/:id", updateUser);

users.delete("/:id/reset-request", async (req, res) => {
  await prisma.passwordResetRequest.deleteMany({
    where: { userId: parseId(req.params.id) },
  });

  res.status(204).end();
});

// --------------------------------------------------
// TAGS AND EVENT TYPES
// --------------------------------------------------

const labelModels = {
  tags: prisma.tag,
  event_types: prisma.eventType,
};

export function labels(table) {
  const model = labelModels[table];

  if (!model) {
    throw new Error(`Unsupported label model: ${table}`);
  }

  const router = Router();

  router.get("/", async (req, res) => {
    const rows = await model.findMany({
      orderBy: { name: "asc" },
    });

    res.json(rows);
  });

  router.post("/", admin, async (req, res) => {
    const data = labelSchema.parse(req.body);

    const result = await model.create({
      data: { name: data.name },
    });

    res.status(201).json({ id: result.id });
  });

  router.put("/:id", admin, async (req, res) => {
    const id = parseId(req.params.id);
    const data = labelSchema.parse(req.body);

    const result = await model.updateMany({
      where: { id },
      data: { name: data.name },
    });

    assert(result.count > 0, 404, "Label not found.");

    res.json({ message: "Updated." });
  });

  // Delete a label only if no project references it.
  router.delete("/:id", admin, async (req, res) => {
    const id = parseId(req.params.id);

    const existing = await model.findUnique({
      where: { id },
    });

    assert(existing, 404, "Label not found.");

    if (table === "tags") {
      const linkedProjectTag = await prisma.projectTag.findFirst({
        where: { tagId: id },
        select: { projectId: true },
      });

      assert(
        !linkedProjectTag,
        409,
        "Cannot delete this tag because it is assigned to one or more projects.",
      );
    }

    if (table === "event_types") {
      const linkedProject = await prisma.project.findFirst({
        where: { eventTypeId: id },
        select: { id: true },
      });

      assert(
        !linkedProject,
        409,
        "Cannot delete this event type because it is assigned to one or more projects.",
      );
    }

    await model.delete({
      where: { id },
    });

    res.status(204).end();
  });

  return router;
}
