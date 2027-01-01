import express from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { ZodError } from "zod";
import multer from "multer";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { authenticate, csrfProtection } from "./middleware/auth.js";
import auth from "./routes/auth.js";
import projects from "./routes/projects.js";
import mediaImports from "./routes/media-imports.js";
import { devices, users, labels } from "./routes/catalog.js";
import cookieParser from "cookie-parser";

export const app = express();

app.disable("x-powered-by");
app.set("trust proxy", Number(process.env.TRUST_PROXY || 0));

app.use(helmet());

app.use(
  cors({
    origin: env.origins,
    credentials: true,
    allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);

app.use(cookieParser());
app.use(express.json({ limit: "8mb" }));
app.use(csrfProtection);

app.use(
  "/api",
  rateLimit({
    windowMs: 60000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many requests. Please wait a minute.",
    },
  }),
);

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/auth", auth);

// All routes below this point require authentication.
app.use("/api", authenticate);

app.use("/api/projects", projects);
app.use("/api/media-imports", mediaImports);
app.use("/api/storage-devices", devices);
app.use("/api/users", users);
app.use("/api/tags", labels("tags"));
app.use("/api/event-types", labels("event_types"));

app.get("/api/dashboard", async (req, res) => {
  const now = new Date();

  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );

  const [
    totalProjects,
    projectsThisMonth,
    totalDevices,
    totalHdds,
    totalSsds,
    activeUsers,
    capacityTotals,
    recentDevices,
  ] = await Promise.all([
    prisma.project.count(),

    prisma.project.count({
      where: {
        createdAt: { gte: monthStart },
      },
    }),

    prisma.storageDevice.count(),

    prisma.storageDevice.count({
      where: { type: "HDD" },
    }),

    prisma.storageDevice.count({
      where: { type: "SSD" },
    }),

    prisma.user.count({
      where: { isActive: true },
    }),

    prisma.storageDevice.aggregate({
      _sum: {
        capacity: true,
        usedSpace: true,
      },
    }),

    prisma.storageDevice.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 5,
      select: {
        id: true,
        name: true,
        type: true,
        createdAt: true,
      },
    }),
  ]);

  const result = {
    total_projects: totalProjects,
    projects_this_month: projectsThisMonth,
    total_devices: totalDevices,
    total_hdds: totalHdds,
    total_ssds: totalSsds,
    active_users: activeUsers,
    total_capacity: Number(capacityTotals._sum.capacity ?? 0n),
    total_used: Number(capacityTotals._sum.usedSpace ?? 0n),

    recent_devices: recentDevices.map((device) => ({
      id: device.id,
      name: device.name,
      type: device.type,
      created_at: device.createdAt,
    })),
  };

  if (req.user.role !== "admin") {
    delete result.active_users;
  }

  res.json(result);
});

app.use((req, res) =>
  res.status(404).json({
    message: "Endpoint not found.",
  }),
);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    return res.status(400).json({
      message: err.issues
        .map(
          (i) => (i.path.join(".") ? i.path.join(".") + ": " : "") + i.message,
        )
        .join(" "),
    });
  }

  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      message: "Upload rejected. Use one image up to 2 MB.",
    });
  }

  if (err.code === "P2002") {
    return res.status(409).json({
      message: "That value already exists. Names and emails must be unique.",
    });
  }

  if (err.code === "P2003") {
    return res.status(409).json({
      message:
        "This record is linked to other records. Check the selected references or deactivate it instead.",
    });
  }

  if (err.code === "P2025") {
    return res.status(404).json({
      message: "The requested record was not found.",
    });
  }

  if (["ER_ROW_IS_REFERENCED_2", "ER_NO_REFERENCED_ROW_2"].includes(err.code)) {
    return res.status(409).json({
      message:
        "This record is linked to other records. Check the selected references or deactivate it instead.",
    });
  }

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      message: "Invalid JSON.",
    });
  }

  if (err.type === "entity.too.large") {
    return res.status(413).json({
      message: "Request too large.",
    });
  }

  const status = err.status >= 400 && err.status < 500 ? err.status : 500;

  if (status === 500) {
    console.error("Request failed:", err.code || err.message);
  }

  res.status(status).json({
    message:
      status === 500 ? "An unexpected server error occurred." : err.message,
  });
});
