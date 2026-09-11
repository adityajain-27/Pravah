import { PrismaClient, Prisma } from "@prisma/client";
import { isProd } from "./env.js";
import { logger } from "./logger.js";

// Prisma Decimal serializes to a string by default (e.g. reliability_alpha
// "2.00"). Values in this schema are all small (0-1 confidence, tonnes,
// degrees) so converting to a number here loses no precision that matters.
Prisma.Decimal.prototype.toJSON = function () {
  return this.toNumber();
};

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
