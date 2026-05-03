// CLI entry point for the ingestion pipeline. Modeled on the welding-jobs
// `scheduled-job-pipeline.js` shape so it can be invoked from cron or a
// developer's terminal.
//
// Usage:
//   npm run ingest                     # run all enabled sources
//   npm run ingest:source ticketmaster # run a single source
//   npm run ingest -- --source seatgeek --max 50

import "dotenv/config";
import type { Source } from "@prisma/client";
import prisma from "../src/lib/prisma";
import { runPipeline } from "../src/lib/ingest/pipeline";

function parseArgs(argv: string[]): { sources: Source[]; max?: number } {
  const sources: Source[] = [];
  let max: number | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--source" || a === "-s") {
      const v = argv[++i];
      if (v) sources.push(v as Source);
    } else if (a.startsWith("--source=")) {
      sources.push(a.slice("--source=".length) as Source);
    } else if (a === "--max" || a === "-m") {
      max = Number(argv[++i]);
    } else if (a.startsWith("--max=")) {
      max = Number(a.slice("--max=".length));
    } else if (!a.startsWith("--")) {
      // Bare positional — treat as source id (so `npm run ingest:source ticketmaster` works).
      sources.push(a as Source);
    }
  }
  return { sources, max };
}

async function main() {
  const { sources, max } = parseArgs(process.argv.slice(2));
  const t0 = Date.now();
  try {
    const summaries = await runPipeline({
      only: sources.length ? sources : undefined,
      maxEventsPerSource: max,
    });
    console.log("\n=== Pipeline summary ===");
    let totalNew = 0;
    let totalUpdated = 0;
    for (const s of summaries) {
      console.log(
        `  ${s.source.padEnd(28)} raw=${String(s.raw).padStart(5)} new=${String(s.newEvents).padStart(4)} upd=${String(s.updatedEvents).padStart(4)} err=${s.errors.length}`,
      );
      totalNew += s.newEvents;
      totalUpdated += s.updatedEvents;
    }
    const total = await prisma.event.count();
    const active = await prisma.event.count({ where: { status: "active" } });
    console.log(`\n  totals: ${totalNew} new, ${totalUpdated} updated`);
    console.log(`  database: ${total} events (${active} active)`);
    console.log(`  elapsed: ${Math.round((Date.now() - t0) / 1000)}s`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
