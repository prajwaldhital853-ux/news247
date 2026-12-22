'use client';

import { useEffect, useMemo, useState } from 'react';
import { useEdition } from '@/components/Edition';
import { Card } from '@/components/pieces';
import { Pager } from '@/components/Pager';
import { Piece, RiverResponse, apiUrl } from '@/lib/config';
import { savedIds } from '@/lib/store';

/* The saved list stores titles, not slugs (the prototype mechanism), so a bounded pool is
   read once and matched by title on this device; the pager slices the matched rows. */
const POOL_PAGE_CAP = 10;
const POOL_SIZE = 48;
const PAGE_SIZE = 12;

export default function SavedPage() {
  const { ui, toast } = useEdition();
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

  const alertClick = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast(ui('This browser cannot receive site alerts. On an iPhone, add News247 to the Home Screen first.'));
      return;
    }
    Notification.requestPermission().then((state) => {
      toast(state === 'granted'
        ? ui('Alerts are on. Breaking pieces and the day\'s opinion will reach this device.')
        : ui('You said no. You can turn alerts on again from your browser settings.'));
    }).catch(() => {
      toast(ui('The browser refused the request.'));
    });
  };

  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="खाता छैन, इमेल छैन, पासवर्ड छैन">No account, no email, no password</p>
        <h1 data-ne="पछि पढ्न सुरक्षित">Saved for later</h1>
        <p className="sub">
          <span data-ne="कुनै पनि लेखमा">On any piece, press</span>{' '}
          <em data-ne="पछि पढ्न सुरक्षित">Save for later</em>{' '}
          <span data-ne="थिच्नुहोस्, र त्यो यही ब्राउजर, यही यन्त्रमा रहन्छ। सर्वरतर्फ केही पठाइँदैन, त्यसैले ब्राउजर खाली गरे सूची पनि खाली हुन्छ।">and it keeps it here, in this browser, on this device. Nothing is sent to a server, so clearing the
            browser clears the list.</span>{' '}
          <span data-ne="सदस्यता केवल लेख सूचीका लागि मात्र हो।">Signing up exists only for the article letter.</span>
        </p>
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
            <a className="btn btn--ghost btn--sm" href="/stories" data-ne="धारा फर्कनुहोस्">Back to the river</a>
          </p>
        </section>

        <aside className="aside">
          <div className="panel">
            <h4 data-ne="लेख सूची">The article letter</h4>
            <p data-ne="प्रकाशित हरेक विचार लेख तपाईँको इन्बक्समा एक पटक। निःशुल्क। आज यस साइटमा सदस्यता बिक्दैन; कहिले बिक्न थाल्यो भने पहिले सूचनाधिष्टालाई offer हुनेछ।">Every opinion piece we publish, once in your inbox. Free. Paid membership is not part of this site today, and if it ever is, it will be offered
              to subscribers first.</p>
            <p style={{ marginTop: '12px' }}>
              <a className="btn btn--accent btn--sm" href="#foot" data-ne="इमेल थप्नुहोस्">Add an email</a>
            </p>
          </div>
          <div className="panel">
            <h4 data-ne="सूचनाबाट">Alerts instead</h4>
            <p data-ne="ताजा समाचार र दिनको मुख्य विचार ब्राउजर सूचनाका रूपमा आउन सक्छ। एन्ड्रोइड र डेस्कटपमा सिधै चल्छ। आईफोनमा पहिले साइट होम स्क्रिनमा राख्नुहोस्।">Breaking news and the day&apos;s lead opinion can arrive as browser alerts. Android and desktop work straight away. On an iPhone, add the site to the
              Home Screen first.</p>
            <p style={{ marginTop: '12px' }}>
              <button className="btn btn--ghost btn--sm" id="alertBtn" type="button" onClick={alertClick} data-ne="सूचना चालु गर्नुहोस्">Turn on alerts</button>
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
