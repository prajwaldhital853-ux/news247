'use client';

import React, { useCallback, useEffect, useState } from 'react';

/* Google's Website Translator opens the site in the language the reader picks and keeps
   that choice in the googtrans cookie, which Google's script itself reads on the next page.
   The card opens by itself on arrival (once per session if the reader closes it), lives
   only in the reader layout so /admin never sees it, and never blocks first paint. */

const HIDE_KEY = 'news247.translate.closed';
const SCRIPT_ID = 'news247-gt-script';
const HOLDER_ID = 'news247-gt-holder';
const GLOBAL_CB = '__news247TranslateReady';

const LANGS: { code: string; label: string; native: string }[] = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'ne', label: 'Nepali', native: 'नेपाली' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
];

declare global {
  interface Window {
    google?: {
      translate?: {
        TranslateElement: new (opts: Record<string, unknown>, el: string | Element) => unknown;
      };
    };
    [GLOBAL_CB]?: () => void;
  }
}

function cookieDomain(): string | null {
  const host = window.location.hostname;
  if (host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
  const parts = host.split('.');
  return parts.length > 2 ? `.${parts.slice(-2).join('.')}` : `.${host}`;
}

function setGoogtrans(target: string | null) {
  const domain = cookieDomain();
  if (target === null) {
    const gone = 'expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax';
    document.cookie = `googtrans=; ${gone}`;
    if (domain) document.cookie = `googtrans=; ${gone}; domain=${domain}`;
    return;
  }
  const val = `/en/${target}`;
  document.cookie = `googtrans=${val}; path=/; SameSite=Lax`;
  if (domain) document.cookie = `googtrans=${val}; path=/; domain=${domain}; SameSite=Lax`;
}

function currentTarget(): string {
  const m = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (!m) return 'en';
  const parts = decodeURIComponent(m[1]).split('/');
  return parts[2] || 'en';
}

function ensureGoogleScript() {
  if (window.google?.translate?.TranslateElement) {
    mountWidget();
    return;
  }
  (window as unknown as Record<string, unknown>)[GLOBAL_CB] = () => {
    mountWidget();
  };
  if (!document.getElementById(SCRIPT_ID)) {
    const s = document.createElement('script');
    s.id = SCRIPT_ID;
    s.async = true;
    s.src = 'https://translate.google.com/translate_a/element.js?cb=' + GLOBAL_CB;
    document.body.appendChild(s);
  }
}

function mountWidget() {
  const host = document.getElementById(HOLDER_ID);
  if (!host || host.dataset.ready === '1' || !window.google?.translate?.TranslateElement) return;
  host.dataset.ready = '1';
  new window.google.translate.TranslateElement(
    { pageLanguage: 'en', autoDisplay: false, multilanguagePage: true },
    host,
  );
}

export function TranslatePrompt() {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState('en');
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const active = currentTarget();
    setLang(active);
    ensureGoogleScript();
    try {
      if (sessionStorage.getItem(HIDE_KEY) !== '1') {
        const t = window.setTimeout(() => setOpen(true), 350);
        return () => window.clearTimeout(t);
      }
    } catch {
      setOpen(true);
    }
  }, []);

  const close = useCallback(() => {
    setClosing(true);
    try { sessionStorage.setItem(HIDE_KEY, '1'); } catch {}
    window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 180);
  }, []);

  const choose = (code: string) => {
    setLang(code);
    if (code === 'en') {
      if (currentTarget() === 'en') return;
      setGoogtrans(null);
    } else {
      setGoogtrans(code);
    }
    window.location.reload();
  };

  return (
    <>
      <div
        id={HOLDER_ID}
        aria-hidden="true"
        style={{ position: 'fixed', left: '-9999px', top: 0, width: 1, height: 1, overflow: 'hidden' }}
      />
      {open && (
        <aside className={`gt-card${closing ? ' is-closing' : ''}`} aria-label="Translate this page">
          <div className="gt-head">
            <span className="gt-kicker">Translate page</span>
            <button type="button" className="gt-close" aria-label="Close translator" title="Close translator" onClick={close}>
              ×
            </button>
          </div>
          <p className="gt-sub">Read News247 in your language. Powered by Google Translate.</p>
          <div className="gt-langs" role="group" aria-label="Choose a language">
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                className={`gt-lang${lang === l.code ? ' is-on' : ''}`}
                aria-pressed={lang === l.code}
                onClick={() => choose(l.code)}
              >
                {l.native}
              </button>
            ))}
          </div>
          <p className="gt-fine">Machine translation. The original text stands where a phrase looks off.</p>
        </aside>
      )}
      {!open && (
        <button type="button" className="gt-reopen" onClick={() => setOpen(true)} title="Translate this page">
          {lang !== 'en' ? lang.toUpperCase() : 'Translate'}
        </button>
      )}
    </>
  );
}
