import test from "node:test";
import assert from "node:assert/strict";
import {
  projectSchema,
  relativePath,
  deviceSchema,
  filterSchema,
  password,
} from "../src/utils/validation.js";
import { canEdit } from "../src/middleware/auth.js";
const project = {
  client_name: "A & H",
  event_name: "Wedding",
  event_type_id: 1,
  event_date: "2026-09-20",
  locations: [
    {
      storage_device_id: 1,
      folder_path: "Wedding/2026/A_H",
      copy_type: "primary",
    },
  ],
};
test("primary plus backup on different drives is valid", () =>
  assert.equal(
    projectSchema.parse({
      ...project,
      locations: [
        ...project.locations,
        {
          storage_device_id: 2,
          folder_path: "Backup/A_H",
          copy_type: "backup",
        },
      ],
    }).locations.length,
    2,
  ));
test("backup cannot be on the primary drive", () =>
  assert.equal(
    projectSchema.safeParse({
      ...project,
      locations: [
        ...project.locations,
        {
          storage_device_id: 1,
          folder_path: "Backup/A_H",
          copy_type: "backup",
        },
      ],
    }).success,
    false,
  ));
test("primary copy is required", () =>
  assert.equal(
    projectSchema.safeParse({
      ...project,
      locations: [{ ...project.locations[0], copy_type: "backup" }],
    }).success,
    false,
  ));
test("paths reject absolute paths and traversal", () => {
  for (const p of ["C:\\Wedding", "/etc/passwd", "a/../b", "a//b"])
    assert.equal(relativePath.safeParse(p).success, false);
  assert.equal(relativePath.parse("Wedding\\A_H"), "Wedding/A_H");
});
test("invalid dates rejected", () =>
  assert.equal(
    projectSchema.safeParse({ ...project, event_date: "2026-02-30" }).success,
    false,
  ));
test("used space cannot exceed capacity", () =>
  assert.equal(
    deviceSchema.safeParse({
      name: "HDD-1",
      type: "HDD",
      capacity: 10,
      used_space: 11,
      status: "active",
    }).success,
    false,
  ));
test("pagination and date range validated", () => {
  assert.equal(filterSchema.safeParse({ limit: 999 }).success, false);
  assert.equal(
    filterSchema.safeParse({ from: "2026-10-01", to: "2026-01-01" }).success,
    false,
  );
});
test("edit ownership enforced", () => {
  assert.equal(canEdit({ id: 1, role: "editor" }, { created_by: 2 }), false);
  assert.equal(canEdit({ id: 1, role: "editor" }, { created_by: 1 }), true);
  assert.equal(canEdit({ id: 1, role: "admin" }, { created_by: 2 }), true);
});
test("bcrypt byte limit enforced", () =>
  assert.equal(password.safeParse("🌍".repeat(20)).success, false));
