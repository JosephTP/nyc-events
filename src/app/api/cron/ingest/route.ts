import { NextRequest, NextResponse } from "next/server";
import { runPipeline } from "@/lib/ingest/pipeline";

// Vercel Cron entry point. Configured in `vercel.json` to run every 6 hours.
// Authenticated by the `Authorization: Bearer ${CRON_SECRET}` header that
// Vercel injects automatically when the request comes from cron.
//
// Long-running invocation: needs `maxDuration` bumped above 10s. We use
// 800s (~13 min) which is well under Vercel's 900s Pro hard cap.

export const dynamic = "force-dynamic";
export const maxDuration = 800;

export async function GET(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (expected) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${expected}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }
  const t0 = Date.now();
  try {
    const summaries = await runPipeline();
    return NextResponse.json({
      ok: true,
      elapsedMs: Date.now() - t0,
      summaries: summaries.map((s) => ({
        source: s.source,
        raw: s.raw,
        new: s.newEvents,
        updated: s.updatedEvents,
        errors: s.errors.length,
      })),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { ok: false, error: msg, elapsedMs: Date.now() - t0 },
      { status: 500 },
    );
  }
}
