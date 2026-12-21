'use client';

import React, { Suspense, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useEdition } from './Edition';
import { LANGS } from '@/lib/i18n';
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

/* Only these three pages run a river, so only they have an index to open. */
const RIVER_PATHS = new Set(['/', '/stories', '/opinions']);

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

/* The index door stands left of the mark in the top bar. It still opens only on the
   three pages that run a river, so it stays behind the Suspense line with the links. */
function SectionsDoor() {
  const { ui } = useEdition();
  const pathname = usePathname();
  if (!RIVER_PATHS.has(pathname || '')) return null;
  return (
    <button
      className="menu-door"
      type="button"
      aria-controls="riverDrawer"
      onClick={() => window.dispatchEvent(new CustomEvent('news247:drawer'))}
    >
      <span data-ne="खण्डहरू">{ui('Sections')}</span>
    </button>
  );
}

export function Masthead() {
  const { lang, ui, setLang, theme, setTheme, toast, pairLinks } = useEdition();
  const [open, setOpen] = useState(false);

  return (
    <div className="masthead">
      <div className="wrap masthead-in">
        <Suspense fallback={null}>
          <SectionsDoor />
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
