"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export interface VenueRow {
  id: string;
  name: string;
  normalizedName: string;
  neighborhood: string | null;
  borough: string;
  lat: number | null;
  lng: number | null;
  address: string | null;
  eventCount: number;
}

export function VenueMergeClient({
  suspectedDuplicates,
  searchResults,
}: {
  suspectedDuplicates: VenueRow[];
  searchResults: VenueRow[];
}) {
  const [keeperId, setKeeperId] = useState<string | null>(null);
  const [mergeIds, setMergeIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const allRows = useMemo(() => {
    const seen = new Map<string, VenueRow>();
    for (const v of [...suspectedDuplicates, ...searchResults]) seen.set(v.id, v);
    return Array.from(seen.values());
  }, [suspectedDuplicates, searchResults]);

  const groups = useMemo(() => {
    const m = new Map<string, VenueRow[]>();
    for (const v of suspectedDuplicates) {
      const arr = m.get(v.normalizedName) ?? [];
      arr.push(v);
      m.set(v.normalizedName, arr);
    }
    return Array.from(m.entries());
  }, [suspectedDuplicates]);

  function toggleMerge(id: string) {
    if (id === keeperId) return;
    const next = new Set(mergeIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setMergeIds(next);
  }

  async function performMerge() {
    if (!keeperId || mergeIds.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/merge-venues", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ keeperId, mergeIds: Array.from(mergeIds) }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = (await res.json()) as { movedEvents: number; deletedVenues: number };
      alert(
        `Merged ${data.deletedVenues} venue(s), moved ${data.movedEvents} event(s).`,
      );
      setKeeperId(null);
      setMergeIds(new Set());
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 space-y-8">
      {keeperId && (
        <div className="sticky top-2 z-10 rounded-lg border border-[var(--color-accent)] bg-[var(--color-surface)] p-3 text-sm">
          <div>
            <strong>Keeper:</strong>{" "}
            {allRows.find((v) => v.id === keeperId)?.name ?? "(unknown)"} ·{" "}
            <strong>Merging in:</strong> {mergeIds.size}
          </div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={busy || mergeIds.size === 0}
              onClick={performMerge}
              className="rounded bg-[var(--color-accent)] px-3 py-1 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Merging…" : "Merge"}
            </button>
            <button
              type="button"
              onClick={() => {
                setKeeperId(null);
                setMergeIds(new Set());
              }}
              className="rounded border border-[var(--color-border)] px-3 py-1"
            >
              Cancel
            </button>
          </div>
          {error && <p className="mt-2 text-red-400">{error}</p>}
        </div>
      )}

      {searchResults.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Search results</h2>
          <VenueTable
            rows={searchResults}
            keeperId={keeperId}
            mergeIds={mergeIds}
            onSelectKeeper={setKeeperId}
            onToggleMerge={toggleMerge}
          />
        </section>
      )}

      <section>
        <h2 className="mb-2 text-lg font-semibold">
          Suspected duplicates ({groups.length} group{groups.length === 1 ? "" : "s"})
        </h2>
        {groups.length === 0 && (
          <p className="text-sm text-[var(--color-text-dim)]">
            No duplicate normalized names — venue dedup is healthy.
          </p>
        )}
        {groups.map(([name, rows]) => (
          <div key={name} className="mb-6">
            <h3 className="mb-1 text-sm uppercase tracking-wider text-[var(--color-text-dim)]">
              {name}
            </h3>
            <VenueTable
              rows={rows}
              keeperId={keeperId}
              mergeIds={mergeIds}
              onSelectKeeper={setKeeperId}
              onToggleMerge={toggleMerge}
            />
          </div>
        ))}
      </section>
    </div>
  );
}

function VenueTable({
  rows,
  keeperId,
  mergeIds,
  onSelectKeeper,
  onToggleMerge,
}: {
  rows: VenueRow[];
  keeperId: string | null;
  mergeIds: Set<string>;
  onSelectKeeper: (id: string | null) => void;
  onToggleMerge: (id: string) => void;
}) {
  return (
    <table className="w-full text-sm">
      <thead className="border-b border-[var(--color-border)] text-left text-[var(--color-text-dim)]">
        <tr>
          <th className="py-2 pr-2 w-16">Keep</th>
          <th className="py-2 pr-2 w-16">Merge</th>
          <th className="py-2 pr-2">Name</th>
          <th className="py-2 pr-2">Address</th>
          <th className="py-2 pr-2">Borough</th>
          <th className="py-2 pr-2 text-right">Events</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((v) => (
          <tr
            key={v.id}
            className={`border-b border-[var(--color-border)]/40 ${
              v.id === keeperId ? "bg-[var(--color-accent)]/10" : ""
            }`}
          >
            <td className="py-2">
              <input
                type="radio"
                name="keeper"
                checked={keeperId === v.id}
                onChange={() => onSelectKeeper(v.id)}
              />
            </td>
            <td className="py-2">
              <input
                type="checkbox"
                checked={mergeIds.has(v.id)}
                disabled={v.id === keeperId}
                onChange={() => onToggleMerge(v.id)}
              />
            </td>
            <td className="py-2 pr-2">{v.name}</td>
            <td className="py-2 pr-2 text-[var(--color-text-dim)]">
              {v.address ?? "—"}
            </td>
            <td className="py-2 pr-2">{v.borough}</td>
            <td className="py-2 text-right tabular-nums">{v.eventCount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
