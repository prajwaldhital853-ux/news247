'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, RiverResponse, apiUrl } from '@/lib/config';
import { HOME_TAGS } from '@/lib/i18n';
import { Card, Feature, NativeAd } from './pieces';
import { EXTRA, LINKS } from './Masthead';
import { useMenu } from './home';

const RIVER_LIMIT = 24;

interface RailSubs {
  newsSubs: string[];
  /* The desk owns the index: the chips, the drawer doors and the letter subjects all
     come from the same Section table. Absent means the API predates it, so the filed
     default row stands. */
  doors?: { key: string; label: string; labelNe: string; group: string }[];
}

export function River({
  endNote,
  authoredLead,
  beforeTitle,
  tags = HOME_TAGS,
  rail = 'row',
  showSubs = true,
  pool = 'all',
  moreLabel = 'Older pieces',
  aside,
  lock,
}: {
  endNote: string;
  authoredLead?: React.ReactNode;
  beforeTitle?: React.ReactNode;
  tags?: [string, string, string?][];
  /** row: a horizontal chip line inside the page's own section. strip: the home page —
      the masthead row carries the doors, so the section holds only the river. */
  rail?: 'row' | 'strip';
  showSubs?: boolean;
  pool?: 'all' | 'articles' | 'news';
  moreLabel?: string;
  /** Rendered as the second grid cell in strip mode. */
  aside?: React.ReactNode;
  /** A filter the page arrives with (a topic, a byline): the river opens on it and the
      chip row stays out, because the page is already standing in one of those rooms. */
  lock?: string;
}) {
  const { ui } = useEdition();
  const navDoors = useMenu('main', LINKS);
  const [active, setActive] = useState('all');
  const [subs, setSubs] = useState<string[]>([]);
  const [doors, setDoors] = useState<[string, string, string][]>([]);
  const [lead, setLead] = useState<Piece | null>(null);
  const [shown, setShown] = useState<Piece[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [native, setNative] = useState<AdCreative | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pageRef = useRef(1);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);

  /* The index lives in the masthead row, so the door that opens it is up there and the
     panel itself is down here, next to the river it filters. */
  useEffect(() => {
    const toggle = () => setDrawerOpen((o) => !o);
    window.addEventListener('news247:drawer', toggle);
    return () => window.removeEventListener('news247:drawer', toggle);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const held = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false); };
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = held;
      window.removeEventListener('keydown', key);
    };
  }, [drawerOpen]);

  useEffect(() => {
    fetch(apiUrl('/api/subjects/'))
      .then((r) => r.json())
      .then((d: RailSubs) => {
        setSubs(d.newsSubs || []);
        setDoors((d.doors || []).map((x) => [x.key, x.label, x.labelNe] as [string, string, string]));
      })
      .catch(() => {});
    fetch(apiUrl('/api/ads/'))
      .then((r) => r.json())
      .then((d) => setNative(d.slots['4'] || null))
      .catch(() => {});
  }, []);

  const want = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('tag')
    : null;

  const loadPage = useCallback(async (tag: string, page: number) => {
    const res = await fetch(apiUrl(`/api/pieces/?filter=${encodeURIComponent(tag)}&pool=${encodeURIComponent(pool)}&page=${page}`));
    if (!res.ok) throw new Error('river');
    return (await res.json()) as RiverResponse;
  }, [pool]);

  const switchTag = useCallback((tag: string) => {
    setActive(tag);
    pageRef.current = 1;
    setShown([]);
    setExhausted(false);
    setHasMore(true);
    setLoading(true);
    loadPage(tag, 1)
      .then((d) => {
        setLead(d.lead);
        setShown(d.items);
        setHasMore(d.hasMore);
        if (!d.items.length) setExhausted(true);
      })
      .catch(() => setExhausted(true))
      .finally(() => setLoading(false));
  }, [loadPage]);

  const [auto, setAuto] = useState(false);
  useEffect(() => {
    setAuto(typeof IntersectionObserver !== 'undefined');
  }, []);

  useEffect(() => {
    if (lock) {
      switchTag(lock);
      return;
    }
    let cancelled = false;
    /* A sub-section door arrives as a query, so the river opens already filtered
       instead of showing everything for a frame and then narrowing. */
    fetch(apiUrl('/api/subjects/'))
      .then((r) => r.json())
      .then((d: RailSubs) => {
        if (cancelled) return;
        const list = showSubs ? d.newsSubs || [] : [];
        setSubs(list);
        const known = tags.some(([t]) => t === want) || list.includes(want || '');
        switchTag(known ? (want as string) : 'all');
      })
      .catch(() => {
        if (!cancelled) switchTag('all');
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fill = useCallback(async () => {
    if (loadingRef.current || exhausted || shown.length >= RIVER_LIMIT) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const next = pageRef.current + 1;
      const d = await loadPage(active, next);
      pageRef.current = next;
      if (!d.items.length) {
        setExhausted(true);
        setHasMore(false);
      } else {
        setShown((prev) => {
          const held = new Set(prev.map((p) => p.slug));
          const fresh = d.items.filter((p) => !held.has(p.slug));
          const merged = [...prev, ...fresh];
          if (merged.length >= RIVER_LIMIT) setHasMore(false);
          return merged;
        });
        setHasMore(d.hasMore);
      }
    } catch {
      setExhausted(true);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [active, exhausted, shown.length, loadPage]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((rows) => {
      if (rows[0].isIntersecting) fill();
    }, { rootMargin: '400px 0px' });
    io.observe(sentinel);
    return () => io.disconnect();
  }, [fill]);

  /* A filter always paints the desk's pick over the page's own front story. On the
     default view only a page with a front-story slot takes it: an opinion editor who
     features an article means the top of the Opinion page, not the top of a chip. */
  const showLiveLead = lead !== null && (active !== 'all' || authoredLead !== undefined);
  const adAt = 4;
  const endVisible = exhausted || (shown.length > 0 && !hasMore) || shown.length >= RIVER_LIMIT;
  const moreVisible = !auto && !endVisible && shown.length > 0;

  /* The desk's index once the API has one, the filed row until then. */
  const index = doors.length ? doors : tags;

  const tagChip = ([tag, label, ne]: [string, string, string?]) => (
    <button
      key={tag}
      className={`tag${tag === 'breaking' ? ' tag--breaking' : ''}${active === tag ? ' is-on' : ''}`}
      data-tag={tag}
      type="button"
      aria-current={active === tag ? 'true' : undefined}
      onClick={() => switchTag(tag)}
    >
      <span data-ne={ne} data-en={label}>{ui(label)}</span>
    </button>
  );

  const rowRail = (
    <div className="tagrail" id="tags">
      {index.map(tagChip)}
      {/* Filled by the desk: Sports plus any sub-section a news editor creates, and only
          while it carries a published piece. */}
      {showSubs && (
        <div className="rail-subs" id="newsSubs" hidden={!subs.length}>
          {subs.map((s) => (
            <button
              key={s}
              className={`tag tag--sub${active === `sub:${s}` ? ' is-on' : ''}`}
              data-tag={s}
              type="button"
              aria-current={active === `sub:${s}` ? 'true' : undefined}
              onClick={() => switchTag(`sub:${s}`)}
            >
              <span>{ui(s)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const body = (
    <>
      {showLiveLead && <Feature item={lead} />}
      {!showLiveLead && authoredLead}
      {rail === 'row' && !lock && rowRail}
      {beforeTitle}
      {rail === 'strip' && <h2 className="section-title" data-ne="सबै कथाहरू">All stories</h2>}
      <div className="river" id="river">
        {shown.map((item, i) => (
          <React.Fragment key={item.slug}>
            <Card item={item} />
            {native && i + 1 === adAt && <NativeAd ad={native} />}
          </React.Fragment>
        ))}
      </div>

      <div className="skeleton" id="skeleton" hidden={!loading}><i></i><i></i><i></i></div>
      <div className="sentinel" id="sentinel" ref={sentinelRef}></div>
      <p className="pager-note" id="riverEnd" hidden={!endVisible}>
        {ui(endNote)}
      </p>
      <p className="pager-note">
        <button
          className="btn btn--ghost btn--sm"
          id="riverMore"
          type="button"
          hidden={!moreVisible}
          onClick={fill}
        >
          {ui(moreLabel)}
        </button>
      </p>

      {drawerOpen && (
        <button
          className="drawer-scrim"
          type="button"
          aria-label={ui('Close the index')}
          onClick={() => setDrawerOpen(false)}
        />
      )}
      <div
        className={`drawer${drawerOpen ? ' is-open' : ''}`}
        id="riverDrawer"
        role="dialog"
        aria-modal="true"
        aria-label={ui('What to read')}
      >
        <p className="drawer-k" data-ne="के पढ्ने">{ui('What to read')}</p>
        {index.map(([tag, label, ne]) => (
          <button
            key={tag}
            className={`door${active === tag ? ' is-on' : ''}`}
            type="button"
            onClick={() => { switchTag(tag); setDrawerOpen(false); }}
          >
            <span data-ne={ne} data-en={label}>{ui(label)}</span>
          </button>
        ))}
        {showSubs && subs.map((s) => (
          <button
            key={s}
            className={`door${active === `sub:${s}` ? ' is-on' : ''}`}
            type="button"
            onClick={() => { switchTag(`sub:${s}`); setDrawerOpen(false); }}
          >
            <span>{ui(s)}</span>
          </button>
        ))}
        {/* The rest of the paper, same size as the sections, so the index reads as one
            list instead of a short one with a tail of smaller words (11). */}
        {[...navDoors, ...EXTRA].map(([href, label]) => (
          <a key={href} className="door" href={href} onClick={() => setDrawerOpen(false)}>
            <span>{ui(label)}</span>
          </a>
        ))}
      </div>
    </>
  );

  if (rail === 'strip') {
    return (
      <div className="layout layout--2">
        <section>{body}</section>
        {aside}
      </div>
    );
  }
  return body;
}
