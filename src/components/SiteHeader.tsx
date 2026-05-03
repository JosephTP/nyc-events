import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-bg)]/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="text-lg font-bold tracking-tight">NYC</span>
          <span className="text-sm uppercase tracking-[0.2em] text-[var(--color-text-dim)]">
            events
          </span>
        </Link>
        <nav className="flex items-center gap-4 text-sm text-[var(--color-text-dim)]">
          <Link href="/" className="hover:text-[var(--color-text)]">
            Browse
          </Link>
          <Link href="/map" className="hover:text-[var(--color-text)]">
            Map
          </Link>
        </nav>
      </div>
    </header>
  );
}
