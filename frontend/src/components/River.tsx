'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, RiverResponse, adsSlots, apiUrl } from '@/lib/config';
import { HOME_TAGS } from '@/lib/i18n';
import { Card, Feature, NativeAd } from './pieces';
import { subjectsIndex } from './Masthead';
import { Pager } from './Pager';

const STANDING = new Set(['all', 'breaking', 'affairs', 'news', 'article']);

export const NEWS_TAGS: [string, string, string?][] = [
  ['news', 'News', 'समाचार'],
];

function normalizeTag(raw: string | null, chips: [string, string, string?][]): string {
  if (!raw) return 'all';
  if (
    STANDING.has(raw) ||
    raw.startsWith('sub:') ||
    raw.startsWith('cat:') ||
    raw.startsWith('tag:') ||
    raw.startsWith('author:')
  ) {
    return raw;
  }
  if (chips.some(([t]) => t === raw)) return raw;
  return `sub:${raw}`;
}

export function River({
  endNote,
  authoredLead,
  beforeTitle,
  tags = HOME_TAGS,
  rail = 'row',
  showSubs = true,
  pool = 'all',
  aside,
  lock,
  initialTag,
}: {
  endNote: string;
  authoredLead?: React.ReactNode;
  beforeTitle?: React.ReactNode;
  tags?: [string, string, string?][];
  /** row: a horizontal chip line inside the page's own section. strip: the home page —
      the masthead row carries the doors, so the section holds only the river. */
  rail?: 'row' | 'strip';
  showSubs?: boolean;
  pool?: 'all' | 'articles' | 'news' | 'opinion';
  moreLabel?: string;
  /** Rendered as the second grid cell in strip mode. */
  aside?: React.ReactNode;
  /** A filter the page arrives with (a topic, a byline): the river opens on it and the
      chip row stays out, because the page is already standing in one of those rooms. */
  lock?: string;
  /** A room that opens on one filter (News opens on news) when no ?tag= is in the URL. */
  initialTag?: string;
}) {
  const { ui } = useEdition();
  const fallbackTag = initialTag || (tags === HOME_TAGS && rail === 'row' ? 'news' : 'all');
  const [active, setActive] = useState(fallbackTag);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(8);
  const [total, setTotal] = useState(0);
  const [subs, setSubs] = useState<string[]>([]);
  const [doors, setDoors] = useState<[string, string, string][]>([]);
  const [lead, setLead] = useState<Piece | null>(null);
  const [items, setItems] = useState<Piece[]>([]);
  const [loading, setLoading] = useState(false);
  const [native, setNative] = useState<AdCreative | null>(null);
  const [booted, setBooted] = useState(false);
  const bootedRef = useRef(false);

  useEffect(() => {
    let on = true;
    void subjectsIndex().then((d) => {
      if (!on || !d) return;
      if (showSubs) setSubs(d.newsSubs || []);
      setDoors((d.doors || []).filter((x) => x.group !== 'sub').map((x) => [x.key, x.label, x.labelNe] as [string, string, string]));
    });
    void adsSlots().then((slots) => { if (on) setNative(slots['4'] || null); });
    return () => { on = false; };
  }, [showSubs]);

  /* The first filter is read straight off the address inside the first effect so the
     river never spends a request on 'all' before narrowing to the door's filter. */
  useEffect(() => {
    if (lock) {
      setActive(lock);
    } else {
      const want = new URLSearchParams(window.location.search).get('tag');
      setActive(want ? normalizeTag(want, tags) : fallbackTag);
    }
    setPage(1);
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lock]);

  const loadPage = useCallback(async (tag: string, p: number) => {
    const res = await fetch(
      apiUrl(`/api/pieces/?filter=${encodeURIComponent(tag)}&pool=${encodeURIComponent(pool)}&page=${p}`),
    );
    if (!res.ok) throw new Error('river');
    return (await res.json()) as RiverResponse;
  }, [pool]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setLoading(true);
    /* After first fill, hold the skeleton a beat even on a fast answer so a page turn
       reads as a rebuild rather than an instant flicker of swapped text. */
    const hold = bootedRef.current
      ? new Promise<void>((resolve) => { setTimeout(resolve, 420); })
      : Promise.resolve();
    Promise.all([loadPage(active, page), hold])
      .then(([d]) => {
        if (cancelled) return;
        setLead(d.lead);
        setItems(d.items || []);
        setTotal(typeof d.total === 'number' ? d.total : (d.items || []).length);
        setSize(d.size || 8);
      })
      .catch(() => {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
      })
      .finally(() => {
        if (cancelled) return;
        bootedRef.current = true;
        setLoading(false);
        setBooted(true);
      });
    return () => { cancelled = true; };
  }, [active, page, ready, loadPage]);

  const switchTag = useCallback((tag: string) => {
    setActive(tag);
    setPage(1);
  }, []);

  const goPage = useCallback((next: number) => {
    setPage(next);
    if (typeof document !== 'undefined') {
      document.getElementById('river')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  /* A filter always paints the desk's pick over the page's own front story. On the
     default view only a page with a front-story slot takes it: an opinion editor who
     features an article means the top of the Opinion page, not the top of a chip.
     The hero only sits on page 1, and its card is lifted out of the grid so the story
     never prints twice on the same page. */
  const isFirst = page === 1;
  const showLiveLead = !loading && isFirst && lead !== null && (active !== 'all' || authoredLead !== undefined);
  const leadPending = isFirst && (loading || !booted);
  const cards = showLiveLead && lead ? items.filter((p) => p.slug !== lead.slug) : items;
  const atEnd = booted && !loading && total > 0 && (page * size >= total);

  /* One shared skeleton node: keys stay 0..size-1 across loads so the browser reuses
     the same bars and the shimmer never restarts or stutters mid-scroll. */
  const skeletonRows = (
    <div className="skel-list" aria-busy="true" aria-label="Loading stories">
      {Array.from({ length: size || 8 }, (_, i) => (
        <div className="skel-row" key={i}>
          <span className="skel-block skel-thumb" />
          <div className="skel-body">
            <span className="skel-block skel-kicker" />
            <span className="skel-block skel-title" />
            <span className="skel-block skel-dek" />
            <span className="skel-block skel-dek2" />
            <span className="skel-block skel-foot" />
          </div>
        </div>
      ))}
    </div>
  );

  /* The desk's index once the API has one (never sub-sections on the main row),
     or a page's own chip list where it brought one (Opinion brings its own). */
  const index = tags !== HOME_TAGS ? tags : (doors.length ? doors : tags);
  const inNews = active === 'news' || active.startsWith('sub:');

  const tagChip = ([tag, label, ne]: [string, string, string?]) => {
    const isSub = tag.startsWith('sub:');
    const on = tag === active || (!isSub && tag === 'news' && active.startsWith('sub:') && (tags === HOME_TAGS || tags === NEWS_TAGS));
    return (
      <button
        key={tag}
        className={`tag${isSub ? ' tag--sub' : ''}${on ? ' is-on' : ''}`}
        data-tag={tag}
        type="button"
        aria-current={on ? 'true' : undefined}
        onClick={() => switchTag(tag)}
      >
        <span data-ne={ne} data-en={label}>{ui(label)}</span>
      </button>
    );
  };

  /* Sub-sections belong inside News: they show once News is open, Sports first
     and then every sub-section a news editor has opened on the desk. */
  const newsSubBar = showSubs && inNews ? (
    <div className="rail-subs" id="newsSubs" hidden={!subs.length}>
      {subs.map((s) => (
        <button
          key={s}
          className={`tag tag--sub${active === `sub:${s}` ? ' is-on' : ''}`}
          data-tag={`sub:${s}`}
          type="button"
          aria-current={active === `sub:${s}` ? 'true' : undefined}
          onClick={() => switchTag(`sub:${s}`)}
        >
          <span>{ui(s)}</span>
        </button>
      ))}
    </div>
  ) : null;

  const rowRail = (
    <div className="tagrail" id="tags">
      {index.map(tagChip)}
      {showSubs && inNews ? subs.map((s) => tagChip(['sub:' + s, s, s])) : null}
    </div>
  );

  const body = (
    <>
      {showLiveLead && <Feature item={lead} />}
      {leadPending && (
        <div className="feature" aria-hidden="true">
          <span className="skel-block skel-feature" />
        </div>
      )}
      {isFirst && !showLiveLead && !leadPending && authoredLead}
      {rail === 'row' && !lock && rowRail}
      {rail === 'strip' && !lock && newsSubBar}
      {beforeTitle}
      {rail === 'strip' && <h2 className="section-title" data-ne="सबै कथाहरू">All stories</h2>}
      <div className="river" id="river" style={{ scrollMarginTop: '70px' }} aria-busy={loading}>
        {loading
          ? skeletonRows
          : cards.map((item, i) => (
              <React.Fragment key={item.slug}>
                <Card item={item} />
                {native && i + 1 === 4 && <NativeAd ad={native} />}
              </React.Fragment>
            ))}
      </div>

      <Pager page={page} total={total} size={size} onPage={goPage} busy={loading} />
      <p className="pager-note" id="riverEnd" hidden={!atEnd}>
        {ui(endNote)}
      </p>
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
