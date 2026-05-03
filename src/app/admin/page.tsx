import Link from "next/link";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const [eventCount, activeEvents, venueCount, recentRuns] = await Promise.all([
    prisma.event.count(),
    prisma.event.count({ where: { status: "active" } }),
    prisma.venue.count(),
    prisma.ingestionRun.findMany({
      orderBy: { startedAt: "desc" },
      take: 12,
    }),
  ]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-bold">Admin</h1>
      <p className="mt-1 text-sm text-[var(--color-text-dim)]">
        Operational dashboard + venue dedup escape hatch.
      </p>

      <section className="mt-6 grid grid-cols-3 gap-4">
        <Stat label="Events (total)" value={eventCount} />
        <Stat label="Events (active)" value={activeEvents} />
        <Stat label="Venues" value={venueCount} />
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Tools</h2>
        <ul className="space-y-2 text-sm">
          <li>
            <Link
              href="/admin/venues"
              className="text-[var(--color-accent-dim)] underline"
            >
              Venue merge UI
            </Link>{" "}
            — find suspected duplicates and merge their events into a single
            canonical venue.
          </li>
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Recent ingestion runs</h2>
        <table className="w-full text-sm">
          <thead className="border-b border-[var(--color-border)] text-left text-[var(--color-text-dim)]">
            <tr>
              <th className="py-2 pr-2">When</th>
              <th className="py-2 pr-2">Source</th>
              <th className="py-2 pr-2">Raw</th>
              <th className="py-2 pr-2">New</th>
              <th className="py-2 pr-2">Updated</th>
              <th className="py-2">Error</th>
            </tr>
          </thead>
          <tbody>
            {recentRuns.map((r) => (
              <tr key={r.id} className="border-b border-[var(--color-border)]/40">
                <td className="py-2 pr-2 text-[var(--color-text-dim)]">
                  {r.startedAt.toISOString().slice(0, 16).replace("T", " ")}
                </td>
                <td className="py-2 pr-2">{r.source ?? "(all)"}</td>
                <td className="py-2 pr-2 tabular-nums">{r.rawCount}</td>
                <td className="py-2 pr-2 tabular-nums">{r.newEvents}</td>
                <td className="py-2 pr-2 tabular-nums">{r.updatedEvents}</td>
                <td className="py-2 text-red-400">
                  {r.errorMessage ? r.errorMessage.slice(0, 60) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <div className="text-xs uppercase tracking-wider text-[var(--color-text-dim)]">
        {label}
      </div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
}
