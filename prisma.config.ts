import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    // CLI commands (migrate/studio) use the direct/session connection when
    // available; runtime PrismaClient uses DATABASE_URL via lib/db.ts.
    // `prisma generate` runs in postinstall and never connects, so a missing
    // URL must not fail the build.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "postgresql://unset:unset@localhost:5432/unset",
  },
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
});
