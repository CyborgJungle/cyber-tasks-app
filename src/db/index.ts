import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export type DB = NeonHttpDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __db?: Promise<DB> };

async function createDb(): Promise<DB> {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (url) {
    return drizzleNeon(neon(url), { schema });
  }
  if (process.env.NODE_ENV === "development") {
    // Local development without a Neon database: embedded Postgres (PGlite) stored in ./.pglite
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const client = new PGlite("./.pglite");
    const local = drizzle(client, { schema });
    await migrate(local, { migrationsFolder: "./drizzle" });
    return local as unknown as DB;
  }
  throw new Error("DATABASE_URL is not set. Connect a Neon Postgres database to this Vercel project.");
}

export function getDb(): Promise<DB> {
  if (!globalForDb.__db) {
    globalForDb.__db = createDb().catch((e) => {
      globalForDb.__db = undefined;
      throw e;
    });
  }
  return globalForDb.__db;
}

export function isDbConfigured() {
  return Boolean(process.env.DATABASE_URL ?? process.env.POSTGRES_URL) || process.env.NODE_ENV === "development";
}

export { schema };
