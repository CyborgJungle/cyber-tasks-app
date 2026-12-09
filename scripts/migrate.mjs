// Runs Drizzle migrations against the Neon database before `next build`.
// Skips (without failing the build) when no database is connected yet.
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;

if (!url) {
  console.warn("[migrate] DATABASE_URL not set — skipping migrations. Connect a Neon database in Vercel → Storage.");
  process.exit(0);
}

const db = drizzle(neon(url));
await migrate(db, { migrationsFolder: "./drizzle" });
console.log("[migrate] Database is up to date.");
