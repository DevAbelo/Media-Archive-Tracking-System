import express from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { ZodError } from "zod";
import multer from "multer";
import { env } from "./config/env.js";
import { pool } from "./config/db.js";
import { authenticate } from "./middleware/auth.js";
import auth from "./routes/auth.js";
import projects from "./routes/projects.js";
import { devices, users, labels } from "./routes/catalog.js";
export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", Number(process.env.TRUST_PROXY || 0));
app.use(helmet());
app.use(
  cors({
    origin: env.origins,
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PUT", "DELETE"],
  }),
);
app.use(express.json({ limit: "64kb" }));
app.use(
  "/api",
  rateLimit({
    windowMs: 60000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many requests. Please wait a minute." },
  }),
);
app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.use("/api/auth", auth);
app.use("/api", authenticate);
app.use("/api/projects", projects);
app.use("/api/storage-devices", devices);
app.use("/api/users", users);
app.use("/api/tags", labels("tags"));
app.use("/api/event-types", labels("event_types"));
app.get("/api/dashboard", async (req, res) => {
  const [stats] =
    await pool.query(`SELECT (SELECT COUNT(*) FROM projects) total_projects,
 (SELECT COUNT(*) FROM projects WHERE created_at>=DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-01')) projects_this_month,
 (SELECT COUNT(*) FROM storage_devices) total_devices,
 (SELECT COUNT(*) FROM storage_devices WHERE type='HDD') total_hdds,
 (SELECT COUNT(*) FROM storage_devices WHERE type='SSD') total_ssds,
 (SELECT COUNT(*) FROM users WHERE is_active=1) active_users,
 (SELECT COALESCE(SUM(capacity),0) FROM storage_devices) total_capacity,
 (SELECT COALESCE(SUM(used_space),0) FROM storage_devices) total_used`);
  const [recentDevices] = await pool.query(
    "SELECT id,name,type,created_at FROM storage_devices ORDER BY created_at DESC,id DESC LIMIT 5",
  );
  if (req.user.role !== "admin") delete stats[0].active_users;
  res.json({ ...stats[0], recent_devices: recentDevices });
});
app.use((req, res) => res.status(404).json({ message: "Endpoint not found." }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError)
    return res
      .status(400)
      .json({
        message: err.issues
          .map(
            (i) =>
              (i.path.join(".") ? i.path.join(".") + ": " : "") + i.message,
          )
          .join(" "),
      });
  if (err instanceof multer.MulterError)
    return res
      .status(400)
      .json({ message: "Upload rejected. Use one image up to 2 MB." });
  if (err.code === "ER_DUP_ENTRY")
    return res
      .status(409)
      .json({
        message: "That value already exists. Names and emails must be unique.",
      });
  if (["ER_ROW_IS_REFERENCED_2", "ER_NO_REFERENCED_ROW_2"].includes(err.code))
    return res
      .status(409)
      .json({
        message:
          "This record is linked to other records. Check the selected references or deactivate it instead.",
      });
  if (err.type === "entity.parse.failed")
    return res.status(400).json({ message: "Invalid JSON." });
  if (err.type === "entity.too.large")
    return res.status(413).json({ message: "Request too large." });
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error("Request failed:", err.code || err.message);
  res
    .status(status)
    .json({
      message:
        status === 500 ? "An unexpected server error occurred." : err.message,
    });
});
