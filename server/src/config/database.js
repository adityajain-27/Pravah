import { PrismaClient } from "@prisma/client";
import { env, isProd } from "./env.js";
import { logger } from "./logger.js";

export const prisma = new PrismaClient({
  log: isProd
    ? [{ level: "error", emit: "event" }]
    : [
        { level: "query", emit: "event" },
        { level: "error", emit: "event" },
        { level: "warn", emit: "event" },
      ],
});

if (!isProd) {
  prisma.$on("query", (e) => {
    logger.debug(`${e.query} -- ${e.params} (${e.duration}ms)`);
  });
}

prisma.$on("error", (e) => {
  logger.error(e.message);
});

export async function connectDatabase() {
  await prisma.$connect();
  logger.info("Database connected");
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
  logger.info("Database disconnected");
}

export default prisma;
