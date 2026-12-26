import { prisma } from "../config/prisma.js";
import { assert } from "../utils/errors.js";

const projectInclude = {
  eventType: {
    select: { name: true },
  },
  creator: {
    select: { name: true },
  },
  locations: {
    include: {
      storageDevice: {
        select: {
          name: true,
          type: true,
          status: true,
        },
      },
    },
    orderBy: {
      copyType: "asc",
    },
  },
  tags: {
    include: {
      tag: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: {
      tagId: "asc",
    },
  },
};

function serializeProject(project) {
  return {
    id: project.id,
    client_name: project.clientName,
    event_name: project.eventName,
    event_type_id: project.eventTypeId,
    event_date: project.eventDate
      ? project.eventDate.toISOString().slice(0, 10)
      : null,
    description: project.description,
    notes: project.notes,
    created_by: project.createdBy,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
    event_type: project.eventType.name,
    creator_name: project.creator.name,
    has_thumbnail: Boolean(project.thumbnailPath),
    locations: project.locations.map((location) => ({
      id: location.id,
      project_id: location.projectId,
      storage_device_id: location.storageDeviceId,
      folder_path: location.folderPath,
      copy_type: location.copyType,
      device_name: location.storageDevice.name,
      device_type: location.storageDevice.type,
      device_status: location.storageDevice.status,
    })),
    tags: project.tags.map(({ tag }) => ({
      project_id: project.id,
      id: tag.id,
      name: tag.name,
    })),
  };
}

export async function getProject(id, db = prisma) {
  const project = await db.project.findUnique({
    where: { id },
    include: projectInclude,
  });

  assert(project, 404, "Project not found.");

  return serializeProject(project);
}

export async function hydrate(rows, db = prisma) {
  if (!rows.length) return [];

  const projects = await db.project.findMany({
    where: {
      id: { in: rows.map((row) => row.id) },
    },
    include: projectInclude,
  });

  const byId = new Map(
    projects.map((project) => [project.id, serializeProject(project)]),
  );

  // Preserve the original query's ordering.
  return rows.map((row) => byId.get(row.id)).filter(Boolean);
}

export async function saveRelations(db, projectId, project) {
  // Validate and update the event type only when supplied.
  if (project.event_type_id !== undefined) {
    const eventType = await db.eventType.findUnique({
      where: { id: project.event_type_id },
      select: { id: true },
    });

    assert(eventType, 400, "Choose an existing event type.");
  }

  // Update locations only when the request includes locations.
  if (project.locations !== undefined) {
    if (project.locations.length) {
      const deviceIds = [
        ...new Set(
          project.locations.map((location) => location.storage_device_id),
        ),
      ];

      const devices = await db.storageDevice.findMany({
        where: { id: { in: deviceIds } },
        select: { id: true },
      });

      assert(
        devices.length === deviceIds.length,
        400,
        "Choose an existing drive.",
      );
    }

    await db.projectLocation.deleteMany({
      where: { projectId },
    });

    await db.projectLocation.createMany({
      data: project.locations.map((location) => ({
        projectId,
        storageDeviceId: location.storage_device_id,
        folderPath: location.folder_path,
        copyType: location.copy_type,
      })),
    });
  }

  // Update tags only when the request includes tag_ids.
  if (project.tag_ids !== undefined) {
    if (project.tag_ids.length) {
      const tags = await db.tag.findMany({
        where: { id: { in: project.tag_ids } },
        select: { id: true },
      });

      assert(
        tags.length === project.tag_ids.length,
        400,
        "Choose existing tags.",
      );
    }

    await db.projectTag.deleteMany({
      where: { projectId },
    });

    if (project.tag_ids.length) {
      await db.projectTag.createMany({
        data: project.tag_ids.map((tagId) => ({
          projectId,
          tagId,
        })),
      });
    }
  }
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = new Date(`${value}T00:00:00.000Z`);

  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? date
    : null;
}

function dateSearchRange(value) {
  if (/^\d{4}$/.test(value)) {
    const year = Number(value);

    return {
      gte: new Date(Date.UTC(year, 0, 1)),
      lt: new Date(Date.UTC(year + 1, 0, 1)),
    };
  }

  if (/^\d{4}-\d{2}$/.test(value)) {
    const [year, month] = value.split("-").map(Number);

    if (month >= 1 && month <= 12) {
      return {
        gte: new Date(Date.UTC(year, month - 1, 1)),
        lt: new Date(Date.UTC(year, month, 1)),
      };
    }
  }

  const exact = validDate(value);

  return exact
    ? {
        gte: exact,
        lt: new Date(exact.getTime() + 86400000),
      }
    : null;
}

export function searchWhere(filters) {
  const AND = [];

  if (filters.q) {
    const q = filters.q;

    const OR = [
      {
        clientName: {
          contains: q,
          mode: "insensitive",
        },
      },
      {
        eventName: {
          contains: q,
          mode: "insensitive",
        },
      },
      {
        eventType: {
          is: {
            name: {
              contains: q,
              mode: "insensitive",
            },
          },
        },
      },
      {
        locations: {
          some: {
            OR: [
              {
                folderPath: {
                  contains: q,
                  mode: "insensitive",
                },
              },
              {
                storageDevice: {
                  is: {
                    name: {
                      contains: q,
                      mode: "insensitive",
                    },
                  },
                },
              },
            ],
          },
        },
      },
      {
        tags: {
          some: {
            tag: {
              is: {
                name: {
                  contains: q,
                  mode: "insensitive",
                },
              },
            },
          },
        },
      },
    ];

    // Preserve exact date searching when the query is a valid date.
    const dateRange = dateSearchRange(q);

    if (dateRange) {
      OR.push({ eventDate: dateRange });
    }

    AND.push({ OR });
  }

  if (filters.event_type_id) {
    AND.push({
      eventTypeId: filters.event_type_id,
    });
  }

  if (filters.from || filters.to) {
    const eventDate = {};

    if (filters.from) {
      eventDate.gte = new Date(`${filters.from}T00:00:00.000Z`);
    }

    if (filters.to) {
      const end = new Date(`${filters.to}T00:00:00.000Z`);

      end.setUTCDate(end.getUTCDate() + 1);

      eventDate.lt = end;
    }

    AND.push({ eventDate });
  }

  if (filters.tag_id) {
    AND.push({
      tags: {
        some: {
          tagId: filters.tag_id,
        },
      },
    });
  }

  const locationWhere = {};

  if (filters.storage_device_id) {
    locationWhere.storageDeviceId = filters.storage_device_id;
  }

  const deviceWhere = {};

  if (filters.type) {
    deviceWhere.type = filters.type;
  }

  if (filters.status) {
    deviceWhere.status = filters.status;
  }

  if (Object.keys(deviceWhere).length) {
    locationWhere.storageDevice = {
      is: deviceWhere,
    };
  }

  if (Object.keys(locationWhere).length) {
    AND.push({
      locations: {
        some: locationWhere,
      },
    });
  }

  return AND.length ? { AND } : {};
}
