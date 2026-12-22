'use client';

import React from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, imgSrc, pieceHref } from '@/lib/config';
import { useBylines, useTopics } from './home';

export function Kicker({ item }: { item: Pick<Piece, 'kind' | 'label'> }) {
  const { ui } = useEdition();
  return <span className={`kicker${item.kind === 'news' ? ' kicker--news' : ''}`}>{ui(item.label)}</span>;
}

/** The mark a piece wears (10.2). A topic the desk registered opens its page; a mark it
    never named stays the plain chip it has always been, so a typo cannot become a door. */
export function TagChip({ name }: { name: string }) {
  const { ui } = useEdition();
  const slug = useTopics()[name];
  const chip = `chip chip--${name}`;
  return slug
    ? <a className={chip} href={`/topic/${slug}`}>{ui(name)}</a>
    : <span className={chip}>{ui(name)}</span>;
}

export function Meta({ item }: { item: Pick<Piece, 'author' | 'when' | 'mins'> }) {
  const { ui, locDate, locNum } = useEdition();
  const bylines = useBylines();
  const bits: React.ReactNode[] = [];
  if (item.author) {
    /* A byline the desk gave a profile to opens that page; one it never registered stays
       the plain name it always printed as. */
    const slug = bylines[item.author.toLowerCase()];
    bits.push(slug ? <a href={`/author/${slug}`}>{item.author}</a> : item.author);
  }
  bits.push(locDate(item.when));
  if (item.mins) bits.push(`${locNum(item.mins)} ${ui('min')}`);
  return (
    <span className="meta">
      {bits.map((b, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="dot">.</span>}
          {b}
        </React.Fragment>
      ))}
    </span>
  );
}

export function Card({ item }: { item: Piece }) {
  const { ui, txt, lang, fmtViews } = useEdition();
  const s = txt(item);
  const views = item.kind === 'article'
    ? <span className="views">{fmtViews(item.views)} {ui('reads')}</span>
    : null;
  const sponsor = item.sponsored ? <span className="chip chip--sponsored">{ui('Sponsored')}</span> : null;
  const tag = item.tags && item.tags.length ? <TagChip name={item.tags[0]} /> : null;
  const href = pieceHref(item);
  const src = imgSrc(item.img);
  const clickable = item.clickable !== false;
  const langAttr = lang === 'en' ? undefined : lang;

  return (
    <article className={`card card--${item.kind}${src ? '' : ' card--noimg'}`} lang={langAttr}>
      {src && (clickable ? (
        <a className={`shot shot--${item.kind}`} href={href} aria-label={s.title}>
          <img key={src} src={src} alt={item.alt || s.title} loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} />
          <span>{ui(item.subject)}</span>
        </a>
      ) : (
        <div className={`shot shot--${item.kind}`}>
          <img key={src} src={src} alt={item.alt || s.title} loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} />
          <span>{ui(item.subject)}</span>
        </div>
      ))}
      <div className="card-body">
        <p className="kicker-row">
          <Kicker item={item} />
          <span className="cat">{ui(item.subject)}</span>
          {tag}
          {sponsor}
        </p>
        <h3 lang={langAttr}>{clickable ? <a href={href}>{s.title}</a> : s.title}</h3>
        {s.dek ? <p className="dek" lang={langAttr}>{s.dek}</p> : null}
        <p className="foot-row">
          <Meta item={item} />
          {views}
        </p>
      </div>
    </article>
  );
}

export function PlainCard({ item }: { item: Piece }) {
  const { ui, txt, lang, locDate } = useEdition();
  const s = txt(item);
  const langAttr = lang === 'en' ? undefined : lang;
  return (
    <li>
      {item.clickable !== false
        ? <a href={pieceHref(item)} lang={langAttr}>{s.title}</a>
        : <span className="lt" lang={langAttr}>{s.title}</span>}
      <span lang={langAttr}>
        {ui(item.subject)} <span className="dot">.</span> {locDate(item.when)}
      </span>
    </li>
  );
}

export function Feature({ item }: { item: Piece }) {
  const { ui, txt, lang, fmtViews } = useEdition();
  const s = txt(item);
  const views = item.kind === 'article'
    ? <span className="views">{fmtViews(item.views)} {ui('reads')}</span>
    : null;
  const tag = item.tags && item.tags.length ? <TagChip name={item.tags[0]} /> : null;
  const sponsor = item.sponsored ? <span className="chip chip--sponsored">{ui('Sponsored')}</span> : null;
  const href = pieceHref(item);
  const src = imgSrc(item.img);
  const clickable = item.clickable !== false;
  const langAttr = lang === 'en' ? undefined : lang;

  return (
    <article className="feature">
      <p className="kicker-row">
        <Kicker item={item} />
        <span className="cat">{ui(item.subject)}</span>
        {tag}
        {sponsor}
      </p>
      <h2 lang={langAttr}>{clickable ? <a href={href}>{s.title}</a> : s.title}</h2>
      {s.dek ? <p className="dek" lang={langAttr}>{s.dek}</p> : null}
      {src && (clickable ? (
        <a className="shot" href={href}>
          <img key={src} src={src} alt={item.alt || s.title} loading="eager" fetchPriority="high" decoding="async" onError={(e) => e.currentTarget.remove()} />
          <span lang={langAttr}>{ui(item.subject)}</span>
        </a>
      ) : (
        <div className="shot">
          <img key={src} src={src} alt={item.alt || s.title} loading="eager" fetchPriority="high" decoding="async" onError={(e) => e.currentTarget.remove()} />
          <span lang={langAttr}>{ui(item.subject)}</span>
        </div>
      ))}
      <p className="foot-row">
        <Meta item={item} />
        {views}
      </p>
    </article>
  );
}

/* One native unit after the first pass, which is where a real demand tag drops it. */
export function NativeAd({ ad }: { ad: AdCreative }) {
  const { ui } = useEdition();
  const src = imgSrc(ad.img);
  return (
    <div className="adslot">
      <p className="adtag"><i>{ui('Ad')}</i> {ui('Sponsored')}</p>
      <a className="ad-native" href="#" data-ad={ad.ad_note}>
        <span className="ph">
          {src && <img src={src} alt={ad.alt_text} loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} />}
        </span>
        <span className="tx">
          <span className="kicker-row">
            <span className="chip chip--sponsored">{ui('Sponsored')}</span>
            <span className="cat">{ad.brand}</span>
          </span>
          <h3>{ad.head}</h3>
          <p>{ui('The desk takes no part in what an advertiser writes, and a paid card never carries an editorial label.')}</p>
          <span className="src">{ad.cta}</span>
        </span>
      </a>
    </div>
  );
}
