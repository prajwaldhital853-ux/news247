'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, imgSrc, pieceHref } from '@/lib/config';
import { pieceLabelText } from '@/lib/i18n';
import { useBylines, useColumnistMap, useTopics } from './home';

export function Kicker({ item }: { item: Piece }) {
  const { lang } = useEdition();
  return <span className={`kicker${item.kind === 'news' ? ' kicker--news' : ''}`}>{pieceLabelText(lang, item)}</span>;
}

export function AuthorLine({ item, big = false }: { item: Piece; big?: boolean }) {
  useBylines();
  const colMap = useColumnistMap();
  const author = (item.author || '').trim();
  const col = colMap[author.toLowerCase()];
  const slug = col ? col.slug : undefined;
  const photo = item.author_photo || (col && col.photo ? col.photo : '');
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [photo, author]);
  const initials = author.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  const disc = photo && !broken
    ? <img src={imgSrc(photo) || ''} alt="" loading="lazy" onError={() => setBroken(true)} />
    : <span>{initials || 'N'}</span>;
  if (!author) return null;
  return (
    <div className={big ? 'author-line author-line--page' : 'author-line'}>
      {slug ? (
        <a className="author-disc" href={`/author/${slug}`} aria-label={author}>{disc}</a>
      ) : (
        <span className="author-disc">{disc}</span>
      )}
      {slug ? (
        <a className="author-name latin" href={`/author/${slug}`}>{author}</a>
      ) : (
        <span className="author-name latin">{author}</span>
      )}
    </div>
  );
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

export function Meta({ item }: { item: Pick<Piece, 'author' | 'when' | 'mins' | 'kind'> & { time?: string } }) {
  const { ui, locDate, locNum } = useEdition();
  const bylines = useBylines();
  const bits: React.ReactNode[] = [];
  if (item.author) {
    const slug = bylines[item.author.toLowerCase()];
    bits.push(slug ? <a href={`/author/${slug}`}>{item.author}</a> : item.author);
  }
  bits.push(locDate(item.when));
  if (item.time) bits.push(item.time);
  if (item.kind !== 'news' && item.mins) bits.push(`${locNum(item.mins)} ${ui('min')}`);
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

function CardShot({ item, eager = false }: { item: Piece; eager?: boolean }) {
  const { txt } = useEdition();
  const s = txt(item);
  const src = imgSrc(item.img);
  const [badSrc, setBadSrc] = useState<string | null>(null);
  const clickable = item.clickable !== false;
  const href = pieceHref(item);
  if (!src || badSrc === src) return null;
  const img = (
    <img
      key={src}
      src={src}
      alt={item.alt || s.title}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setBadSrc(src); }}
      onError={() => setBadSrc(src)}
    />
  );
  return clickable
    ? <a className="shot" href={href} aria-label={s.title}>{img}</a>
    : <div className="shot">{img}</div>;
}

export function Card({ item }: { item: Piece }) {
  const { ui, txt, lang, fmtViews } = useEdition();
  const s = txt(item);
  const isNews = item.kind === 'news';
  const views = !isNews
    ? <span className="views">{fmtViews(item.views)} {ui('reads')}</span>
    : null;
  const sponsor = item.sponsored ? <span className="chip chip--sponsored">{ui('Sponsored')}</span> : null;
  const tag = item.tags && item.tags.length && item.tags[0] !== 'breaking' ? <TagChip name={item.tags[0]} /> : null;
  const href = pieceHref(item);
  const clickable = item.clickable !== false;
  const langAttr = lang === 'en' ? undefined : lang;

  return (
    <article className={`card card--seq card--${item.kind}${item.img ? '' : ' card--noimg'}`} lang={langAttr}>
      <div className="card-body">
        <p className="kicker-row">
          <Kicker item={item} />
          {tag}
          {sponsor}
        </p>
        <h3 lang={langAttr}>{clickable ? <a href={href}>{s.title}</a> : s.title}</h3>
        {s.dek ? <p className="dek" lang={langAttr}>{s.dek}</p> : null}
        {!isNews && !item.sponsored && <AuthorLine item={item} />}
        <CardShot item={item} />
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
  const isNews = item.kind === 'news';
  const views = !isNews
    ? <span className="views">{fmtViews(item.views)} {ui('reads')}</span>
    : null;
  const tag = item.tags && item.tags.length && item.tags[0] !== 'breaking' ? <TagChip name={item.tags[0]} /> : null;
  const sponsor = item.sponsored ? <span className="chip chip--sponsored">{ui('Sponsored')}</span> : null;
  const href = pieceHref(item);
  const clickable = item.clickable !== false;
  const langAttr = lang === 'en' ? undefined : lang;

  return (
    <article className="feature feature--seq">
      <p className="kicker-row">
        <Kicker item={item} />
        {tag}
        {sponsor}
      </p>
      <h2 lang={langAttr}>{clickable ? <a href={href}>{s.title}</a> : s.title}</h2>
      {s.dek ? <p className="dek" lang={langAttr}>{s.dek}</p> : null}
      {!isNews && !item.sponsored && <AuthorLine item={item} />}
      <CardShot item={item} eager />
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
