'use client';

import React from 'react';

/* Window of page numbers around the current page: 1 … c-1 c c+1 … last. */
export function pageWindow(page: number, pages: number): (number | 'gap')[] {
  if (pages <= 7) return Array.from({ length: Math.max(0, pages) }, (_, i) => i + 1);
  const set = new Set<number>([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => set.add(n));
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => set.add(n));
  const list = Array.from(set).filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  let prev = 0;
  for (const n of list) {
    if (prev && n - prev > 1) out.push('gap');
    out.push(n);
    prev = n;
  }
  return out;
}

export function Pager({
  page,
  total,
  size,
  onPage,
  busy = false,
  unit = 'pieces',
}: {
  page: number;
  total: number;
  size: number;
  onPage: (p: number) => void;
  busy?: boolean;
  unit?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  const go = (p: number) => {
    if (busy || p < 1 || p > pages || p === page) return;
    onPage(p);
  };
  return (
    <nav className="pager" aria-label="Pages">
      <button type="button" disabled={page <= 1 || busy} onClick={() => go(page - 1)} title="Previous page">
        Prev
      </button>
      {pageWindow(page, pages).map((n, i) =>
        n === 'gap' ? (
          <span key={`gap-${i}`} className="pager-gap" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={n}
            type="button"
            className={n === page ? 'is-on' : undefined}
            aria-current={n === page ? 'page' : undefined}
            disabled={busy}
            onClick={() => go(n)}
            title={`Page ${n}`}
          >
            {n}
          </button>
        ),
      )}
      <button type="button" disabled={page >= pages || busy} onClick={() => go(page + 1)} title="Next page">
        Next
      </button>
      <span className="pager-info">
        Page {page} of {pages} · {total.toLocaleString()} {unit}
      </span>
    </nav>
  );
}
