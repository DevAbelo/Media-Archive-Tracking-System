import { Router } from "express";
import bcrypt from "bcrypt";

import { prisma } from "../config/prisma.js";
import { admin } from "../middleware/auth.js";
import {
  deviceSchema,
  userSchema,
  labelSchema,
  parseId,
} from "../utils/validation.js";
import { assert } from "../utils/errors.js";

// Convert PostgreSQL BigInt values into safe JSON numbers.
// Input validation already limits these values to Number.MAX_SAFE_INTEGER.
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

devices.put("/:id", admin, async (req, res) => {
  const id = parseId(req.params.id);
  const data = deviceSchema.parse(req.body);

  const result = await prisma.storageDevice.updateMany({
    where: { id },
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

  assert(result.count > 0, 404, "Drive not found.");

  res.json({ message: "Drive updated." });
});

devices.delete("/:id", admin, async (req, res) => {
  const result = await prisma.storageDevice.deleteMany({
    where: { id: parseId(req.params.id) },
  });

  assert(result.count > 0, 404, "Drive not found.");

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

users.put("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  const data = userSchema.parse(req.body);

  assert(
    id !== req.user.id || (data.role === "admin" && data.is_active),
    400,
    "You cannot deactivate or demote your own administrator account.",
  );

  const passwordHash = data.password
    ? await bcrypt.hash(data.password, 12)
    : undefined;

  const existing = await prisma.user.findUnique({
    where: { id },
    select: { id: true },
  });

  assert(existing, 404, "User not found.");

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: {
        name: data.name,
        email: data.email,
        role: data.role,
        isActive: data.is_active,
        ...(passwordHash ? { passwordHash } : {}),
      },
    });

    if (passwordHash || !data.is_active) {
      await tx.authSession.deleteMany({
        where: { userId: id },
      });
    }

    if (passwordHash || !data.is_active || data.role === "admin") {
      await tx.passwordResetRequest.deleteMany({
        where: { userId: id },
      });
    }
  });

  res.json({ message: "User updated." });
});

users.delete("/:id/reset-request", async (req, res) => {
  await prisma.passwordResetRequest.deleteMany({
    where: { userId: parseId(req.params.id) },
  });

  res.status(204).end();
});

// --------------------------------------------------
// TAGS AND EVENT TYPES
// --------------------------------------------------

// Only internal registrations can select these delegates.
// Never use a request parameter to choose a Prisma model.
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

  router.delete("/:id", admin, async (req, res) => {
    const result = await model.deleteMany({
      where: { id: parseId(req.params.id) },
    });

    assert(result.count > 0, 404, "Label not found.");

    res.status(204).end();
  });

  return router;
}
