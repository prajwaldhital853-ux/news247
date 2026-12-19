'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useEdition } from '@/components/Edition';
import { AdTall } from '@/components/aside';
import { Card } from '@/components/pieces';
import { AdCreative, Piece, RiverResponse, apiUrl } from '@/lib/config';

interface ArchiveRow {
  month: number;
  count: number;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/* The archive endpoint carries no month filter, so the whole published pool is read once
   (page 1 adds its lead piece back, then pages run until hasMore=false, capped at 24) and
   a picked month is cut out of it client-side by the date_iso prefix. */
const POOL_PAGE_CAP = 24;

export default function ArchivePage() {
  const { ui, locNum } = useEdition();
  const [years, setYears] = useState<Record<string, ArchiveRow[]>>({});
  const [pool, setPool] = useState<Piece[] | null>(null);
  const [picked, setPicked] = useState<{ year: string; month: number } | null>(null);
  const [slot3, setSlot3] = useState<AdCreative | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl('/api/archive/'))
      .then((r) => r.json())
      .then((d: { years?: Record<string, ArchiveRow[]> }) => {
        if (cancelled) return;
        const table = d.years || {};
        setYears(table);
        const top = Object.keys(table).sort((a, b) => Number(b) - Number(a))[0];
        const first = top ? table[top][0] : undefined;
        if (top && first) setPicked({ year: top, month: first.month });
      })
      .catch(() => {});
    fetch(apiUrl('/api/ads/'))
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setSlot3(d.slots['3'] || null); })
      .catch(() => {});
    (async () => {
      const all: Piece[] = [];
      for (let page = 1; page <= POOL_PAGE_CAP; page++) {
        try {
          const res = await fetch(apiUrl(`/api/pieces/?filter=all&scope=all&page=${page}`));
          if (!res.ok) break;
          const d = (await res.json()) as RiverResponse;
          if (page === 1 && d.lead) all.push(d.lead);
          all.push(...d.items);
          if (!d.hasMore) break;
        } catch {
          break;
        }
      }
      if (!cancelled) setPool(all);
    })();
    return () => { cancelled = true; };
  }, []);

  const monthName = (m: number) => MONTH_NAMES[m - 1] || '';

  const pick = (year: string, month: number) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setPicked({ year, month });
  };

  const sortedYears = useMemo(
    () => Object.keys(years).sort((a, b) => Number(b) - Number(a)),
    [years],
  );

  const days = useMemo(() => {
    const byDay = new Map<number, Piece[]>();
    if (pool && picked) {
      const prefix = `${picked.year}-${String(picked.month).padStart(2, '0')}`;
      pool.filter((p) => (p.date_iso || '').startsWith(prefix)).forEach((p) => {
        const day = Number((p.date_iso || '').slice(8, 10)) || 0;
        const held = byDay.get(day);
        if (held) held.push(p);
        else byDay.set(day, [p]);
      });
    }
    return Array.from(byDay.entries()).sort((a, b) => b[0] - a[0]);
  }, [pool, picked]);

  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="हामीले चलाएको सबै">Everything we have run</p>
        <h1 data-ne="संग्रह">Archive</h1>
        <p className="sub" data-ne="गृहपृष्ठको ताजा धारामा मितिको शीर्षक छैन, किनभने हरेक कार्डमा मिति राख्नु स्प्रेडसिट जस्तो लाग्छ। मिति यहाँ बस्छ: महिनाको एक पृष्ठ, भित्र दिन, ताकि कुनै पनि लेख देखाउन मिलोस्।">The live river on the home page carries no date headings, because a date heading on every card reads like a spreadsheet. The dates live
          here instead: one page per month, and inside it the days, so any piece can be pointed at.</p>
      </div>

      <div className="layout layout--2">
        <section>
          {sortedYears.map((year, yi) => {
            const rows = years[year] || [];
            return (
              <React.Fragment key={year}>
                <details className="yearband" open={yi === 0}>
                  <summary>{locNum(year)}</summary>
                  <div className="months">
                    {rows.map((row, i) => (
                      <a
                        key={row.month}
                        className="month"
                        href={`#month-${year}-${row.month}`}
                        onClick={pick(year, row.month)}
                      >
                        {ui(monthName(row.month))}{' '}
                        <span>{i === 0 ? `${locNum(row.count)} ${ui('pieces')}` : locNum(row.count)}</span>
                      </a>
                    ))}
                  </div>
                </details>

                {picked && picked.year === year && (
                  <div className="yearband" id={`month-${year}-${picked.month}`}>
                    <h3 style={{ fontSize: '13px', fontFamily: 'var(--sans)', letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted)' }}>
                      {ui(monthName(picked.month))} {locNum(Number(year))}
                    </h3>
                    {pool === null && <div className="skeleton"><i></i><i></i><i></i></div>}
                    {pool !== null && days.map(([day, items]) => (
                      <div className="dayblock" key={day}>
                        <h3>{locNum(day)} {ui(monthName(picked.month))}</h3>
                        <div className="river" style={{ paddingTop: '4px' }}>
                          {items.map((item) => <Card key={item.slug} item={item} />)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </section>

        <aside className="aside">
          <div className="panel">
            <h4>Find instead</h4>
            <p>Looking for a writer or a subject? Search covers articles, authors and keywords.</p>
            <p style={{ marginTop: '10px' }}>
              <a className="btn btn--ghost btn--sm" href="/search">Open search</a>
            </p>
          </div>
          <div className="panel">
            <h4>What the archive keeps</h4>
            <ul className="list">
              <li><a href="/opinions">Opinion pieces</a><span>Labels: editorial, opinion, commentary, guest</span></li>
              <li><a href="/stories">News items</a><span>No view count, no comments, one photograph</span></li>
            </ul>
          </div>
          <AdTall ad={slot3} slotLabel={ui('Slot 3.')} />
        </aside>
      </div>
    </main>
  );
}
