import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const eventTypes = [
  "Wedding",
  "Engagement",
  "Birthday",
  "Graduation",
  "Concert",
  "Ceremony",
  "Corporate",
  "Documentary",
  "Fashion",
  "Photography",
  "Videography",
  "Software",
  "Templates",
  "Music",
  "Graphics",
  "Other",
];

const tags = [
  "Original",
  "Edited",
  "Photography",
  "Video",
  "Drone",
  "Delivered",
];

async function main() {
  await prisma.eventType.createMany({
    data: eventTypes.map((name) => ({ name })),
    skipDuplicates: true,
  });

  await prisma.tag.createMany({
    data: tags.map((name) => ({ name })),
    skipDuplicates: true,
  });

  console.log("PostgreSQL reference data seeded successfully.");
}

main()
  .catch((error) => {
    console.error("Database seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
