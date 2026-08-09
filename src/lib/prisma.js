import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const createClient = () => {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
};

const globalForPrisma = globalThis;

const cached = globalForPrisma.prisma;
const isStale = cached && !("website" in cached);

export const prisma = !cached || isStale ? createClient() : cached;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
