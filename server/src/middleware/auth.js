import jwt from "jsonwebtoken";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { HttpError, assert } from "../utils/errors.js";

export async function authenticate(req, res, next) {
  const token = req.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];

  assert(token, 401, "Please sign in.");

  let payload;

  try {
    payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ["HS256"],
      issuer: "media-archive",
      audience: "media-archive-web",
    });
  } catch {
    throw new HttpError(401, "Your session expired. Please sign in again.");
  }

  const session = await prisma.authSession.findFirst({
    where: {
      id: payload.jti,
      userId: Number(payload.sub),
      expiresAt: { gt: new Date() },
      user: { isActive: true },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
        },
      },
    },
  });

  assert(session, 401, "Your session is no longer active.");

  req.user = {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: session.user.role,
    is_active: session.user.isActive,
  };

  req.sessionId = session.id;

  next();
}

export function admin(req, res, next) {
  assert(req.user.role === "admin", 403, "Administrator access required.");

  next();
}

export function canEdit(user, project) {
  return (
    user.role === "admin" || Number(user.id) === Number(project.created_by)
  );
}
