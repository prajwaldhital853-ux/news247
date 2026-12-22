'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, PieceDetail, RiverResponse, adsSlots, apiUrl, imgSrc, pieceHref } from '@/lib/config';
import { AFFAIRS, LANGS, locNum as locNumFn } from '@/lib/i18n';
import { isSaved, letterPrefs, saveLetterPrefs, toggleSave } from '@/lib/store';
import { PlainCard } from './pieces';
import { AdBand, AdTall } from './aside';
import { subjectsIndex } from './Masthead';

const OPINION_SUBJECT_TAGS: Record<string, string> = {
  Politics: 'Opinion politics',
  Economics: 'Opinion economics',
  International: 'Opinion international affairs',
  Society: 'Opinion society',
  Sports: 'Opinion sports',
};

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

function langName(code: string): string {
  const hit = LANGS.find(([c]) => c === code);
  return hit ? hit[1] : code;
}

/* The subjects a reader may ask the letter for. These are the marks a piece carries, not the
   one door the rail offers, because a reader picks a subject by its own name. */
function LetterLine() {
  const { ui, lang, toast } = useEdition();
  const [subjects, setSubjects] = useState<string[]>(AFFAIRS);
  const [prefs, setPrefs] = useState<string[]>(() => letterPrefs(AFFAIRS));
  const [email, setEmail] = useState('');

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
    if (prefs.length === 0) {
      toast(ui('Tick at least one subject first.'));
      return;
    }
    try {
      const res = await fetch(apiUrl('/api/letter/subscribe/'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, subjects: prefs }),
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
      <div className="pref-row" role="group" aria-label={ui('Subjects')}>
        {subjects.map((s) => {
          const on = prefs.indexOf(s) !== -1;
          return (
            <button
              key={s}
              className={`pref${on ? ' is-on' : ''}`}
              type="button"
              aria-pressed={on ? 'true' : 'false'}
              onClick={() => toggle(s)}
            >
              <span lang={lang === 'en' ? undefined : lang}>{ui(s)}</span>
            </button>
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

interface AutoText { title: string; dek: string; body: string; lang: string; machine: boolean }

const autoTextCache = new Map<string, AutoText>();

export function ReadPage({ piece }: { piece: PieceDetail }) {
  const { ui, lang, locDate, locNum, fmtViews, toast, setPairLinks } = useEdition();
  const isNews = piece.kind === 'news';
  const src = imgSrc(piece.img);
  const langAttr = lang === 'en' ? undefined : lang;

  const sourceLang = (piece.lang || 'en') as string;
  const [autoText, setAutoText] = useState<AutoText | null>(null);
  const [trBusy, setTrBusy] = useState(false);
  useEffect(() => {
    if (lang === 'en' || lang === sourceLang || (lang === 'ne' && piece.title_ne)) {
      setAutoText(null);
      setTrBusy(false);
      return;
    }
    const key = `${piece.slug}:${lang}`;
    const hit = autoTextCache.get(key);
    if (hit) { setAutoText(hit); setTrBusy(false); return; }
    let on = true;
    setTrBusy(true);
    fetch(apiUrl(`/api/pieces/${encodeURIComponent(piece.slug)}/translate/?lang=${encodeURIComponent(lang)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!on) return;
        if (d && d.title && (d.translated || d.human)) {
          const row: AutoText = { title: d.title, dek: d.dek || '', body: d.body || '', lang, machine: !!d.translated && !d.human };
          autoTextCache.set(key, row);
          setAutoText(row);
        } else {
          setAutoText(null);
        }
        setTrBusy(false);
      })
      .catch(() => { if (on) { setAutoText(null); setTrBusy(false); } });
    return () => { on = false; };
  }, [lang, piece.slug, piece.lang, piece.title_ne, sourceLang]);

  const activeTr = autoText && autoText.lang === lang ? autoText : null;
  const viewBody = activeTr ? activeTr.body : piece.body;
  const viewTitle = activeTr ? activeTr.title : piece.title;
  const viewDek = activeTr ? activeTr.dek : piece.dek;
  const textLang = activeTr ? activeTr.lang : undefined;
  const paras = bodyParas(viewBody);
  /* A body filed with the desk editor carries real markup; anything older is one
     plain text and keeps the blank-line paragraph split it was always read with. */
  const rich = /<[a-z][a-z0-9]*[\s/>]/i.test(viewBody || '');

  /* The other edition of this piece is its own story, so the language picker opens it
     instead of leaving the reader on a text filed in another tongue (1.1). */
  const pairs = piece.pair || [];
  useEffect(() => {
    const links: Record<string, string> = {};
    for (const row of piece.pair || []) links[row.lang] = pieceHref(row);
    setPairLinks(links);
    return () => setPairLinks({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece.slug, setPairLinks]);

  /* The dateline rides at the head of the lead paragraph, as the desk filed it (1.1). */
  const dateline = piece.place && !activeTr ? `${piece.place.toUpperCase()} — ` : '';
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
    let on = true;
    void adsSlots().then((slots) => {
      if (!on) return;
      setSlot3(slots['3'] || null);
      /* The in-piece band is whatever creative the desk filed on an in-piece slot;
         none filed, and the body reads with no break at all (10.1). */
      setInAd(Object.values(slots).find((s) => s.position === 'in_piece') || null);
    });
    return () => { on = false; };
  }, []);
  useEffect(() => {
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
  }, [piece.slug, piece.subject, isNews]);

  /* The body runs in blocks when the desk filed an in-piece band: one band between each
     run of the piece's ads_every blocks, never inside a quote or a list (10.1). A piece
     with no band keeps a single run and its markup stands untouched. */
  const every = !piece.no_ads && piece.ads_every > 0 && inAd ? piece.ads_every : 0;
  const adRuns = every ? runsOf(splitBlocks(richBody), every) : [richBody];
  const paraRuns = every ? chunkList(paras, every) : [paras];

  const fontCls = [
    piece.font_family === 'serif' ? 'font-serif' : piece.font_family === 'sans' ? 'font-sans' : '',
    piece.font_size === 'small' ? 'font-small' : piece.font_size === 'large' ? 'font-large' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className="layout layout--2">
      <section className={fontCls ? `read ${fontCls}` : 'read'}>
      <p className="kicker-row">
        {!isNews && OPINION_SUBJECT_TAGS[piece.subject] ? (
          <a className="kicker" href={'/opinions?tag=' + encodeURIComponent('cat:' + piece.subject)}>
            {ui(OPINION_SUBJECT_TAGS[piece.subject])}
          </a>
        ) : (
          <span className={isNews ? 'kicker kicker--news' : 'kicker'}>{ui(piece.label)}</span>
        )}
        {piece.kicker && <span className="chip chip--on">{piece.kicker}</span>}
        {(isNews || !OPINION_SUBJECT_TAGS[piece.subject]) && (
          <a className="cat" href={'/search?q=' + encodeURIComponent(piece.subject)}>{ui(piece.subject)}</a>
        )}
        {(piece.tags || []).map((t) => (
          t === 'breaking'
            ? <span key={t} className="chip chip--breaking">{ui(t)}</span>
            : <a key={t} className="chip" href={'/search?q=' + encodeURIComponent(t)}>{ui(t)}</a>
        ))}
        {piece.sponsored && <span className="chip chip--sponsored">{ui('Sponsored')}</span>}
        {pairs.map((p) => (
          <a key={p.id} className="chip chip--on" href={pieceHref(p)} lang={p.lang}>{langName(p.lang)}</a>
        ))}
      </p>

      {activeTr ? (
        <h1 lang={textLang} data-lang={textLang}>{viewTitle}</h1>
      ) : piece.title_ne ? (
        <div data-pair>
          <h1 data-lang="en">{piece.title}</h1>
          <h1 data-lang="ne" lang="ne" hidden>{piece.title_ne}</h1>
        </div>
      ) : (
        <h1>{piece.title}</h1>
      )}

      {activeTr ? (
        viewDek ? <p className="dek" lang={textLang} data-lang={textLang}>{viewDek}</p> : null
      ) : piece.dek_ne ? (
        <div data-pair>
          <p className="dek" data-lang="en">{piece.dek}</p>
          <p className="dek" data-lang="ne" lang="ne" hidden>{piece.dek_ne}</p>
        </div>
      ) : (
        piece.dek ? <p className="dek">{piece.dek}</p> : null
      )}

      {(trBusy || (activeTr && activeTr.machine)) && (
        <p className="mt-note hint">{trBusy ? ui('Translating article...') : ui('Machine translated for this language setting.')}</p>
      )}

      <div className="toolbar">
        <span className="toolbar-k" data-ne="साझा">Share</span>
        <button className="share-btn" data-share="fb" type="button" onClick={() => share('fb')}>Facebook</button>
        <button className="share-btn" data-share="x" type="button" onClick={() => share('x')}>X</button>
        <button className="share-btn" data-share="wa" type="button" onClick={() => share('wa')}>WhatsApp</button>
        <button className="share-btn" data-share="email" type="button" onClick={() => share('email')}>{ui('Email')}</button>
        <button className="share-btn" data-share="copy" type="button" data-ne="लिंक प्रतिलिपि" onClick={() => share('copy')}>Copy link</button>
        <button className="share-btn" data-share="native" type="button" data-ne="अरू" onClick={() => share('native')}>More</button>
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

      {/* The sub-sections inside News, built from the desk's own list. */}
      {isNews && (
        <div className="subnav" data-sublinks hidden={!subs.length}>
          <span className="sub-k">{ui('News')}</span>
          {subs.map((s) => (
            <a key={s} className={`sub${piece.section === s ? ' is-on' : ''}`} href={'/stories?tag=' + encodeURIComponent('sub:' + s)} lang={langAttr}>{ui(s)}</a>
          ))}
        </div>
      )}

      <p className="byline">
        <span className="who">{piece.author}</span>
        <span>{locDate(piece.when)}</span>
        {piece.mins > 0 && (
          <span data-ne={locNumFn('ne', piece.mins) + ' मिनेट पढाइ'}>{locNum(piece.mins)} min read</span>
        )}
        {!isNews && <span className="views">{fmtViews(piece.views)} {ui('reads')}</span>}
      </p>

      {src && (
        <figure>
          <div className={isNews ? 'shot shot--news' : 'shot'}>
            <img src={src} alt={piece.alt || piece.title} loading="eager" fetchPriority="high" decoding="async" onError={(e) => e.currentTarget.remove()} />
            <span lang={langAttr}>{ui(piece.subject)}</span>
          </div>
          {piece.credit && <figcaption className="credit">{piece.credit}</figcaption>}
        </figure>
      )}

      {rich ? (
        adRuns.length > 1 ? (
          <div className="prose" lang={textLang} data-lang={textLang}>
            {adRuns.map((run, i) => (
              <React.Fragment key={i}>
                <div dangerouslySetInnerHTML={{ __html: run }} />
                {i < adRuns.length - 1 && i < 2 && <AdBand ad={inAd} slotLabel={ui('In-piece slot.')} />}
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
                {i < paraRuns.length - 1 && i < 2 && <AdBand ad={inAd} slotLabel={ui('In-piece slot.')} />}
              </React.Fragment>
            ))}
          </div>
        )
      )}

      <LetterLine />
      </section>

      <aside className="aside">
        {related.length > 0 && (
          <div className="panel">
            <h4 data-ne={isNews ? 'सम्बन्धित समाचार' : 'सम्बन्धित लेख'}>{isNews ? 'Related news' : 'Related pieces'}</h4>
            <ul className="list">
              {related.map((item) => <PlainCard key={item.slug} item={item} />)}
            </ul>
          </div>
        )}
        {/* A no-ads piece carries nothing paid anywhere on its page (1.1). */}
        {!piece.no_ads && <AdTall ad={slot3} slotLabel={ui('Slot 3.')} />}
      </aside>
    </div>
  );
}
