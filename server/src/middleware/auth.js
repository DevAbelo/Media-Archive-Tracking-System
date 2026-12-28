import jwt from "jsonwebtoken";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { HttpError, assert } from "../utils/errors.js";

export const AUTH_COOKIE = "archive_session";
export const CSRF_COOKIE = "archive_csrf";

export const cookieOptions = {
  httpOnly: true,
  secure: env.production,
  sameSite: env.production ? "none" : "lax",
  path: "/",
  maxAge: 30 * 60 * 1000,
};

export const csrfCookieOptions = {
  httpOnly: false,
  secure: env.production,
  sameSite: env.production ? "none" : "lax",
  path: "/",
  maxAge: 30 * 60 * 1000,
};

export function csrfProtection(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get("X-CSRF-Token");

  if (
    !cookieToken ||
    !headerToken ||
    cookieToken.length !== headerToken.length
  ) {
    return next(new HttpError(403, "CSRF validation failed."));
  }

  const valid = timingSafeEqual(
    Buffer.from(cookieToken),
    Buffer.from(headerToken),
  );

  if (!valid) {
    return next(new HttpError(403, "CSRF validation failed."));
  }

  next();
}

export async function authenticate(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];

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
