import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();


async function main() {
  console.log("Seeding roles...");
  const roleNames = [
    "admin",
    "state_officer",
    "district_officer",
    "logistician",
    "driver",
    "citizen",
  ];
  for (const role_name of roleNames) {
    await prisma.role.upsert({
      where: { role_name },
      update: {},
      create: { role_name },
    });
  }

  console.log("Seeding administrative_zones (state level, NER)...");
  
  const states = [
    { name: "Assam", lgd_code: "18" },
    { name: "Arunachal Pradesh", lgd_code: "12" },
    { name: "Meghalaya", lgd_code: "17" },
    { name: "Manipur", lgd_code: "14" },
    { name: "Mizoram", lgd_code: "15" },
    { name: "Nagaland", lgd_code: "13" },
    { name: "Tripura", lgd_code: "16" },
    { name: "Sikkim", lgd_code: "11" },
  ];

  for (const state of states) {
    // zone_id has no natural unique key to upsert on (lgd_code isn't
    // marked @unique in schema.prisma), so guard reruns with a manual
    // find-then-create instead of prisma.upsert().
    const existing = await prisma.administrativeZone.findFirst({
      where: { name: state.name, level: "state" },
    });
    if (!existing) {
      await prisma.administrativeZone.create({
        data: {
          name: state.name,
          lgd_code: state.lgd_code,
          level: "state",
          source: "lgd",
          source_ref: state.lgd_code,
        },
      });
    }
  }

  console.log("Seed complete.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
