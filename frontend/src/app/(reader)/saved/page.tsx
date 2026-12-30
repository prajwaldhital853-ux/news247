'use client';

import { useEffect, useMemo, useState } from 'react';
import { useEdition } from '@/components/Edition';
import { Card } from '@/components/pieces';
import { PushAlertsCard } from '@/components/aside';
import { Pager } from '@/components/Pager';
import { Piece, RiverResponse, apiUrl } from '@/lib/config';
import { savedIds } from '@/lib/store';

/* The saved list stores titles, not slugs (the prototype mechanism), so a bounded pool is
   read once and matched by title on this device; the pager slices the matched rows. */
const POOL_PAGE_CAP = 10;
const POOL_SIZE = 48;
const PAGE_SIZE = 12;

export default function SavedPage() {
  const { ui } = useEdition();
  const [ids, setIds] = useState<string[]>([]);
  const [pool, setPool] = useState<Piece[] | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const seen = new Set<string>();
      const all: Piece[] = [];
      for (let p = 1; p <= POOL_PAGE_CAP; p++) {
        try {
          const res = await fetch(apiUrl(`/api/pieces/?filter=all&size=${POOL_SIZE}&page=${p}`));
          if (!res.ok) break;
          const d = (await res.json()) as RiverResponse;
          for (const item of d.items || []) {
            if (!seen.has(item.slug)) { seen.add(item.slug); all.push(item); }
          }
          if (!d.hasMore) break;
        } catch {
          break;
        }
      }
      if (!cancelled) {
        setIds(savedIds());
        setPool(all);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const rows = useMemo(() => {
    if (!pool) return null;
    return pool.filter((it) => ids.indexOf(it.title) !== -1);
  }, [pool, ids]);
  const shownRows = rows ? rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : null;

  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="खाता छैन, इमेल छैन, पासवर्ड छैन">No account, no email, no password</p>
        <h1 data-ne="सुरक्षित लेखहरू">Saved Articles</h1>
      </div>

      <div className="layout layout--2">
        <section>
          <div className="river" id="savedList" style={{ scrollMarginTop: '70px' }}>
            {shownRows === null && <div className="skeleton"><i></i><i></i><i></i></div>}
            {shownRows !== null && (shownRows.length
              ? shownRows.map((item) => <Card key={item.slug} item={item} />)
              : <p className="empty">
                  {ui('Nothing saved yet. Open any article and press')}{' '}
                  <em>{ui('Save for later')}</em>.{' '}
                  {ui('The list lives on this device only, so no account and no email is asked for.')}
                </p>
            )}
          </div>
          <Pager
            page={page}
            total={rows ? rows.length : 0}
            size={PAGE_SIZE}
            onPage={(p) => {
              setPage(p);
              document.getElementById('savedList')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          />
          <p className="pager-note">
            <a className="btn btn--ghost btn--sm" href="/" data-ne="धारा फर्कनुहोस्">Back to the river</a>
          </p>
        </section>

        <aside className="aside">
          <div className="panel">
            <h4>{ui('The article letter')}</h4>
            <p>{ui('Tick the subjects you want and only those pieces reach your inbox, free. One email per matching piece, never a paid membership pitch.')}</p>
            <p style={{ marginTop: '12px' }}>
              <a className="btn btn--accent btn--sm" href="/#foot">{ui('Choose letter subjects')}</a>
            </p>
          </div>
          <PushAlertsCard />
        </aside>
      </div>
    </main>
  );
}
