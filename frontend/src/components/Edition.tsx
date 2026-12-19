'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Lang, TABLES, THOUSAND, fmtViews as fmtViewsFn, locDate as locDateFn, locNum as locNumFn, tr as trFn, txt as txtFn, ui as uiFn } from '@/lib/i18n';
import { LANG_KEY, THEME_KEY } from '@/lib/store';

interface EditionCtx {
  lang: Lang;
  theme: 'light' | 'dark';
  setLang: (l: Lang) => void;
  setTheme: (t: 'light' | 'dark') => void;
  /* The piece on screen may be filed in another edition; when it is, the language
     picker opens that story instead of leaving the reader at the top (1.1). */
  pairLinks: Record<string, string>;
  setPairLinks: (m: Record<string, string>) => void;
  ui: (s: string) => string;
  tr: (s: string) => string;
  txt: (item: { title: string; dek: string; title_card?: string; title_ne?: string; dek_ne?: string }) => { title: string; dek: string };
  locNum: (n: number | string) => string;
  locDate: (when: string) => string;
  fmtViews: (n: number) => string;
  nl: () => string;
  toast: (text: string) => void;
  refreshKey: number;
}

const Ctx = createContext<EditionCtx | null>(null);

export function useEdition(): EditionCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useEdition outside EditionProvider');
  return ctx;
}

/* The static pages carry hundreds of filed sentences. Tagging every one of them by hand in
   the markup would be the same dictionary written twice, so one pass per edition matches a
   text node against the table by its filed wording. Advertisers' copy, and any paragraph the
   author filed as a language pair, is left alone. */
const FILED = new WeakMap<Node, string>();
/* The English behind a data-ne pair, kept off the DOM so React never sees attributes it
   did not render. */
const EN_TEXT = new WeakMap<HTMLElement, string>();
const EN_PH = new WeakMap<HTMLElement, string>();

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/* React renders chrome in the live edition before this pass ever sees a freshly mounted
   page, so a node may already carry its translated text. The reverse tables give back the
   filed English it was rendered from, which is what the restore pass needs later. */
const TR_KEYS = new Set<string>();
const REV: Partial<Record<Lang, Map<string, string>>> = {};
for (const [code, table] of Object.entries(TABLES)) {
  const rev = new Map<string, string>();
  if (table) {
    for (const [k, v] of Object.entries(table)) {
      TR_KEYS.add(k);
      if (!rev.has(norm(v))) rev.set(norm(v), k);
    }
  }
  REV[code as Lang] = rev;
}

function runFilePass(lang: Lang) {
  if (typeof window === 'undefined') return;
  /* The desk carries its own chrome and its own pairs; the reader's pass has no business there. */
  if (location.hostname.startsWith('admin.') || location.pathname.startsWith('/admin')) return;
  const root = document.querySelector('main');
  if (!root) return;

  const walk = (node: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const host = child.parentElement;
        if (!host || host.closest('[data-lang], .creative, script, style')) return;
        if (lang === 'ne' && host.closest('[data-ne]')) return;
        if (!FILED.has(child)) {
          const raw = child.textContent || '';
          const key = norm(raw);
          let en: string | null = null;
          if (lang !== 'en') {
            const hit = REV[lang] && REV[lang]!.get(key);
            if (hit !== undefined) en = hit;
          }
          if (en === null && (TR_KEYS.has(key) || locFig(lang, key))) en = raw;
          if (en === null) return;
          FILED.set(child, en);
        }
        const filed = FILED.get(child) || '';
        if (lang === 'en') {
          if (child.textContent !== filed) child.textContent = filed;
          return;
        }
        const word = trFn(lang, norm(filed));
        const fig = locFig(lang, norm(filed));
        if (word === norm(filed) && !fig) return;
        /* The gap a node arrived with is what keeps two swapped neighbours from running
           together, so the spacing is measured once and put back around the new text. */
        const gaps = /^\s*/.exec(filed)![0];
        const tail = /\s*$/.exec(filed)![0];
        child.textContent = gaps + (word !== norm(filed) ? word : fig) + tail;
        host.setAttribute('lang', lang);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child);
      }
    });
  };
  walk(root);

  document.querySelectorAll<HTMLElement>('[data-ne]').forEach((el) => {
    if (!EN_TEXT.has(el)) EN_TEXT.set(el, el.getAttribute('data-en') || el.textContent || '');
    el.textContent = lang === 'ne' ? (el.getAttribute('data-ne') || '') : (EN_TEXT.get(el) || '');
  });
  document.querySelectorAll<HTMLElement>('[data-ne-ph]').forEach((el) => {
    if (!EN_PH.has(el)) EN_PH.set(el, el.getAttribute('data-en-ph') || el.getAttribute('placeholder') || '');
    el.setAttribute('placeholder', lang === 'ne' ? (el.getAttribute('data-ne-ph') || '') : (EN_PH.get(el) || ''));
  });
  document.querySelectorAll<HTMLElement>('[data-pair] [data-lang]').forEach((el) => {
    el.hidden = el.getAttribute('data-lang') !== (lang === 'ne' ? 'ne' : 'en');
  });
}

/* Mounted from the route template, which remounts on every navigation, so the pass runs
   after each page's tree has hydrated and after every client-side route change. */
export function FilePass() {
  const { lang, refreshKey } = useEdition();
  useEffect(() => {
    runFilePass(lang);
  }, [lang, refreshKey]);
  return null;
}

export function EditionProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  const [theme, setThemeState] = useState<'light' | 'dark'>('light');
  const [refreshKey, setRefreshKey] = useState(0);
  const [pairLinks, setPairLinksState] = useState<Record<string, string>>({});
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setPairLinks = useCallback((m: Record<string, string>) => {
    setPairLinksState((prev) => (prev === m || (Object.keys(prev).length === 0 && Object.keys(m).length === 0) ? prev : m));
  }, []);

  useEffect(() => {
    try {
      const t = localStorage.getItem(THEME_KEY);
      setThemeState(t === 'dark' ? 'dark' : 'light');
      const l = localStorage.getItem(LANG_KEY);
      if (l === 'ne' || l === 'hi' || l === 'ur') setLangState(l as Lang);
    } catch {}
  }, []);

  const applyDoc = useCallback((l: Lang, t: 'light' | 'dark') => {
    const root = document.documentElement;
    root.setAttribute('data-theme', t);
    (['en', 'ne', 'hi', 'ur'] as Lang[]).forEach((code) => root.classList.remove(`lang-${code}`));
    root.classList.add(`lang-${l}`);
    root.lang = l;
    root.dir = l === 'ur' ? 'rtl' : 'ltr';
  }, []);

  useEffect(() => {
    applyDoc(lang, theme);
    setRefreshKey((k) => k + 1);
  }, [lang, theme, applyDoc]);

  const setLang = useCallback((l: Lang) => {
    try { localStorage.setItem(LANG_KEY, l); } catch {}
    setLangState(l);
  }, []);

  const setTheme = useCallback((t: 'light' | 'dark') => {
    try { localStorage.setItem(THEME_KEY, t); } catch {}
    setThemeState(t);
  }, []);

  const toast = useCallback((text: string) => {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('is-on');
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => el!.classList.remove('is-on'), 3200);
  }, []);

  const value = useMemo<EditionCtx>(() => ({
    lang,
    theme,
    setLang,
    setTheme,
    pairLinks,
    setPairLinks,
    ui: (s) => uiFn(lang, s),
    tr: (s) => trFn(lang, s),
    txt: (item) => txtFn(lang, item),
    locNum: (n) => locNumFn(lang, n),
    locDate: (when) => locDateFn(lang, when),
    fmtViews: (n) => fmtViewsFn(lang, n),
    nl: () => (lang === 'en' ? '' : ` lang="${lang}"`),
    toast,
    refreshKey,
  }), [lang, theme, setLang, setTheme, pairLinks, setPairLinks, toast, refreshKey]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* A bare figure gets its own pass: month tallies, view counts and read-time live in dozens of
   small nodes, and tagging each one would bury the copy under bookkeeping. */
function locFig(lang: Lang, s: string): string | null {
  if (lang === 'en') return null;
  if (/^\d{1,2} [A-Za-z]{3,9} \d{4}$/.test(s)) return locDateFn(lang, s);
  if (/^\d[\d.,]*$/.test(s)) return locNumFn(lang, s);
  if (/^\d[\d.,]*k$/.test(s)) return `${locNumFn(lang, s.slice(0, -1))} ${THOUSAND[lang]}`;
  if (/^\d[\d.,]*x$/i.test(s)) return locNumFn(lang, s);
  return null;
}
