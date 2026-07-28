import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma 7 takes the Migrate connection from here, not schema.prisma.
//
// Migrate needs a DIRECT Postgres connection (session mode, port 5432). The
// runtime app uses the Supabase pooler (6543), which rewrites prepared
// statements and breaks Migrate. Set DIRECT_URL to the direct connection and
// `prisma migrate` works normally; without it, use `node scripts/migrate.mjs`,
// which applies migration files over the pooler.
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL,
  },
});
