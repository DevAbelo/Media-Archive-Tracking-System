import { validateEnv, env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { app } from "./app.js";

validateEnv();

await prisma.$connect();

console.log("PostgreSQL connected successfully.");

const server = app.listen(env.port, env.host, () => {
  console.log(`API listening on http://${env.host}:${env.port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  });
}
