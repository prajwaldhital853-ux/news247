'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useEdition } from './Edition';
import { Piece, apiUrl, imgSrc, pieceHref } from '@/lib/config';

/* The home page's own bands. They read the river the desk already publishes, so a piece
   appears in them the moment it is filed — no second source to keep in step. */

export interface HomeConfig {
  ticker: { on: boolean; text: string };
  bands: { most_read: boolean; in_brief: boolean; aside: boolean };
  counts: {
    most_read: number; in_brief: number; river_page: number;
    aside_week: number; shelf: number; letter_days: number;
  };
  lead_mode: string;
  slots: Record<string, Piece[]>;
  menu: { label: string; label_ne: string; href: string; place: string; order: number }[];
  columnists: {
    name: string; slug: string; role: string; bio: string;
    photo: string; credit: string; beats: string[];
  }[];
  topics: { name: string; slug: string }[];
}

let homeRead: Promise<HomeConfig | null> | null = null;

/**
 * The desk's arrangement, read once per page and shared by every band on it.
 *
 * Only the browser caches it. A server module that held this promise would hold the
 * front page's shape until the process restarted, and a switch thrown on the desk is
 * meant to show on the next request instead.
 */
export function homeConfig(): Promise<HomeConfig | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!homeRead) {
    homeRead = fetch(apiUrl('/api/home/'))
      .then((r) => (r.ok ? (r.json() as Promise<HomeConfig>) : null))
      .catch(() => null);
  }
  return homeRead;
}

/** Null until the read lands, which is the desk's own default: every band on, the ticker
    off, the counts the model was built with. */
export function useHome(): HomeConfig | null {
  const [cfg, setCfg] = useState<HomeConfig | null>(null);
  useEffect(() => {
    let live = true;
    void homeConfig().then((d) => live && setCfg(d));
    return () => { live = false; };
  }, []);
  return cfg;
}

/**
 * One place of the reader's navigation, as the desk arranged it (10.4).
 *
 * The filed row stands until the register has a door for this place, so a site that has
 * never used the menu screen keeps the navigation it shipped with.
 */
export function useMenu(place: string, filed: [string, string][]): [string, string][] {
  const cfg = useHome();
  return useMemo(() => {
    const rows = (cfg?.menu || []).filter((m) => m.place === place);
    if (!rows.length) return filed;
    return [...rows]
      .sort((a, b) => a.order - b.order)
      .map((m) => [m.href, m.label] as [string, string]);
  }, [cfg, place, filed]);
}

/* The register, keyed the way a piece names it: the mark on a card, the byline under one.
   A name the desk never registered simply has no entry, so it stays plain text. */
export function useTopics(): Record<string, string> {
  const cfg = useHome();
  return useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of cfg?.topics || []) map[t.name] = t.slug;
    return map;
  }, [cfg]);
}

export function useBylines(): Record<string, string> {
  const cfg = useHome();
  return useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of cfg?.columnists || []) map[c.name.toLowerCase()] = c.slug;
    return map;
  }, [cfg]);
}

/* The registered bylines keyed by name: a card or byline line pulls the writer's
   photograph from here when the desk has uploaded one (2.2). */
export function useColumnistMap(): Record<string, HomeConfig['columnists'][number]> {
  const cfg = useHome();
  return useMemo(() => {
    const map: Record<string, HomeConfig['columnists'][number]> = {};
    for (const c of cfg?.columnists || []) map[c.name.toLowerCase()] = c;
    return map;
  }, [cfg]);
}

/* The live bands share one poll for the whole page: one request every 15 seconds while
   the tab is visible, an immediate refresh when the reader comes back to the tab, and
   nothing at all while the tab sits in the background. */
interface LiveBands {
  mostRead: Piece[];
  inBrief: Piece[];
}

let liveCache: LiveBands | null = null;
let liveInflight: Promise<LiveBands | null> | null = null;
let liveTimer: number | null = null;
const liveSubs = new Set<(b: LiveBands) => void>();

function readLive(): Promise<LiveBands | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!liveInflight) {
    liveInflight = fetch(apiUrl('/api/home/live/'))
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { mostRead?: Piece[]; inBrief?: Piece[] } | null) => {
        if (d && Array.isArray(d.mostRead) && Array.isArray(d.inBrief)) {
          liveCache = { mostRead: d.mostRead, inBrief: d.inBrief };
        }
        return liveCache;
      })
      .catch(() => liveCache)
      .finally(() => { liveInflight = null; });
  }
  return liveInflight;
}

function broadcastLive(b: LiveBands | null) {
  if (!b) return;
  liveSubs.forEach((fn) => fn(b));
}

function pollLive() {
  if (typeof document !== 'undefined' && document.hidden) return;
  void readLive().then(broadcastLive);
}

function onLiveVisibility() {
  if (typeof document !== 'undefined' && !document.hidden) pollLive();
}

function useLiveBands(): LiveBands | null {
  const [live, setLive] = useState<LiveBands | null>(null);
  useEffect(() => {
    const listener = (b: LiveBands) => setLive(b);
    liveSubs.add(listener);
    if (liveSubs.size === 1) {
      void readLive().then(broadcastLive);
      liveTimer = window.setInterval(pollLive, 15000);
      document.addEventListener('visibilitychange', onLiveVisibility);
    }
    return () => {
      liveSubs.delete(listener);
      if (liveSubs.size === 0 && liveTimer !== null) {
        window.clearInterval(liveTimer);
        liveTimer = null;
        document.removeEventListener('visibilitychange', onLiveVisibility);
      }
    };
  }, []);
  return live;
}

/* The running line. It stays off until the desk types a line and throws the switch on the
   Front page screen, because the front page opened on the lead by his call (round F). */
export function Ticker() {
  const { ui } = useEdition();
  const cfg = useHome();
  if (!cfg || !cfg.ticker.on || !cfg.ticker.text.trim()) return null;
  const line = cfg.ticker.text.trim();
  return (
    <div className="ticker" id="ticker">
      <span className="ticker-k" data-ne="ब्रेकिङ">{ui('Breaking')}</span>
      <div className="ticker-run">
        <span>{line}</span>
        <span aria-hidden="true">{line}</span>
      </div>
    </div>
  );
}

export function MostReadBand() {
  const { ui, txt, fmtViews } = useEdition();
  const cfg = useHome();
  const live = useLiveBands();
  if (cfg && !cfg.bands.most_read) return null;
  const deep = cfg ? cfg.counts.most_read : 5;
  const top = (live ? live.mostRead : cfg?.slots?.most_read || []).slice(0, deep);
  if (top.length < 3) return null;
  return (
    <section className="band">
      <h3 className="band-k" data-ne="आज सबैभन्दा पढिएको">{ui('Most read today')}</h3>
      <ol className="rank">
        {top.map((p, i) => (
          <li key={p.slug} className={p.img ? '' : 'no-shot'}>
            <b>{i + 1}</b>
            <div>
              <a href={pieceHref(p)}>{txt(p).title}</a>
              <p className="rank-m">
                {p.author}
                {p.kind === 'article' && <> <span className="dot">.</span> {fmtViews(p.views)} {ui('reads')}</>}
              </p>
            </div>
            {p.img && (
              <span className="band-shot" aria-hidden="true">
                <img src={imgSrc(p.img) || ''} alt="" loading="lazy" decoding="async" />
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
  const cfg = useHome();
  const live = useLiveBands();
  if (cfg && !cfg.bands.in_brief) return null;
  const deep = cfg ? cfg.counts.in_brief : 5;
  const top = (live ? live.inBrief : cfg?.slots?.in_brief || []).slice(0, deep);
  if (!top.length) return null;
  return (
    <section className="band">
      <h3 className="band-k" data-ne="संक्षेपमा">{ui('In brief')}</h3>
      <ul className="brief">
        {top.map((p) => (
          <li key={p.slug} className={p.img ? '' : 'no-shot'}>
            <a href={pieceHref(p)}>{txt(p).title}</a>
            <span className="brief-w">{p.when}</span>
            {p.img && (
              <span className="band-shot" aria-hidden="true">
                <img src={imgSrc(p.img) || ''} alt="" loading="lazy" decoding="async" />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
