import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, isDbConfigured } from "@/db";

export const dynamic = "force-dynamic";

/**
 * Keep-alive and health check: runs a tiny query so the database sees activity.
 * Called twice a day by Vercel Cron (vercel.json), on top of the daily automations run.
 * Neon suspends idle compute after a few minutes and wakes it on the next query, so
 * this is not needed to wake it; it makes sure the project never sits untouched.
 */
export async function GET() {
  if (!isDbConfigured()) return NextResponse.json({ ok: false, db: "not configured" }, { status: 503 });
  const started = Date.now();
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json({ ok: true, ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
