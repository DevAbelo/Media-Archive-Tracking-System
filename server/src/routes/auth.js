import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { rateLimit } from "express-rate-limit";

import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import {
  authenticate,
  AUTH_COOKIE,
  CSRF_COOKIE,
  cookieOptions,
  csrfCookieOptions,
} from "../middleware/auth.js";
import { loginSchema, forgotPasswordSchema } from "../utils/validation.js";
import { assert } from "../utils/errors.js";

const router = Router();

const SESSION_DURATION_MS = 30 * 60 * 1000;
const SESSION_DURATION_SECONDS = 30 * 60;

const dummyHash = await bcrypt.hash(randomUUID(), 12);

router.get("/csrf", (req, res) => {
  let csrfToken = req.cookies?.[CSRF_COOKIE];

  if (!csrfToken) {
    csrfToken = randomUUID();
    res.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions);
  }

  res.json({ csrfToken });
});

router.post(
  "/login",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many login attempts. Try again in 15 minutes.",
    },
  }),
  async (req, res) => {
    const data = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email: data.email },
    });

    const valid = await bcrypt.compare(
      data.password,
      user?.passwordHash || dummyHash,
    );

    assert(valid && user?.isActive, 401, "Incorrect email or password.");

    const sessionId = randomUUID();
    const now = Date.now();

    await prisma.$transaction(async (tx) => {
      await tx.authSession.deleteMany({
        where: {
          expiresAt: { lte: new Date(now) },
        },
      });

      await tx.authSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          expiresAt: new Date(now + SESSION_DURATION_MS),
        },
      });
    });

    const token = jwt.sign({}, env.jwtSecret, {
      algorithm: "HS256",
      subject: String(user.id),
      jwtid: sessionId,
      expiresIn: SESSION_DURATION_SECONDS,
      issuer: "media-archive",
      audience: "media-archive-web",
    });

    const csrfToken = randomUUID();

    res.cookie(AUTH_COOKIE, token, cookieOptions);
    res.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions);

    res.json({
      csrfToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  },
);

router.post(
  "/forgot-password",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many requests. Try again in 15 minutes.",
    },
  }),
  async (req, res) => {
    const { email } = forgotPasswordSchema.parse(req.body);

    const user = await prisma.user.findFirst({
      where: {
        email,
        isActive: true,
        role: {
          in: ["cinematographer", "editor"],
        },
      },
      select: { id: true },
    });

    if (user) {
      await prisma.passwordResetRequest.upsert({
        where: { userId: user.id },
        create: { userId: user.id },
        update: {},
      });
    }

    res.json({
      message:
        "If that is an active staff account, your administrator will see the request.",
    });
  },
);

router.get("/me", authenticate, (req, res) => {
  res.json(req.user);
});

router.post("/logout", authenticate, async (req, res) => {
  await prisma.authSession.deleteMany({
    where: { id: req.sessionId },
  });

  res.clearCookie(AUTH_COOKIE, cookieOptions);
  res.clearCookie(CSRF_COOKIE, csrfCookieOptions);

  res.status(204).end();
});

export default router;
