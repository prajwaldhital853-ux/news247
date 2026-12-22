'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useEdition } from '@/components/Edition';
import { AdTall } from '@/components/aside';
import { Card } from '@/components/pieces';
import { Pager } from '@/components/Pager';
import { AdCreative, Piece, RiverResponse, adsSlots, apiUrl } from '@/lib/config';

interface ArchiveRow {
  month: number;
  count: number;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_SIZE = 12;

/* The archive asks the database for the picked month one page at a time instead of
   pulling the whole published pool into the browser and slicing it by date string. */
export default function ArchivePage() {
  const { ui, locNum } = useEdition();
  const [years, setYears] = useState<Record<string, ArchiveRow[]>>({});
  const [items, setItems] = useState<Piece[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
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
      .catch(() => { if (!cancelled) setItems([]); });
    void adsSlots().then((slots) => { if (!cancelled) setSlot3(slots['3'] || null); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!picked) return;
    let cancelled = false;
    setItems(null);
    const m = `${picked.year}-${String(picked.month).padStart(2, '0')}`;
    fetch(apiUrl(`/api/pieces/?filter=all&scope=all&month=${m}&page=${page}&size=${MONTH_SIZE}`))
      .then((r) => (r.ok ? r.json() : { items: [], total: 0 }))
      .then((d: RiverResponse) => {
        if (cancelled) return;
        setItems(d.items || []);
        setTotal(typeof d.total === 'number' ? d.total : 0);
      })
      .catch(() => {
        if (!cancelled) { setItems([]); setTotal(0); }
      });
    return () => { cancelled = true; };
  }, [picked, page]);

  const monthName = (m: number) => MONTH_NAMES[m - 1] || '';

  const pick = (year: string, month: number) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setPage(1);
    setPicked({ year, month });
  };

  const goPage = (next: number) => {
    setPage(next);
    if (picked) {
      const el = document.getElementById(`month-${picked.year}-${picked.month}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const sortedYears = useMemo(
    () => Object.keys(years).sort((a, b) => Number(b) - Number(a)),
    [years],
  );

  const days = useMemo(() => {
    const byDay = new Map<number, Piece[]>();
    if (items) {
      items.forEach((p) => {
        const day = Number((p.date_iso || '').slice(8, 10)) || 0;
        const held = byDay.get(day);
        if (held) held.push(p);
        else byDay.set(day, [p]);
      });
    }
    return Array.from(byDay.entries()).sort((a, b) => b[0] - a[0]);
  }, [items]);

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
                  <div className="yearband" id={`month-${year}-${picked.month}`} style={{ scrollMarginTop: '70px' }}>
                    <h3 style={{ fontSize: '13px', fontFamily: 'var(--sans)', letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted)' }}>
                      {ui(monthName(picked.month))} {locNum(Number(year))}
                    </h3>
                    {items === null && <div className="skeleton"><i></i><i></i><i></i></div>}
                    {items !== null && days.length === 0 && (
                      <p className="empty">{ui('Nothing under that month yet.')}</p>
                    )}
                    {items !== null && days.map(([day, dayItems]) => (
                      <div className="dayblock" key={day}>
                        <h3>{locNum(day)} {ui(monthName(picked.month))}</h3>
                        <div className="river" style={{ paddingTop: '4px' }}>
                          {dayItems.map((item) => <Card key={item.slug} item={item} />)}
                        </div>
                      </div>
                    ))}
                    <Pager page={page} total={total} size={MONTH_SIZE} onPage={goPage} />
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
