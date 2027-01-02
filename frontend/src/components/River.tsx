'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEdition } from './Edition';
import { Piece, RiverResponse, apiUrl } from '@/lib/config';
import { HOME_TAGS } from '@/lib/i18n';
import { Card, Feature } from './pieces';
import { subjectsIndex } from './Masthead';

const STANDING = new Set(['breaking', 'news', 'opinion', 'editorial', 'article']);

/* 3.2: the standing subject sub-buttons under Opinion. A page with its own cat: chips
   (the Opinions page) uses those labels instead, so 2.3's wording stands there. */
const OPINION_CATS: [string, string, string?][] = [
  ['cat:Politics', 'Politics', 'राजनीति'],
  ['cat:Economics', 'Economics', 'अर्थतन्त्र'],
  ['cat:International', 'International relations', 'अन्तर्राष्ट्रिय सम्बन्ध'],
  ['cat:Society', 'Society', 'समाज'],
  ['cat:Sports', 'Sports', 'खेल'],
];

const SUBJECT_NAMES = new Set([
  'politics', 'economics', 'international', 'international relations', 'international affairs',
  'society', 'sports',
]);

/* 1.5: the news desk page wears the same two doors as the home river. */
export const NEWS_TAGS: [string, string, string?][] = [
  ['opinion', 'Opinion', 'विचार'],
  ['news', 'News', 'समाचार'],
];

/* 1.5 / 3.2: Editorial is not a main button. It rides under Opinion as a sub-section,
   next to the subject buttons, and filters the articles the desk labelled Editorial. */
const EDITORIAL_SUB: [string, string, string?] = ['editorial', 'Editorial', 'सम्पादकीय'];

function normalizeTag(raw: string | null, chips: [string, string, string?][], fallback: string): string {
  if (!raw || raw === 'all') return chips.some(([t]) => t === 'all') ? 'all' : fallback;
  if (raw === 'article' && chips.some(([t]) => t === 'opinion')) return 'opinion';
  if (
    STANDING.has(raw) ||
    raw.startsWith('sub:') ||
    raw.startsWith('osub:') ||
    raw.startsWith('cat:') ||
    raw.startsWith('tag:') ||
    raw.startsWith('author:')
  ) {
    return raw;
  }
  if (chips.some(([t]) => t === raw)) return raw;
  return `sub:${raw}`;
}

/* Which pool a filter reads from, so an Opinion sub-button never pulls news items and a
   News sub-button never pulls opinion articles, whatever pool the page opened with. */
function poolForTag(tag: string, fallback: string): string {
  if (tag === 'news' || tag.startsWith('sub:')) return 'news';
  if (tag === 'opinion' || tag === 'article' || tag === 'editorial' || tag.startsWith('cat:') || tag.startsWith('osub:')) {
    return fallback === 'articles' ? 'articles' : 'opinion';
  }
  return fallback;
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
  underLeadAd,
  moreLabel = 'Load older',
}: {
  endNote: string;
  authoredLead?: React.ReactNode;
  beforeTitle?: React.ReactNode;
  tags?: [string, string, string?][];
  /** row: a horizontal chip line inside the page's own section. strip: the home page.
      none: a feed without a filter row. */
  rail?: 'row' | 'strip' | 'none';
  showSubs?: boolean;
  subPool?: 'news' | 'opinion';
  pool?: 'all' | 'articles' | 'news' | 'opinion';
  moreLabel?: string;
  /** Rendered as the second grid cell in strip mode. */
  aside?: React.ReactNode;
  lock?: string;
  initialTag?: string;
  /** The under-lead ad slot (3.10), printed directly under the lead story. */
  underLeadAd?: React.ReactNode;
}) {
  const { ui } = useEdition();
  const mainTags = useMemo(() => tags.filter(([t]) => !/^(cat|sub|osub):/.test(t)), [tags]);
  const tagCats = useMemo(() => tags.filter(([t]) => t.startsWith('cat:')), [tags]);
  const fallbackTag = initialTag || mainTags[0]?.[0] || 'opinion';

  const [active, setActive] = useState(fallbackTag);
  const [ready, setReady] = useState(false);
  const [newsSubs, setNewsSubs] = useState<string[]>([]);
  const [osubs, setOsubs] = useState<string[]>([]);
  const [lead, setLead] = useState<Piece | null>(null);
  const [items, setItems] = useState<Piece[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [booted, setBooted] = useState(false);

  const bootedRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const seqRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let on = true;
    void subjectsIndex().then((d) => {
      if (!on || !d) return;
      setNewsSubs(d.newsSubs || []);
      setOsubs(d.opinionSubs || []);
    });
    return () => { on = false; };
  }, []);

  useEffect(() => {
    if (lock) {
      setActive(lock);
    } else {
      const want = new URLSearchParams(window.location.search).get('tag');
      setActive(want ? normalizeTag(want, tags, fallbackTag) : fallbackTag);
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lock]);

  const fetchPage = useCallback(async (tag: string, p: number) => {
    const res = await fetch(
      apiUrl(`/api/pieces/?filter=${encodeURIComponent(tag)}&pool=${encodeURIComponent(poolForTag(tag, pool))}&page=${p}`),
    );
    if (!res.ok) throw new Error('river');
    return (await res.json()) as RiverResponse;
  }, [pool]);

  /* Filter switch: page 1 and its lead rebuild together (3.6). */
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const seq = ++seqRef.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
    const hold = bootedRef.current
      ? new Promise<void>((resolve) => { setTimeout(resolve, 420); })
      : Promise.resolve();
    Promise.all([fetchPage(active, 1), hold])
      .then(([d]) => {
        if (cancelled || seqRef.current !== seq) return;
        const rows = d.items || [];
        const t = typeof d.total === 'number' ? d.total : rows.length;
        setLead(d.lead);
        setItems(rows);
        setTotal(t);
        setPage(1);
        setHasMore(typeof d.hasMore === 'boolean' ? d.hasMore : rows.length < t);
      })
      .catch(() => {
        if (cancelled || seqRef.current !== seq) return;
        setLead(null);
        setItems([]);
        setTotal(0);
        setHasMore(false);
      })
      .finally(() => {
        if (cancelled || seqRef.current !== seq) return;
        bootedRef.current = true;
        setLoading(false);
        setBooted(true);
      });
    return () => { cancelled = true; };
  }, [active, ready, fetchPage]);

  const loadMore = useCallback(async () => {
    if (!booted || loading || loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const seq = seqRef.current;
    const next = page + 1;
    try {
      const d = await fetchPage(active, next);
      if (seqRef.current !== seq) return;
      const rows = d.items || [];
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.slug));
        return [...prev, ...rows.filter((r) => !seen.has(r.slug))];
      });
      const t = typeof d.total === 'number' ? d.total : total;
      setTotal(t);
      setPage(next);
      setHasMore(typeof d.hasMore === 'boolean' ? d.hasMore : next * (d.size || 8) < t);
    } catch {
      /* Keep hasMore true so the button below can retry. */
    } finally {
      if (seqRef.current === seq) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [booted, loading, hasMore, page, active, fetchPage, total]);

  useEffect(() => {
    if (!hasMore || loading || !booted || typeof IntersectionObserver === 'undefined') return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadMore();
    }, { rootMargin: '700px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, booted, loadMore]);

  const switchTag = useCallback((tag: string) => {
    setActive(tag);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tag', tag);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, []);

  /* 3.6 / 3.7: the front story always follows the filter on page 1. */
  const showLiveLead = !loading && lead !== null && (active !== 'all' || pool === 'opinion' || authoredLead !== undefined);
  const leadPending = loading || !booted;
  const cards = useMemo(() => {
    const base = showLiveLead && lead ? items.filter((p) => p.slug !== lead.slug) : items;
    const seen = new Set<string>();
    return base.filter((p) => {
      if (seen.has(p.slug)) return false;
      seen.add(p.slug);
      return true;
    });
  }, [items, showLiveLead, lead]);

  const skeletonRows = (
    <div className="skel-list" aria-busy="true" aria-label="Loading stories">
      {Array.from({ length: 8 }, (_, i) => (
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

  const index = mainTags.length ? mainTags : tags;
  const inNewsCtx = active === 'news' || active.startsWith('sub:');
  const inOpinionCtx = active === 'opinion' || active === 'editorial'
    || active.startsWith('cat:') || active.startsWith('osub:');

  const tagChip = ([tag, label, ne]: [string, string, string?], isSub = false) => {
    const on = tag === active
      || (!isSub && tag === 'opinion'
        && (active.startsWith('cat:') || active.startsWith('osub:') || active === 'editorial'))
      || (!isSub && tag === 'news' && active.startsWith('sub:'));
    return (
      <button
        key={tag}
        className={`tag${isSub ? ' tag--sub' : ''}${on ? ' is-on' : ''}`}
        data-tag={tag}
        type="button"
        aria-current={on ? 'true' : undefined}
        onClick={() => switchTag(tag)}
      >
        <span data-ne={ne || label} data-en={label}>{ui(label)}</span>
      </button>
    );
  };

  /* 3.2 / 3.4: sub-buttons sit under the main three-button rail, never inside it. */
  const subChips: [string, string, string?][] = [];
  if (showSubs && !lock) {
    if (inNewsCtx) {
      for (const s of newsSubs) subChips.push([`sub:${s}`, s, s]);
    } else if (inOpinionCtx) {
      const baseCats = tagCats.length ? tagCats : OPINION_CATS;
      const seen = new Set(baseCats.map(([t]) => t));
      if (!tags.some(([t]) => t === EDITORIAL_SUB[0])) subChips.push(EDITORIAL_SUB);
      for (const c of baseCats) subChips.push(c);
      for (const s of osubs) {
        if (SUBJECT_NAMES.has(s.toLowerCase())) continue;
        const t = `osub:${s}`;
        if (!seen.has(t)) subChips.push([t, s, s]);
      }
    }
  }

  const mainRow = index;
  const railBlock = rail !== 'none' && !lock ? (
    <>
      {mainRow.length > 0 && (
        <div className="tagrail" id="tags">
          {mainRow.map((c) => tagChip(c))}
        </div>
      )}
      {subChips.length > 0 && (
        <div className="rail-subs">{subChips.map((c) => tagChip(c, true))}</div>
      )}
    </>
  ) : null;

  const atEnd = booted && !loading && !hasMore && !loadingMore && total > 0;

  const body = (
    <>
      {railBlock}
      {beforeTitle}
      {showLiveLead && <Feature item={lead} />}
      {showLiveLead && underLeadAd}
      {leadPending && !showLiveLead && (
        <div className="feature" aria-hidden="true">
          <span className="skel-block skel-feature" />
        </div>
      )}
      {!leadPending && !showLiveLead && authoredLead}
      {rail === 'strip' && <h2 className="section-title" data-ne="सबै कथाहरू">All stories</h2>}
      <div className="river" style={{ scrollMarginTop: '70px' }} aria-busy={loading}>
        {loading
          ? skeletonRows
          : cards.map((item) => <Card key={item.slug} item={item} />)}
      </div>

      {loadingMore && !loading && (
        <div className="skel-list" aria-busy="true" aria-label={ui('Loading stories')}>
          {Array.from({ length: 2 }, (_, i) => (
            <div className="skel-row" key={i}>
              <span className="skel-block skel-thumb" />
              <div className="skel-body">
                <span className="skel-block skel-kicker" />
                <span className="skel-block skel-title" />
                <span className="skel-block skel-dek" />
              </div>
            </div>
          ))}
        </div>
      )}

      {hasMore && !loading && !loadingMore && (
        <div className="river-more">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void loadMore()}>
            {ui(moreLabel)}
          </button>
        </div>
      )}
      <div ref={sentinelRef} className="river-sentinel" aria-hidden="true" />

      {booted && !loading && !hasMore && total === 0 && (
        <p className="empty">{ui('Nothing is filed under this filter yet.')}</p>
      )}
      <p className="pager-note" hidden={!atEnd}>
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
