import "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";

import bcrypt from "bcrypt";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

import { userSchema } from "../src/utils/validation.js";

let muted = false;

const output = new Writable({
  write(chunk, encoding, done) {
    if (!muted) {
      process.stdout.write(chunk, encoding);
    }
    done();
  },
});

const rl = createInterface({
  input: process.stdin,
  output,
  terminal: true,
});

try {
  const name = await rl.question("Admin name: ");
  const email = await rl.question("Admin email: ");

  process.stdout.write("Password (12+ characters, hidden): ");

  muted = true;
  const password = await rl.question("");
  muted = false;

  process.stdout.write("\n");

  const user = userSchema.parse({
    name,
    email,
    password,
    role: "admin",
    is_active: true,
  });

  const passwordHash = await bcrypt.hash(user.password, 12);

  await prisma.user.create({
    data: {
      name: user.name,
      email: user.email,
      passwordHash,
      role: "admin",
      isActive: true,
    },
  });

  console.log("Administrator created. You can sign in.");
} catch (error) {
  console.error(
    error.code === "P2002" ? "That email already exists." : error.message,
  );

  process.exitCode = 1;
} finally {
  muted = false;
  rl.close();
  await prisma.$disconnect();
}
