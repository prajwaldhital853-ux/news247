'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, PieceDetail, RiverResponse, apiUrl, imgSrc } from '@/lib/config';
import { AFFAIRS, locNum as locNumFn } from '@/lib/i18n';
import { isSaved, letterPrefs, saveLetterPrefs, toggleSave } from '@/lib/store';
import { PlainCard } from './pieces';
import { AdTall } from './aside';

interface SubjectsPayload {
  newsSubs?: string[];
  letterSubjects?: string[];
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

/* The subjects a reader may ask the letter for. These are the marks a piece carries, not the
   one door the rail offers, because a reader picks a subject by its own name. */
function LetterLine() {
  const { ui, lang, toast } = useEdition();
  const [subjects, setSubjects] = useState<string[]>(AFFAIRS);
  const [prefs, setPrefs] = useState<string[]>(() => letterPrefs(AFFAIRS));
  const [email, setEmail] = useState('');

  useEffect(() => {
    fetch(apiUrl('/api/subjects/'))
      .then((r) => r.json())
      .then((d: SubjectsPayload) => {
        if (Array.isArray(d.letterSubjects) && d.letterSubjects.length) setSubjects(d.letterSubjects);
      })
      .catch(() => {});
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
    } catch {
      toast('The letter could not be reached. Try again.');
      return;
    }
    setEmail('');
    toast(ui('Check your inbox. Confirm once and only the subjects you ticked will arrive.'));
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

export function ReadPage({ piece }: { piece: PieceDetail }) {
  const { ui, lang, locDate, locNum, fmtViews, toast } = useEdition();
  const isNews = piece.kind === 'news';
  const src = imgSrc(piece.img);
  const paras = bodyParas(piece.body);
  /* A body filed with the desk editor carries real markup; anything older is one
     plain text and keeps the blank-line paragraph split it was always read with. */
  const rich = /<[a-z][a-z0-9]*[\s/>]/i.test(piece.body || '');
  const langAttr = lang === 'en' ? undefined : lang;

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
    fetch(apiUrl('/api/subjects/'))
      .then((r) => r.json())
      .then((d: SubjectsPayload) => {
        if (on) setSubs(d.newsSubs || []);
      })
      .catch(() => {});
    return () => { on = false; };
  }, [isNews]);

  /* The rail beside the piece: whatever else the desk carries under the same subject,
     the piece being read left out. A subject with too little under it falls back to the
     river's head, so the rail never sits empty. */
  const [related, setRelated] = useState<Piece[]>([]);
  const [slot3, setSlot3] = useState<AdCreative | null>(null);
  useEffect(() => {
    fetch(apiUrl('/api/ads/'))
      .then((r) => r.json())
      .then((d) => setSlot3(d.slots['3'] || null))
      .catch(() => {});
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

  return (
    <div className="layout layout--2">
      <section className="read">
      <p className="kicker-row">
        <span className={isNews ? 'kicker kicker--news' : 'kicker'}>{ui(piece.label)}</span>
        <a className="cat" href={'/search?q=' + encodeURIComponent(piece.subject)}>{ui(piece.subject)}</a>
        {(piece.tags || []).map((t) => (
          t === 'breaking'
            ? <span key={t} className="chip chip--breaking">{ui(t)}</span>
            : <a key={t} className="chip" href={'/search?q=' + encodeURIComponent(t)}>{ui(t)}</a>
        ))}
        {piece.sponsored && <span className="chip chip--sponsored">{ui('Sponsored')}</span>}
      </p>

      {/* The desk files a piece in two languages, so the pair only has two halves. Any other edition
          reads the half it was written in until the translation service carries the text across. */}
      {piece.title_ne ? (
        <div data-pair>
          <h1 data-lang="en">{piece.title}</h1>
          <h1 data-lang="ne" lang="ne" hidden>{piece.title_ne}</h1>
        </div>
      ) : (
        <h1>{piece.title}</h1>
      )}

      {piece.dek_ne ? (
        <div data-pair>
          <p className="dek" data-lang="en">{piece.dek}</p>
          <p className="dek" data-lang="ne" lang="ne" hidden>{piece.dek_ne}</p>
        </div>
      ) : (
        piece.dek ? <p className="dek">{piece.dek}</p> : null
      )}

      <div className="toolbar">
        <span className="toolbar-k" data-ne="साझा">Share</span>
        <button className="share-btn" data-share="fb" type="button" onClick={() => share('fb')}>Facebook</button>
        <button className="share-btn" data-share="x" type="button" onClick={() => share('x')}>X</button>
        <button className="share-btn" data-share="wa" type="button" onClick={() => share('wa')}>WhatsApp</button>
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
            <a key={s} className="sub" href={'/stories?tag=' + encodeURIComponent(s)} lang={langAttr}>{ui(s)}</a>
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
            <img src={src} alt={piece.alt || piece.title} onError={(e) => e.currentTarget.remove()} />
            <span lang={langAttr}>{ui(piece.subject)}</span>
          </div>
          {piece.credit && <figcaption className="credit">{piece.credit}</figcaption>}
        </figure>
      )}

      {rich ? (
        <div className="prose" dangerouslySetInnerHTML={{ __html: piece.body }} />
      ) : (
        paras.length > 0 && (
          <div className="prose">
            {paras.map((p, i) => <p key={i}>{p}</p>)}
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
        <AdTall ad={slot3} slotLabel={ui('Slot 3.')} />
      </aside>
    </div>
  );
}
