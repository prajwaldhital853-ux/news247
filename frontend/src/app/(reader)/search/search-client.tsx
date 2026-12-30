'use client';

import { useEffect, useRef, useState } from 'react';
import { useEdition } from '@/components/Edition';
import { AdTall } from '@/components/aside';
import { Card } from '@/components/pieces';
import { Pager } from '@/components/Pager';
import { AdCreative, Piece, adsSlots, apiUrl } from '@/lib/config';
import { CATS } from '@/lib/i18n';

interface SearchResponse {
  items: Piece[];
  total?: number;
  page?: number;
  size?: number;
  authors?: string[];
}

const PAGE_SIZE = 20;

async function fetchResults(
  query: string,
  who: string,
  subject: string,
  which: string,
  page: number,
): Promise<SearchResponse> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (who) params.set('author', who);
  if (subject) params.set('cat', subject);
  if (which) params.set('kind', which);
  params.set('size', String(PAGE_SIZE));
  params.set('page', String(page));
  const res = await fetch(apiUrl(`/api/search/?${params.toString()}`));
  if (!res.ok) throw new Error('search');
  return (await res.json()) as SearchResponse;
}

export default function SearchClient({ initialQuery = '' }: { initialQuery?: string }) {
  const { ui, locNum } = useEdition();
  const [q, setQ] = useState(initialQuery);
  const [author, setAuthor] = useState('');
  const [cat, setCat] = useState('');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [authors, setAuthors] = useState<string[]>([]);
  const [items, setItems] = useState<Piece[] | null>(null);
  const [slot3, setSlot3] = useState<AdCreative | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    let on = true;
    void adsSlots().then((slots) => { if (on) setSlot3(slots['3'] || null); });
    return () => { on = false; };
  }, []);

  /* Every control answers through the same short delay; a late reply never paints over a
     newer one. The first reply also carries the byline dropdown's names, so there is no
     second bare search just to harvest authors. */
  useEffect(() => {
    const t = setTimeout(() => {
      const ticket = ++seq.current;
      fetchResults(q, author, cat, kind, page)
        .then((d) => {
          if (seq.current !== ticket) return;
          setItems(d.items || []);
          setTotal(typeof d.total === 'number' ? d.total : (d.items || []).length);
          if (Array.isArray(d.authors) && d.authors.length) setAuthors(d.authors);
        })
        .catch(() => {
          if (seq.current !== ticket) return;
          setItems([]);
          setTotal(0);
        });
    }, 200);
    return () => clearTimeout(t);
  }, [q, author, cat, kind, page]);

  const count = items === null
    ? ''
    : `${locNum(total)} ${ui(total === 1 ? 'result' : 'results')}`;

  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="तीन ढोका">Three doors</p>
        <h1 data-ne="खोज">Search</h1>
        <p className="sub" data-ne="एउटा शब्द, एउटा लेखक वा एउटा विषय। यी तीनैलाई एउटै अनुक्रमणिकाले जवाफ दिन्छ, र त्यो धारामा देखिएको मात्र होइन, संग्रह पनि खोज्छ।">A word, an author, or a subject. The same index answers all three, and it covers the archive rather than only what is on the river.</p>
      </div>

      <div className="layout layout--2">
        <section>
          <div className="grid-2" style={{ marginBottom: '16px' }}>
            <div className="field">
              <label className="label" htmlFor="searchBox"><span data-ne="शब्द">Keyword</span></label>
              <input
                className="input"
                id="searchBox"
                type="search"
                placeholder="water, remittance, census, coalition"
                data-ne-ph="पानी, विप्रेषण, जनगणना, गठबन्धन"
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(1); }}
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label className="label" htmlFor="authorSel"><span data-ne="लेखक">Author</span></label>
                <select
                  className="select"
                  id="authorSel"
                  value={author}
                  onChange={(e) => { setAuthor(e.target.value); setPage(1); }}
                >
                  <option value="">{ui('Any author')}</option>
                  {authors.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="catSel"><span data-ne="विषय">Subject</span></label>
                <select
                  className="select"
                  id="catSel"
                  value={cat}
                  onChange={(e) => { setCat(e.target.value); setPage(1); }}
                >
                  <option value="">{ui('Any subject')}</option>
                  {CATS.map((c) => <option key={c} value={c}>{ui(c)}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="field">
            <label className="label" htmlFor="kindSel"><span data-ne="लेखको प्रकार">Kind of piece</span></label>
            <select
              className="select"
              id="kindSel"
              style={{ maxWidth: '220px' }}
              value={kind}
              onChange={(e) => { setKind(e.target.value); setPage(1); }}
            >
              <option value="" data-ne="लेख र समाचार">Articles and news</option>
              <option value="article" data-ne="केवल लेख">Articles only</option>
              <option value="news" data-ne="केवल समाचार">News items only</option>
            </select>
          </div>

          <p className="meta" id="resultCount" style={{ margin: '6px 0 10px' }}>{count}</p>
          <div className="river" id="results" style={{ scrollMarginTop: '70px' }}>
            {items === null && <div className="skeleton"><i></i><i></i><i></i></div>}
            {items !== null && (items.length
              ? items.map((item) => <Card key={item.slug} item={item} />)
              : <p className="empty">{ui('Nothing under that word yet. Try an author, a subject, or a shorter phrase.')}</p>
            )}
          </div>
          <Pager
            page={page}
            total={total}
            size={PAGE_SIZE}
            onPage={(p) => {
              setPage(p);
              document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          />

          <p className="hint" style={{ marginTop: '18px' }}>
            <span data-ne="अहिले बढी पढिएका:">Popular just now:</span>{' '}
            <a className="chip" href="/search?q=water">water</a>{' '}
            <a className="chip" href="/search?q=remittance">remittance</a>{' '}
            <a className="chip" href="/search?q=R.%20Shrestha">R. Shrestha</a>{' '}
            <a className="chip" href="/search?q=society">society</a>
          </p>
        </section>

        <aside className="aside">
          <div className="panel">
            <h4 data-ne="खाताबिना पढाइ">Reading without an account</h4>
            <p data-ne="NNA Media Nepal को सबै कुरा पढ्न निःशुल्क छ। लेख सूची चाहिन्छ भन्नुभएमात्र इमेल सोधिन्छ।">Everything on NNA Media Nepal is free to read. An email address is asked for only if you want the article letter.</p>
            <p style={{ marginTop: '10px' }}>
              <a className="btn btn--ghost btn--sm" href="/saved" data-ne="तपाईँको सुरक्षित सूची">Your saved list</a>
            </p>
          </div>
          <AdTall ad={slot3} slotLabel={ui('Slot 3.')} />
        </aside>
      </div>
    </main>
  );
}
