import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

import { databaseConfig } from "@/lib/database-config.mjs";

const createClient = () => {
  const adapter = new PrismaPg({
    ...databaseConfig(process.env.DATABASE_URL),
    max: Math.max(2, Number(process.env.DATABASE_POOL_MAX) || 10),
    connectionTimeoutMillis: 10_000,
  });
  return new PrismaClient({ adapter });
};

const globalForPrisma = globalThis;

const cached = globalForPrisma.prisma;
const isStale = cached && !("website" in cached);

export const prisma = !cached || isStale ? createClient() : cached;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
