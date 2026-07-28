import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Prisma 7 connects through a driver adapter rather than a url in the schema.
// Table names carry the "quicksystems" schema from the @@schema attributes.
const createClient = () => {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
};

const globalForPrisma = globalThis;

// The client is cached across hot reloads so dev does not open a new pool on
// every edit. Regenerating after a schema change produces a client with new
// models, though, and the cached instance would not have them - so the cache is
// dropped whenever it looks older than the generated client.
const cached = globalForPrisma.prisma;
const isStale = cached && !("website" in cached);

export const prisma = !cached || isStale ? createClient() : cached;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
