"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { CATEGORIES, VIBE_TAGS } from "@/lib/categories";
import type { DateChip } from "@/lib/time";

const DATE_CHIPS: Array<{ id: DateChip; label: string }> = [
  { id: "tonight", label: "Tonight" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "this_weekend", label: "This weekend" },
  { id: "next_7_days", label: "Next 7 days" },
];

const BOROUGHS = [
  { slug: "manhattan", label: "Manhattan" },
  { slug: "brooklyn", label: "Brooklyn" },
  { slug: "queens", label: "Queens" },
  { slug: "bronx", label: "Bronx" },
  { slug: "staten_island", label: "Staten Island" },
];

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm transition ${
        active
          ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-[var(--color-accent-dim)]"
          : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-dim)] hover:border-[var(--color-text-dim)] hover:text-[var(--color-text)]"
      }`}
    >
      {children}
    </button>
  );
}

export function FilterBar() {
  const router = useRouter();
  const sp = useSearchParams();

  const selectedDate = (sp.get("date") as DateChip | null) ?? "tonight";
  const selectedCategories = useMemo(
    () => new Set((sp.get("categories") ?? "").split(",").filter(Boolean)),
    [sp],
  );
  const selectedBoroughs = useMemo(
    () => new Set((sp.get("boroughs") ?? "").split(",").filter(Boolean)),
    [sp],
  );
  const selectedTags = useMemo(
    () => new Set((sp.get("tags") ?? "").split(",").filter(Boolean)),
    [sp],
  );
  const freeOnly = sp.get("freeOnly") === "true";

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      const params = new URLSearchParams(sp.toString());
      if (value == null || value === "") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
      // Pagination cursor is invalidated by every filter change.
      params.delete("cursor");
      router.replace(`/?${params.toString()}`);
    },
    [router, sp],
  );

  const toggleInSet = useCallback(
    (key: string, current: Set<string>, value: string) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      updateParam(key, Array.from(next).join(","));
    },
    [updateParam],
  );

  return (
    <div className="space-y-3 border-b border-[var(--color-border)] bg-[var(--color-bg)]/95 px-4 py-4 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap gap-2">
        {DATE_CHIPS.map((c) => (
          <Chip
            key={c.id}
            active={selectedDate === c.id}
            onClick={() => updateParam("date", c.id)}
          >
            {c.label}
          </Chip>
        ))}
        <Chip active={freeOnly} onClick={() => updateParam("freeOnly", freeOnly ? null : "true")}>
          Free only
        </Chip>
      </div>

      <div className="mx-auto flex max-w-6xl flex-wrap gap-2 overflow-x-auto">
        {CATEGORIES.map((c) => (
          <Chip
            key={c.slug}
            active={selectedCategories.has(c.slug)}
            onClick={() => toggleInSet("categories", selectedCategories, c.slug)}
          >
            {c.label}
          </Chip>
        ))}
      </div>

      <div className="mx-auto flex max-w-6xl flex-wrap gap-2">
        {BOROUGHS.map((b) => (
          <Chip
            key={b.slug}
            active={selectedBoroughs.has(b.slug)}
            onClick={() => toggleInSet("boroughs", selectedBoroughs, b.slug)}
          >
            {b.label}
          </Chip>
        ))}
      </div>

      {VIBE_TAGS.length > 0 && (
        <details className="mx-auto max-w-6xl">
          <summary className="cursor-pointer text-xs uppercase tracking-wider text-[var(--color-text-dim)]">
            Vibe
          </summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {VIBE_TAGS.map((t) => (
              <Chip
                key={t.slug}
                active={selectedTags.has(t.slug)}
                onClick={() => toggleInSet("tags", selectedTags, t.slug)}
              >
                {t.label}
              </Chip>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
