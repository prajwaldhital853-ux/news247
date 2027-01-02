'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, PieceDetail, RiverResponse, adsSlots, apiUrl, imgSrc } from '@/lib/config';
import { AFFAIRS, pieceLabelText } from '@/lib/i18n';
import { isSaved, letterPrefs, saveLetterPrefs, toggleSave } from '@/lib/store';
import { AuthorLine, PlainCard } from './pieces';
import { AdBand, AdTall } from './aside';
import { subjectsIndex } from './Masthead';

function lazyImgs(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    let next = tag;
    if (!/\bloading\s*=/i.test(next)) next = next.replace(/<img\b/i, '<img loading="lazy"');
    if (!/\bdecoding\s*=/i.test(next)) next = next.replace(/<img\b/i, '<img decoding="async"');
    return next;
  });
}

/* The body arrives as one filed text. Paragraphs are separated by blank lines; a block
   that still carries single line breaks was filed one paragraph per line. */
function bodyParas(body: string): string[] {
  const paras: string[] = [];
  for (const chunk of body.split(/\r?\n\s*\r?\n/)) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    if (trimmed.indexOf('\n') !== -1) {
      for (const line of trimmed.split(/\r?\n/)) {
        const one = line.trim();
        if (one) paras.push(one);
      }
    } else {
      paras.push(trimmed);
    }
  }
  return paras;
}

/* Rich bodies are one HTML string; this returns its top-level blocks so the page can
   lay an ad band between runs of paragraphs — never inside a quote or a list. */
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'source', 'track', 'wbr']);

function splitBlocks(html: string): string[] {
  const blocks: string[] = [];
  let depth = 0;
  let start = 0;
  const tagRe = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html))) {
    const closing = m[1] === '/';
    const selfClose = !closing && (m[0].endsWith('/>') || VOID_TAGS.has(m[2].toLowerCase()));
    if (closing) {
      depth = Math.max(0, depth - 1);
    } else if (!selfClose) {
      depth += 1;
    }
    if (depth === 0 && (closing || selfClose)) {
      blocks.push(html.slice(start, tagRe.lastIndex));
      start = tagRe.lastIndex;
    }
  }
  if (start < html.length) blocks.push(html.slice(start));
  return blocks;
}

function runsOf(blocks: string[], every: number): string[] {
  const runs: string[] = [];
  for (let i = 0; i < blocks.length; i += every) {
    runs.push(blocks.slice(i, i + every).join(''));
  }
  return runs;
}

function chunkList<T>(rows: T[], every: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += every) out.push(rows.slice(i, i + every));
  return out;
}

/* The subjects a reader may ask the letter for. These are the marks a piece carries, not the
   one door the rail offers, because a reader picks a subject by its own name. */
const LETTER_LANGS: { code: string; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'ne', name: 'नेपाली' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'zh', name: '中文' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'ru', name: 'Русский' },
];

export function LetterLine() {
  const { ui, lang, toast } = useEdition();
  const [subjects, setSubjects] = useState<string[]>(AFFAIRS);
  const [prefs, setPrefs] = useState<string[]>(() => letterPrefs([]));
  const [email, setEmail] = useState('');
  const [letLang, setLetLang] = useState<string>(
    () => (LETTER_LANGS.some((l) => l.code === lang) ? lang : 'en'),
  );

  useEffect(() => {
    let on = true;
    void subjectsIndex().then((d) => {
      if (on && d && Array.isArray(d.letterSubjects) && d.letterSubjects.length) setSubjects(d.letterSubjects);
    });
    return () => { on = false; };
  }, []);

  const toggle = (name: string) => {
    const at = prefs.indexOf(name);
    const list = prefs.slice();
    if (at === -1) list.push(name);
    else list.splice(at, 1);
    setPrefs(list);
    saveLetterPrefs(list);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const picked = prefs.filter((s) => subjects.indexOf(s) !== -1);
    if (picked.length === 0) {
      toast(ui('Tick at least one subject first.'));
      return;
    }
    try {
      const res = await fetch(apiUrl('/api/letter/subscribe/'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, subjects: picked, lang: letLang }),
      });
      if (!res.ok) throw new Error();
      const d = await res.json().catch(() => ({}));
      setEmail('');
      toast(d.confirmed ? ui('Your letter subjects are updated.') : ui('Check your inbox. Confirm once and only the subjects you ticked will arrive.'));
      return;
    } catch {
      toast(ui('The letter could not be reached. Try again.'));
      return;
    }
  };

  return (
    <form className="news-signup" onSubmit={submit}>
      <h5>{ui('The article letter')}</h5>
      <p>{ui('Tick the subjects you want. Only those pieces reach your inbox, free, and you can leave at any time.')}</p>
      <div className="signup-row">
        <select
          className="input"
          aria-label={ui('Letter language')}
          value={letLang}
          onChange={(e) => setLetLang(e.target.value)}
        >
          {LETTER_LANGS.map((l) => (
            <option key={l.code} value={l.code}>{l.name}</option>
          ))}
        </select>
      </div>
      <p>{ui('Letters arrive in the language you pick. If no approved translation exists yet, the desk sends the English original.')}</p>
      <div className="pref-row" role="group" aria-label={ui('Subjects')}>
        {subjects.map((s) => {
          const on = prefs.indexOf(s) !== -1;
          return (
            <label key={s} className={`pref${on ? ' is-on' : ''}`}>
              <input type="checkbox" checked={on} onChange={() => toggle(s)} />
              <span lang={lang === 'en' ? undefined : lang}>{ui(s)}</span>
            </label>
          );
        })}
      </div>
      <div className="signup-row">
        <input
          className="input"
          type="email"
          required
          placeholder="you@example.com"
          aria-label="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="btn btn--accent" type="submit">{ui('Send me')}</button>
      </div>
    </form>
  );
}

interface AutoText { title: string; dek: string; body: string; lang: string }
interface TrLookup { text: AutoText | null; status: string | null; stale: boolean }

const autoTextCache = new Map<string, TrLookup>();

export function ReadPage({ piece, preview = false }: { piece: PieceDetail; preview?: boolean }) {
  const { ui, lang, locDate, locNum, fmtViews, toast } = useEdition();
  const isNews = piece.kind === 'news';
  const src = imgSrc(piece.img);
  const [badImg, setBadImg] = useState<string | null>(null);
  const langAttr = lang === 'en' ? undefined : lang;

  const sourceLang = (piece.lang || 'en') as string;
  const [lookup, setLookup] = useState<TrLookup>({ text: null, status: null, stale: false });
  const [trBusy, setTrBusy] = useState(false);
  const [origFor, setOrigFor] = useState<string | null>(null);
  const langKey = `${piece.slug}:${lang}`;
  useEffect(() => {
    if (preview) {
      setLookup({ text: null, status: null, stale: false });
      setTrBusy(false);
      return;
    }
    if (lang === sourceLang) {
      setLookup({ text: null, status: null, stale: false });
      setTrBusy(false);
      return;
    }
    const key = `${piece.slug}:${lang}`;
    const hit = autoTextCache.get(key);
    if (hit) { setLookup(hit); setTrBusy(false); return; }
    let on = true;
    setTrBusy(true);
    setLookup({ text: null, status: null, stale: false });
    fetch(apiUrl(`/api/pieces/${encodeURIComponent(piece.slug)}/translate/?lang=${encodeURIComponent(lang)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!on) return;
        const next: TrLookup = d && d.title && (d.translated || d.human)
          ? { text: { title: d.title, dek: d.dek || '', body: d.body || '', lang }, status: d.status || (d.human ? 'published' : null), stale: false }
          : { text: null, status: d && d.status ? d.status : null, stale: !!(d && d.stale) };
        autoTextCache.set(key, next);
        setLookup(next);
        setTrBusy(false);
      })
      .catch(() => { if (on) { setLookup({ text: null, status: null, stale: false }); setTrBusy(false); } });
    return () => { on = false; };
  }, [lang, piece.slug, sourceLang, preview]);

  /* 5.10: one language across headline, standfirst and body. An unapproved or stale
     translation never mixes with original body text; the reader asks for the original. */
  const activeTr = lookup.text && lookup.text.lang === lang ? lookup.text : null;
  const showOriginal = origFor === langKey;
  const showTr = lang !== sourceLang && !showOriginal && !!activeTr;
  const unavailable = lang !== sourceLang && !showOriginal && !trBusy && !activeTr;
  const bodyShown = lang === sourceLang || showOriginal || showTr;
  const viewLang = showTr ? lang : sourceLang;
  const viewBody = showTr && activeTr ? activeTr.body : piece.body;
  const viewTitle = showTr && activeTr ? activeTr.title : piece.title;
  const viewDek = showTr && activeTr ? activeTr.dek : piece.dek;
  const textLang = viewLang;
  const paras = bodyParas(viewBody);
  /* A body filed with the desk editor carries real markup; anything older is one
     plain text and keeps the blank-line paragraph split it was always read with. */
  const rich = /<[a-z][a-z0-9]*[\s/>]/i.test(viewBody || '');

  /* The dateline rides at the head of the lead paragraph, as the desk filed it (1.1). */
  const dateline = piece.place && !showTr ? `${piece.place.toUpperCase()} — ` : '';
  const bodyHtml = lazyImgs(viewBody);
  const richBody = dateline
    ? bodyHtml.replace(/<p(\s[^>]*)?>/, (m) => `${m}<span class="dateline">${dateline}</span>`)
    : bodyHtml;

  /* initShare: the copy and native paths stay on the page, the nets open a share window. */
  const share = (net: string) => {
    const url = window.location.href;
    const text = document.title;
    if (net === 'copy') {
      if (navigator.clipboard) { navigator.clipboard.writeText(url); toast(ui('Link copied.')); }
      else { toast(url); }
      return;
    }
    if (net === 'native') {
      if (navigator.share) { navigator.share({ title: text, url }).catch(() => {}); }
      else { toast(ui('Your browser has no share sheet. Copy the link instead.')); }
      return;
    }
    if (net === 'email') {
      window.location.href = 'mailto:?subject=' + encodeURIComponent(text) + '&body=' + encodeURIComponent(text + '\n\n' + url);
      return;
    }
    const target = net === 'x'
      ? 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url)
      : net === 'fb'
        ? 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url)
        : 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url);
    window.open(target, '_blank', 'noopener');
  };

  const [saved, setSaved] = useState(false);
  useEffect(() => {
    setSaved(isSaved(piece.title));
  }, [piece.title]);
  const onSave = () => {
    /* The list is written in the click, not beside it: the label is re-rendered on every
       language change and must never spend a save. */
    const on = toggleSave(piece.title);
    toast(ui(on ? 'Saved on this device. No account needed.' : 'Removed from your saved list.'));
    setSaved(on);
  };

  /* A news sub-section is the desk's own list, so every door that offers it is built from the
     list rather than written into a page: a sports button added on the desk shows up on the
     reading pages the next time anybody opens one. */
  const [subs, setSubs] = useState<string[]>([]);
  useEffect(() => {
    if (!isNews) return;
    let on = true;
    void subjectsIndex().then((d) => {
      if (on && d) setSubs(d.newsSubs || []);
    });
    return () => { on = false; };
  }, [isNews]);

  /* The rail beside the piece: whatever else the desk carries under the same subject,
     the piece being read left out. A subject with too little under it falls back to the
     river's head, so the rail never sits empty. */
  const [related, setRelated] = useState<Piece[]>([]);
  const [slot3, setSlot3] = useState<AdCreative | null>(null);
  const [inAd, setInAd] = useState<AdCreative | null>(null);
  useEffect(() => {
    if (preview) return;
    let on = true;
    void adsSlots().then((slots) => {
      if (!on) return;
      setSlot3(slots['3'] || null);
      /* The in-piece band is whatever creative the desk filed on an in-piece slot;
         none filed, and the body reads with no break at all (10.1). */
      setInAd(Object.values(slots).find((s) => s.position === 'in_piece') || null);
    });
    return () => { on = false; };
  }, [preview]);
  useEffect(() => {
    if (preview) return;
    let on = true;
    const pool = isNews ? 'news' : 'articles';
    fetch(apiUrl(`/api/pieces/?filter=cat:${encodeURIComponent(piece.subject)}&pool=${pool}`))
      .then((r) => r.json())
      .then((d: RiverResponse) => {
        if (!on) return;
        const rows = (d.items || []).filter((p) => p.slug !== piece.slug);
        if (rows.length >= 3) {
          setRelated(rows.slice(0, 4));
          return;
        }
        return fetch(apiUrl('/api/pieces/?filter=all&page=1'))
          .then((r) => r.json())
          .then((d2: RiverResponse) => {
            if (on) setRelated((d2.items || []).filter((p) => p.slug !== piece.slug).slice(0, 4));
          });
      })
      .catch(() => {});
    return () => { on = false; };
  }, [piece.slug, piece.subject, isNews, preview]);

  /* The body runs in blocks when the desk filed an in-piece band: one band between each
     run of the piece's ads_every blocks, never inside a quote or a list (10.1). A piece
     with no band keeps a single run and its markup stands untouched. */
  const every = !piece.no_ads && piece.ads_enabled !== false && !preview && piece.ads_every > 0 && inAd ? piece.ads_every : 0;
  const adRuns = every ? runsOf(splitBlocks(richBody), every) : [richBody];
  const paraRuns = every ? chunkList(paras, every) : [paras];

  const fontCls = [
    piece.font_family === 'serif' ? 'font-serif' : piece.font_family === 'sans' ? 'font-sans' : '',
    piece.font_size === 'small' ? 'font-small' : piece.font_size === 'large' ? 'font-large' : '',
    piece.headline_size === 'small' ? 'hsize-small' : piece.headline_size === 'large' ? 'hsize-large' : '',
    piece.headline_weight ? `hweight-${piece.headline_weight}` : '',
    piece.body_size === 'small' ? 'bsize-small' : piece.body_size === 'large' ? 'bsize-large' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className="layout layout--2">
      <section className={fontCls ? `read ${fontCls}` : 'read'}>
      <p className="kicker-row">
        {isNews ? (
          <span className="kicker kicker--news">{pieceLabelText(lang, piece)}</span>
        ) : (
          <a className="kicker" href={'/opinions?tag=' + encodeURIComponent('cat:' + piece.subject)}>
            {pieceLabelText(lang, piece)}
          </a>
        )}
        {!isNews && piece.kicker && <span className="chip chip--on">{ui(piece.kicker)}</span>}
        {isNews && (
          <a className="cat" href={'/search?q=' + encodeURIComponent(piece.subject)}>{ui(piece.subject)}</a>
        )}
        {(piece.tags || []).map((t) => (
          t === 'breaking'
            ? (pieceLabelText(lang, piece) === ui('Breaking') || piece.kicker ? null : <span key={t} className="chip chip--breaking">{ui('Breaking')}</span>)
            : <a key={t} className="chip" href={'/search?q=' + encodeURIComponent(t)}>{ui(t)}</a>
        ))}
        {piece.sponsored && <span className="chip chip--sponsored">{ui('Sponsored')}</span>}
      </p>

      <h1 lang={textLang} data-lang={textLang}>{viewTitle}</h1>

      {!isNews && !piece.sponsored && <AuthorLine item={piece} big />}

      {src && badImg !== src && (
        <figure>
          <div className={isNews ? 'shot shot--news' : 'shot'}>
            <img ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setBadImg(src); }} src={src} alt={piece.alt || viewTitle} loading="eager" fetchPriority="high" decoding="async" onError={() => setBadImg(src)} />
          </div>
          {piece.credit && <figcaption className="credit latin">{piece.credit}</figcaption>}
        </figure>
      )}

      <p className="byline">
        {(isNews || piece.sponsored) && piece.author && piece.author_photo && (
          <span className="author-disc" style={{ width: 28, height: 28 }}>
            <img src={imgSrc(piece.author_photo) || ''} alt="" onError={(e) => { const d = e.currentTarget.parentElement; if (d) d.remove(); }} />
          </span>
        )}
        {(isNews || piece.sponsored) && piece.author && <span className="who latin">{piece.author}</span>}
        <span>{locDate(piece.when)}</span>
        {piece.time && <span>{piece.time}</span>}
        {!isNews && piece.mins > 0 && (
          <span>{locNum(piece.mins)} {ui('min read')}</span>
        )}
        {!isNews && <span className="views">{fmtViews(piece.views)} {ui('reads')}</span>}
      </p>

      {viewDek ? <p className="dek" lang={textLang} data-lang={textLang}>{viewDek}</p> : null}

      <div className="toolbar">
        <span className="toolbar-k">{ui('Share')}</span>
        <button className="share-btn" data-share="email" type="button" onClick={() => share('email')}>{ui('Email')}</button>
        <button className="share-btn" data-share="fb" type="button" onClick={() => share('fb')}>Facebook</button>
        <button className="share-btn" data-share="wa" type="button" onClick={() => share('wa')}>WhatsApp</button>
        <button className="share-btn" data-share="x" type="button" onClick={() => share('x')}>X</button>
        <button className="share-btn" data-share="copy" type="button" onClick={() => share('copy')}>{ui('Copy link')}</button>
        <button className="share-btn" data-share="native" type="button" onClick={() => share('native')}>{ui('More')}</button>
        <span className="toolbar-gap"></span>
        <button
          className={saved ? 'share-btn is-on' : 'share-btn'}
          data-save={piece.title}
          type="button"
          onClick={onSave}
        >
          {ui(saved ? 'Saved on this device' : 'Save for later')}
        </button>
      </div>

      {piece.sponsored && (
        <p className="mt-note" role="note">
          {ui('This piece is paid content. An advertiser pays for it to appear; what we cover and how is decided by the desk alone, and no advertiser previews or pulls an editorial piece.')}
        </p>
      )}

      {trBusy && lang !== sourceLang && !showOriginal && (
        <p className="mt-note hint" role="status">{ui('Loading the saved translation...')}</p>
      )}

      {unavailable && (
        <div className="tr-note tr-note--unavailable" role="status">
          <p className="tr-note-k">{ui('Selected language version unavailable')}</p>
          <p>
            {lookup.stale
              ? ui('The original article was updated. This language version is flagged for review and updating.')
              : lookup.status
                ? ui('This language version has not been approved or published yet. It is being checked by the editors.')
                : ui('The selected language version is not available yet.')}
          </p>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOrigFor(langKey)}>
            {ui('Read the original article')}
          </button>
        </div>
      )}

      {!unavailable && lang !== sourceLang && (showOriginal || showTr) && (
        <div className="tr-note tr-lang-bar">
          <span>
            {showOriginal
              ? ui('You are viewing the original article.')
              : ui('You are reading a saved translation the desk approved. Where it differs from the filed text, the original governs.')}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOrigFor(showOriginal ? null : langKey)}>
            {showOriginal ? ui('Back to the selected language') : ui('Read the original article')}
          </button>
        </div>
      )}

      {/* The sub-sections inside News, built from the desk's own list. */}
      {isNews && (
        <div className="subnav" data-sublinks hidden={!subs.length}>
          <span className="sub-k">{ui('News')}</span>
          {subs.map((s) => (
            <a key={s} className={`sub${piece.section === s ? ' is-on' : ''}`} href={'/news?tag=' + encodeURIComponent('sub:' + s)} lang={langAttr}>{ui(s)}</a>
          ))}
        </div>
      )}

      {bodyShown && (rich ? (
        adRuns.length > 1 ? (
          <div className="prose" lang={textLang} data-lang={textLang}>
            {adRuns.map((run, i) => (
              <React.Fragment key={i}>
                <div dangerouslySetInnerHTML={{ __html: run }} />
                {i < adRuns.length - 1 && i < 1 && <AdBand ad={inAd} slotLabel={ui('In-piece slot.')} />}
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div className="prose" lang={textLang} data-lang={textLang} dangerouslySetInnerHTML={{ __html: richBody }} />
        )
      ) : (
        paras.length > 0 && (
          <div className="prose" lang={textLang} data-lang={textLang}>
            {paraRuns.map((run, i) => (
              <React.Fragment key={i}>
                {run.map((p, j) => (
                  <p key={j}>
                    {i === 0 && j === 0 && dateline ? <span className="dateline">{dateline}</span> : null}
                    {p}
                  </p>
                ))}
                {i < paraRuns.length - 1 && i < 1 && <AdBand ad={inAd} slotLabel={ui('In-piece slot.')} />}
              </React.Fragment>
            ))}
          </div>
        )
      ))}

      {bodyShown && piece.correction && piece.correction.trim() ? (
        <aside className="correction-note" aria-label={ui('Correction')}>
          <p className="correction-k">{ui('Correction')}</p>
          <p className="correction-text" data-lang={sourceLang}>{piece.correction}</p>
          <p className="correction-date">
            {ui('Original publication date')}: {locDate(piece.when)}{piece.time ? `, ${piece.time}` : ''}
          </p>
        </aside>
      ) : null}

      {!preview && <LetterLine />}
      </section>

      {(related.length > 0 || (!preview && !piece.no_ads && piece.ads_enabled !== false && !!slot3 && slot3.state !== 'closed')) && (
        <aside className="aside">
          {related.length > 0 && (
            <div className="panel">
              <h4>{ui(isNews ? 'Related news' : 'Related pieces')}</h4>
              <ul className="list">
                {related.map((item) => <PlainCard key={item.slug} item={item} />)}
              </ul>
            </div>
          )}
          {/* A no-ads piece carries nothing paid anywhere on its page (1.1). */}
          {!preview && !piece.no_ads && piece.ads_enabled !== false && <AdTall ad={slot3} slotLabel={ui('Slot 3.')} />}
        </aside>
      )}
    </div>
  );
}
