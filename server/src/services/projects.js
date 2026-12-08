import { pool } from "../config/db.js";
import { assert } from "../utils/errors.js";
export async function getProject(id, db = pool) {
  const [rows] = await db.execute(
    `SELECT p.*,e.name event_type,u.name creator_name FROM projects p
 JOIN event_types e ON e.id=p.event_type_id JOIN users u ON u.id=p.created_by WHERE p.id=?`,
    [id],
  );
  assert(rows[0], 404, "Project not found.");
  return (await hydrate(rows, db))[0];
}
export async function hydrate(rows, db = pool) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id),
    marks = ids.map(() => "?").join(",");
  const [locations] = await db.execute(
    `SELECT l.*,d.name device_name,d.type device_type,d.status device_status FROM project_locations l JOIN storage_devices d ON d.id=l.storage_device_id WHERE l.project_id IN (${marks}) ORDER BY l.copy_type`,
    ids,
  );
  const [tags] = await db.execute(
    `SELECT pt.project_id,t.id,t.name FROM project_tags pt JOIN tags t ON t.id=pt.tag_id WHERE pt.project_id IN (${marks})`,
    ids,
  );
  return rows.map((p) => ({
    ...p,
    has_thumbnail: !!p.thumbnail_path,
    thumbnail_path: undefined,
    locations: locations.filter((l) => l.project_id === p.id),
    tags: tags.filter((t) => t.project_id === p.id),
  }));
}
export async function saveRelations(db, id, p) {
  const [types] = await db.execute("SELECT id FROM event_types WHERE id=?", [
    p.event_type_id,
  ]);
  assert(types.length, 400, "Choose an existing event type.");
  for (const l of p.locations) {
    const [d] = await db.execute("SELECT id FROM storage_devices WHERE id=?", [
      l.storage_device_id,
    ]);
    assert(d.length, 400, "Choose an existing drive.");
  }
  if (p.tag_ids.length) {
    const [tags] = await db.query("SELECT id FROM tags WHERE id IN (?)", [
      p.tag_ids,
    ]);
    assert(tags.length === p.tag_ids.length, 400, "Choose existing tags.");
  }
  await db.execute("DELETE FROM project_locations WHERE project_id=?", [id]);
  for (const l of p.locations)
    await db.execute(
      "INSERT INTO project_locations(project_id,storage_device_id,folder_path,copy_type) VALUES (?,?,?,?)",
      [id, l.storage_device_id, l.folder_path, l.copy_type],
    );
  await db.execute("DELETE FROM project_tags WHERE project_id=?", [id]);
  for (const tag of p.tag_ids)
    await db.execute(
      "INSERT INTO project_tags(project_id,tag_id) VALUES (?,?)",
      [id, tag],
    );
}
export function searchWhere(f) {
  const conditions = [],
    values = [];
  if (f.q) {
    const q = "%" + f.q.replace(/[!%_]/g, "!$&") + "%";
    conditions.push(
      `(p.client_name LIKE ? ESCAPE '!' OR p.event_name LIKE ? ESCAPE '!' OR e.name LIKE ? ESCAPE '!' OR CAST(p.event_date AS CHAR) LIKE ? ESCAPE '!' OR EXISTS (SELECT 1 FROM project_locations l JOIN storage_devices d ON d.id=l.storage_device_id WHERE l.project_id=p.id AND (d.name LIKE ? ESCAPE '!' OR l.folder_path LIKE ? ESCAPE '!')) OR EXISTS (SELECT 1 FROM project_tags pt JOIN tags t ON t.id=pt.tag_id WHERE pt.project_id=p.id AND t.name LIKE ? ESCAPE '!'))`,
    );
    values.push(...Array(7).fill(q));
  }
  if (f.event_type_id) {
    conditions.push("p.event_type_id=?");
    values.push(f.event_type_id);
  }
  if (f.from) {
    conditions.push("p.event_date>=?");
    values.push(f.from);
  }
  if (f.to) {
    conditions.push("p.event_date<=?");
    values.push(f.to);
  }
  if (f.tag_id) {
    conditions.push(
      "EXISTS (SELECT 1 FROM project_tags pt WHERE pt.project_id=p.id AND pt.tag_id=?)",
    );
    values.push(f.tag_id);
  }
  const loc = [];
  if (f.storage_device_id) {
    loc.push("d.id=?");
    values.push(f.storage_device_id);
  }
  if (f.type) {
    loc.push("d.type=?");
    values.push(f.type);
  }
  if (f.status) {
    loc.push("d.status=?");
    values.push(f.status);
  }
  if (loc.length)
    conditions.push(
      `EXISTS (SELECT 1 FROM project_locations l JOIN storage_devices d ON d.id=l.storage_device_id WHERE l.project_id=p.id AND ${loc.join(" AND ")})`,
    );
  return {
    sql: conditions.length ? " WHERE " + conditions.join(" AND ") : "",
    values,
  };
}
