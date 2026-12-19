'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { Piece, apiUrl, imgSrc, pieceHref } from '@/lib/config';

/* The home page's own bands. They read the river the desk already publishes, so a piece
   appears in them the moment it is filed — no second source to keep in step. */

function dedupe(list: Piece[]): Piece[] {
  const seen = new Set<string>();
  const out: Piece[] = [];
  for (const p of list) {
    if (p && !seen.has(p.slug)) { seen.add(p.slug); out.push(p); }
  }
  return out;
}

function useRiverPages(query: string, pages: number): Piece[] {
  const [items, setItems] = useState<Piece[]>([]);
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      Array.from({ length: pages }, (_, i) =>
        fetch(apiUrl(`/api/pieces/?${query}&page=${i + 1}`)).then((r) => r.json()).catch(() => ({})))
    ).then((ds) => {
      if (cancelled) return;
      setItems(dedupe(ds.flatMap((d) => [d.lead, ...(d.items || [])].filter(Boolean) as Piece[])));
    });
    return () => { cancelled = true; };
  }, [query, pages]);
  return items;
}

/* The wire is gone from the front page; the breaking copy leads the river instead. */

export function MostReadBand() {
  const { ui, txt, fmtViews } = useEdition();
  const items = useRiverPages('filter=all&pool=all', 3);
  if (items.length < 3) return null;
  const top = [...items].sort((a, b) => b.views - a.views).slice(0, 5);
  return (
    <section className="band">
      <h3 className="band-k" data-ne="आज सबैभन्दा पढिएको">{ui('Most read today')}</h3>
      <ol className="rank">
        {top.map((p, i) => (
          <li key={p.slug} className={p.img ? '' : 'no-shot'}>
            <b>{i + 1}</b>
            <div>
              <a href={pieceHref(p)}>{txt(p).title}</a>
              <p className="rank-m">{p.author} <span className="dot">.</span> {fmtViews(p.views)} {ui('reads')}</p>
            </div>
            {p.img && (
              <span className="band-shot" aria-hidden="true">
                <img src={imgSrc(p.img) || ''} alt="" loading="lazy" />
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function InBriefBand() {
  const { ui, txt } = useEdition();
  const items = useRiverPages('filter=all&pool=news', 1).slice(0, 5);
  if (!items.length) return null;
  return (
    <section className="band">
      <h3 className="band-k" data-ne="संक्षेपमा">{ui('In brief')}</h3>
      <ul className="brief">
        {items.map((p) => (
          <li key={p.slug} className={p.img ? '' : 'no-shot'}>
            <a href={pieceHref(p)}>{txt(p).title}</a>
            <span className="brief-w">{p.when}</span>
            {p.img && (
              <span className="band-shot" aria-hidden="true">
                <img src={imgSrc(p.img) || ''} alt="" loading="lazy" />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
