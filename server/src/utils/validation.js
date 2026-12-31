
import { z } from "zod";

const id = z.coerce.number().int().positive().max(2147483647);
const text = (max) => z.string().trim().min(1).max(max);
const optional = (max) => z.string().trim().max(max).default("");

export const password = z
  .string()
  .min(12)
  .refine(
    (s) => Buffer.byteLength(s, "utf8") <= 72,
    "Password must be at most 72 UTF-8 bytes.",
  );

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00Z");
    return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === s;
  }, "Enter a real date.");

export const relativePath = text(500)
  .transform((s) => s.replaceAll("\\", "/"))
  .refine(
    (s) =>
      !s.startsWith("/") &&
      !/[:\x00-\x1f<>"|?*]/.test(s) &&
      s.split("/").every((p) => p && p !== ".." && p !== "."),
    "Use a relative folder path without a drive letter or dot segments.",
  );

export const locationSchema = z.object({
  storage_device_id: id,
  folder_path: relativePath,
  copy_type: z.enum(["primary", "backup"]),
});

const projectFieldsSchema = z.object({
  client_name: optional(150),
  event_name: text(200),
  event_type_id: id,
  event_date: z
    .union([date, z.literal(""), z.null()])
    .transform((s) => s || null),
  description: optional(2000),
  notes: optional(5000),
  tag_ids: z
    .array(id)
    .max(30)
    .default([])
    .transform((a) => [...new Set(a)]),
  locations: z.array(locationSchema).min(1).max(2),
});

function validateProjectLocations(p, ctx) {
  if (p.locations.filter((l) => l.copy_type === "primary").length !== 1) {
    ctx.addIssue({
      code: "custom",
      message: "Exactly one primary location is required.",
      path: ["locations"],
    });
  }

  if (
    new Set(p.locations.map((l) => l.copy_type)).size !== p.locations.length
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Only one copy of each type is allowed.",
      path: ["locations"],
    });
  }

  if (
    new Set(p.locations.map((l) => l.storage_device_id)).size !==
    p.locations.length
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Backup must use a different drive.",
      path: ["locations"],
    });
  }
}

export const projectSchema = projectFieldsSchema.superRefine(
  validateProjectLocations,
);

// Update schema deliberately has NO defaults.
// Omitted properties must remain undefined so PATCH preserves existing data.
export const projectUpdateSchema = z
  .object({
    client_name: z.string().trim().max(150).optional(),
    event_name: text(200).optional(),
    event_type_id: id.optional(),
    event_date: z
      .union([date, z.literal(""), z.null()])
      .transform((s) => s || null)
      .optional(),
    description: z.string().trim().max(2000).optional(),
    notes: z.string().trim().max(5000).optional(),
    tag_ids: z
      .array(id)
      .max(30)
      .transform((a) => [...new Set(a)])
      .optional(),
    locations: z.array(locationSchema).min(1).max(2).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Provide at least one attribute to update.",
      });
    }

    if (data.locations !== undefined) {
      validateProjectLocations(data, ctx);
    }
  });

const deviceFieldsSchema = z.object({
  name: text(80),
  type: z.enum(["HDD", "SSD"]),
  capacity: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  used_space: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  status: z.enum(["active", "inactive", "maintenance"]),
  serial_number: optional(120),
  notes: optional(2000),
});

export const deviceSchema = deviceFieldsSchema.refine(
  (d) => d.used_space <= d.capacity,
  {
    message: "Used space cannot exceed capacity.",
    path: ["used_space"],
  },
);

export const deviceUpdateSchema = deviceFieldsSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one attribute to update.",
  });

const userFieldsSchema = z.object({
  name: text(100),
  email: z
    .email()
    .max(190)
    .transform((s) => s.toLowerCase()),
  role: z.enum(["admin", "cinematographer", "editor"]),
  is_active: z.boolean(),
  password: password.optional(),
});

export const userSchema = userFieldsSchema.extend({
  is_active: z.boolean().default(true),
});

export const userUpdateSchema = userFieldsSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one attribute to update.",
  });

export const loginSchema = z.object({
  email: z
    .email()
    .max(190)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(1).max(200),
});

export const forgotPasswordSchema = loginSchema.pick({ email: true });

export const labelSchema = z.object({
  name: text(80),
});

export const filterSchema = z
  .object({
    q: z.string().trim().max(150).default(""),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    event_type_id: id.optional(),
    storage_device_id: id.optional(),
    tag_id: id.optional(),
    type: z.enum(["HDD", "SSD"]).optional(),
    status: z.enum(["active", "inactive", "maintenance"]).optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, {
    message: "Start date must not follow end date.",
  });

export const parseId = (value) => id.parse(value);
