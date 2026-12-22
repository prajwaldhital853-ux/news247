'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { useEdition } from './Edition';
import { LANGS, HOME_TAGS } from '@/lib/i18n';
import { apiUrl } from '@/lib/config';
import { useMenu } from './home';

/* Kept off the tab row on purpose: these are desk doors, not sections a reader browses. */
export const EXTRA: [string, string][] = [
  ['/write', 'Write for us'],
  ['/advertise', 'Advertise'],
];

export const LINKS: [string, string][] = [
  ['/', 'Home'],
  ['/stories', 'All stories'],
  ['/opinions', 'Opinion'],
  ['/archive', 'Archive'],
  ['/saved', 'Saved'],
  ['/about', 'About'],
];

/* Only these three pages carry a river the reader is already scrolling, so only they can
   take an index pick without a page change. Everywhere else the pick opens the all-stories
   river already standing in that section. */
const RIVER_PATHS = new Set(['/', '/stories', '/opinions']);

/* The desk's section index, read once per page and shared by the river and the index door. */
export interface SubjectsIndex {
  newsSubs?: string[];
  doors?: { key: string; label: string; labelNe: string; group: string }[];
}

let subjectsRead: Promise<SubjectsIndex | null> | null = null;

export function subjectsIndex(): Promise<SubjectsIndex | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!subjectsRead) {
    subjectsRead = fetch(apiUrl('/api/subjects/'))
      .then((r) => (r.ok ? (r.json() as Promise<SubjectsIndex>) : null))
      .catch(() => null);
  }
  return subjectsRead;
}

type Ui = (s: string) => string;

/* The filed mark, drawn rather than photographed: the ink parts take the page's own colour
   so the wordmark survives the dark theme, and the red is the brand red of the artwork. */
const BRAND = '#bf2b37';

function Logo() {
  return (
    <span className="logo" role="img" aria-label="News247">
      <svg className="logo-glyph" viewBox="0 0 264 246" aria-hidden="true" focusable="false">
        <g fill="none" stroke={BRAND} strokeLinecap="round">
          <rect x="13" y="71" width="178" height="166" rx="26" strokeWidth="15" />
          <path d="M196 45a21 21 0 0 1 21 21" strokeWidth="11" />
          <path d="M196 25a41 41 0 0 1 41 41" strokeWidth="11" />
          <path d="M196 5a61 61 0 0 1 61 61" strokeWidth="11" />
        </g>
        <text
          x="102"
          y="225"
          fontSize="190"
          fontFamily="'Times New Roman', Times, Georgia, serif"
          fontWeight="700"
          fill={BRAND}
          textAnchor="middle"
        >
          N
        </text>
      </svg>
      <span className="logo-w">
        <span className="logo-w-a">ews-</span>
        <span className="logo-w-b">24</span>
        <span className="logo-w-c">.today</span>
      </span>
    </span>
  );
}

function NavList({ ui, pathname }: { ui: Ui; pathname: string | null }) {
  /* The desk's own menu once the register has a door for it, the filed row until then. */
  const doors = useMenu('main', LINKS);
  return (
    <>
      {doors.map(([href, label]) => {
        const on = pathname === href;
        return (
          <a key={href} href={href} className={on ? 'is-on' : undefined} aria-current={on ? 'page' : undefined}>
            {ui(label)}
          </a>
        );
      })}
      {EXTRA.map(([href, label]) => (
        <a key={href} href={href}>{ui(label)}</a>
      ))}
    </>
  );
}

/* usePathname only exists at runtime, so it lives behind a Suspense line: the row
   prerenders without the mark and the highlighted version streams into the same shape. */
function ActiveLinks() {
  const { ui } = useEdition();
  const pathname = usePathname();
  return <NavList ui={ui} pathname={pathname} />;
}

function PlainLinks() {
  const { ui } = useEdition();
  return <NavList ui={ui} pathname={null} />;
}

/* The index door stands left of the mark in the top bar, and the index itself belongs to
   the bar rather than to the river: it opens on every page, not only the three that run
   one. The panel is portalled to the body so it keeps the stacking order it had there. */
function Sections() {
  const { ui } = useEdition();
  const pathname = usePathname();
  const navDoors = useMenu('main', LINKS);
  const [idx, setIdx] = useState<SubjectsIndex | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('');
  const [mounted, setMounted] = useState(false);
  const onRiver = RIVER_PATHS.has(pathname || '');

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let live = true;
    void subjectsIndex().then((d) => { if (live) setIdx(d); });
    return () => { live = false; };
  }, []);

  /* A page that arrives filtered is already standing in that section, so the index
     opens lit there rather than showing nothing chosen. */
  useEffect(() => {
    setActive(new URLSearchParams(window.location.search).get('tag') || '');
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const held = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = held;
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  /* The desk's index once the API has one, the filed row until then. */
  const index: [string, string, string?][] = idx?.doors?.length
    ? idx.doors.map((d) => [d.key, d.label, d.labelNe] as [string, string, string])
    : HOME_TAGS;
  const subs = idx?.newsSubs || [];

  const pick = (tag: string) => {
    setActive(tag);
    setOpen(false);
    if (onRiver) window.dispatchEvent(new CustomEvent('news247:tag', { detail: tag }));
    else window.location.href = `/stories?tag=${encodeURIComponent(tag)}`;
  };

  const door = (tag: string, label: string, ne?: string) => (
    <button
      key={tag}
      className={`door${active === tag ? ' is-on' : ''}`}
      type="button"
      onClick={() => pick(tag)}
    >
      <span data-ne={ne} data-en={label}>{ui(label)}</span>
    </button>
  );

  return (
    <>
      <button
        className="menu-door"
        type="button"
        aria-expanded={open ? 'true' : 'false'}
        aria-controls="riverDrawer"
        onClick={() => setOpen((o) => !o)}
      >
        <span data-ne="खण्डहरू">{ui('Sections')}</span>
      </button>
      {mounted && createPortal(
        <>
          {open && (
            <button
              className="drawer-scrim"
              type="button"
              aria-label={ui('Close the index')}
              onClick={() => setOpen(false)}
            />
          )}
          <div
            className={`drawer${open ? ' is-open' : ''}`}
            id="riverDrawer"
            role="dialog"
            aria-modal="true"
            aria-label={ui('What to read')}
          >
            <p className="drawer-k" data-ne="के पढ्ने">{ui('What to read')}</p>
            {index.map(([tag, label, ne]) => door(tag, label, ne))}
            {subs.map((s) => door(`sub:${s}`, s))}
            {/* The rest of the paper, same size as the sections, so the index reads as one
                list instead of a short one with a tail of smaller words (11). */}
            {[...navDoors, ...EXTRA].map(([href, label]) => (
              <a key={href} className="door" href={href} onClick={() => setOpen(false)}>
                <span>{ui(label)}</span>
              </a>
            ))}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}

export function Masthead() {
  const { lang, ui, setLang, theme, setTheme, toast, pairLinks } = useEdition();
  const [open, setOpen] = useState(false);

  return (
    <div className="masthead">
      <div className="wrap masthead-in">
        <Suspense fallback={null}>
          <Sections />
        </Suspense>
        <a className="mark" href="/" aria-label="News247 home"><Logo /></a>
        <form className="quicksearch" action="/search" role="search">
          <input type="search" name="q" aria-label={ui('Search')} placeholder={ui('Search articles, authors, subjects')} />
          <button type="submit" className="btn btn--sm">{ui('Go')}</button>
        </form>
        <div className="bar-tools">
          <label className="lang-pick">
            <span className="vh">{ui('Language')}</span>
            <select
              className="lang-sel"
              value={lang}
              onChange={(e) => {
                const target = e.target.value;
                setLang(target as typeof lang);
                /* A piece filed in another edition is its own door: the picker opens that
                   story rather than leaving the reader on words in the wrong tongue. */
                const href = pairLinks[target];
                if (href) {
                  toast(ui('Opening this story in the other edition.'));
                  window.location.href = href;
                  return;
                }
                toast(ui('Language switched. The language a piece was written in is the one that stands.'));
              }}
            >
              {LANGS.map(([code, name]) => (
                <option key={code} value={code}>{name}</option>
              ))}
            </select>
          </label>
          <button
            className="theme-btn"
            type="button"
            aria-pressed={theme === 'dark' ? 'true' : 'false'}
            title={ui(theme === 'dark' ? 'Switch to the light page' : 'Switch to the dark page')}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            <i></i><span>{ui(theme === 'dark' ? 'Light' : 'Dark')}</span>
          </button>
        </div>
        <button className="menu-btn" aria-expanded={open ? 'true' : 'false'} aria-controls="links" onClick={() => setOpen(!open)}>
          {ui('Menu')}
        </button>
      </div>
      <nav className={`links${open ? ' is-open' : ''}`} id="links">
        <Suspense fallback={<PlainLinks />}>
          <ActiveLinks />
        </Suspense>
      </nav>
    </div>
  );
}
