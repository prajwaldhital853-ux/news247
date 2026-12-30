'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LANG_CODES, Lang, RTL_LANGS, TABLES, THOUSAND, fmtViews as fmtViewsFn, locDate as locDateFn, locNum as locNumFn, tr as trFn, txt as txtFn, ui as uiFn } from '@/lib/i18n';
import { LANG_KEY, THEME_KEY } from '@/lib/store';

interface EditionCtx {
  lang: Lang;
  theme: 'light' | 'dark';
  setLang: (l: Lang) => void;
  setTheme: (t: 'light' | 'dark') => void;
  ui: (s: string) => string;
  tr: (s: string) => string;
  txt: (item: { title: string; dek: string; title_card?: string; title_ne?: string; dek_ne?: string }) => { title: string; dek: string };
  locNum: (n: number | string) => string;
  locDate: (when: string) => string;
  fmtViews: (n: number) => string;
  nl: () => string;
  toast: (text: string) => void;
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
        if (!host || host.closest('[data-lang], [data-ne], .creative, .adslot, .latin, .no-tr, script, style')) return;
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
          const cur = host.getAttribute('lang');
          if (cur && cur !== 'en' && (LANG_CODES as string[]).includes(cur)) host.removeAttribute('lang');
          return;
        }
        const core = norm(filed);
        const word = trFn(lang, core);
        const fig = locFig(lang, core);
        const body = word !== core ? word : (fig !== null && fig !== core ? fig : null);
        /* The gap a node arrived with is what keeps two swapped neighbours from running
           together, so the spacing is measured once and put back around the new text. */
        const gaps = /^\s*/.exec(filed)![0];
        const tail = /\s*$/.exec(filed)![0];
        const next = gaps + (body !== null ? body : core) + tail;
        if (child.textContent !== next) child.textContent = next;
        if (body !== null) host.setAttribute('lang', lang);
        else {
          const cur = host.getAttribute('lang');
          if (cur && cur !== 'en' && (LANG_CODES as string[]).includes(cur)) host.removeAttribute('lang');
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child);
      }
    });
  };
  walk(root);

  document.querySelectorAll<HTMLElement>('[data-ne]').forEach((el) => {
    if (!EN_TEXT.has(el)) EN_TEXT.set(el, el.getAttribute('data-en') || el.textContent || '');
    const en = EN_TEXT.get(el) || '';
    if (lang === 'ne') {
      el.textContent = el.getAttribute('data-ne') || '';
      if (el.textContent) el.setAttribute('lang', 'ne');
      return;
    }
    if (lang === 'en') {
      el.textContent = en;
      el.removeAttribute('lang');
      return;
    }
    const word = trFn(lang, norm(en));
    const fig = locFig(lang, norm(en));
    if (word !== norm(en) || (fig !== null && fig !== norm(en))) {
      el.textContent = word !== norm(en) ? word : fig!;
      el.setAttribute('lang', lang);
    } else {
      el.textContent = en;
      el.removeAttribute('lang');
    }
  });
  document.querySelectorAll<HTMLElement>('[data-ne-ph]').forEach((el) => {
    if (!EN_PH.has(el)) EN_PH.set(el, el.getAttribute('data-en-ph') || el.getAttribute('placeholder') || '');
    const en = EN_PH.get(el) || '';
    const ph = lang === 'ne' ? (el.getAttribute('data-ne-ph') || '') : lang === 'en' ? en : trFn(lang, norm(en));
    el.setAttribute('placeholder', ph && ph !== norm(en) ? ph : (lang === 'ne' ? en : ph || en));
  });
  document.querySelectorAll<HTMLElement>('[data-pair]').forEach((box) => {
    const useNe = lang === 'ne' && Array.from(box.querySelectorAll<HTMLElement>('[data-lang="ne"]')).some((el) => norm(el.textContent || '') !== '');
    box.querySelectorAll<HTMLElement>('[data-lang]').forEach((el) => {
      el.hidden = el.getAttribute('data-lang') !== (useNe ? 'ne' : 'en');
    });
  });
}

/* Mounted from the route template, which remounts on every navigation, so the pass runs
   after each page's tree has hydrated and after every client-side route change. */
export function FilePass() {
  const { lang } = useEdition();
  useEffect(() => {
    runFilePass(lang);
  }, [lang]);
  return null;
}

export function EditionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const onDesk = pathname.startsWith('/admin');
  const [lang, setLangState] = useState<Lang>('en');
  const [theme, setThemeState] = useState<'light' | 'dark'>('light');
  const effLang: Lang = onDesk ? 'en' : lang;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const t = localStorage.getItem(THEME_KEY);
      setThemeState(t === 'dark' ? 'dark' : 'light');
      if (!window.location.pathname.startsWith('/admin')) {
        const l = localStorage.getItem(LANG_KEY);
        if (l && (LANG_CODES as string[]).includes(l) && l !== 'en') setLangState(l as Lang);
      }
    } catch {}
  }, []);

  const applyDoc = useCallback((l: Lang, t: 'light' | 'dark') => {
    const root = document.documentElement;
    root.setAttribute('data-theme', t);
    LANG_CODES.forEach((code) => root.classList.remove(`lang-${code}`));
    root.classList.add(`lang-${l}`);
    root.lang = l;
    root.dir = RTL_LANGS.has(l) ? 'rtl' : 'ltr';
  }, []);

  useEffect(() => {
    applyDoc(effLang, theme);
  }, [effLang, theme, applyDoc]);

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
    lang: effLang,
    theme,
    setLang,
    setTheme,
    ui: (s) => uiFn(effLang, s),
    tr: (s) => trFn(effLang, s),
    txt: (item) => txtFn(effLang, item),
    locNum: (n) => locNumFn(effLang, n),
    locDate: (when) => locDateFn(effLang, when),
    fmtViews: (n) => fmtViewsFn(effLang, n),
    nl: () => (effLang === 'en' ? '' : ` lang="${effLang}"`),
    toast,
  }), [effLang, theme, setLang, setTheme, toast]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* A bare figure gets its own pass: month tallies, view counts and read-time live in dozens of
   small nodes, and tagging each one would bury the copy under bookkeeping. */
function locFig(lang: Lang, s: string): string | null {
  if (lang === 'en') return null;
  if (/^\d{1,2} [A-Za-z]{3,9} \d{4}$/.test(s)) return locDateFn(lang, s);
  if (/^\d[\d.,]*$/.test(s)) return locNumFn(lang, s);
  if (/^\d[\d.,]*k$/.test(s)) return `${locNumFn(lang, s.slice(0, -1))}${lang === 'zh' ? '' : ' '}${THOUSAND[lang]}`;
  if (/^\d[\d.,]*x$/i.test(s)) return locNumFn(lang, s);
  return null;
}
