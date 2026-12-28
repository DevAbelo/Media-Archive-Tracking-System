import "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";

try {
  await prisma.$connect();

  const result = await prisma.$queryRaw`SELECT 1 AS connected`;

  console.log("PostgreSQL connection successful.");
  console.log(result);
} catch (error) {
  console.error("PostgreSQL connection failed:");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
