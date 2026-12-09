import { NextResponse } from "next/server";
import { runScheduled } from "@/lib/automation/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily Vercel Cron: runs date-arrives and recurring automations for every board.
 * Boards also check on open, so this only matters for boards nobody opened that day.
 * If CRON_SECRET is set, Vercel sends it as a Bearer token and anything else is refused.
 * (Runs are de-duplicated, so an extra call never repeats work.)
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const fired = await runScheduled();
  return NextResponse.json({ ok: true, fired });
}
