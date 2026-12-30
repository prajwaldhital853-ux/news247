'use client';

import React from 'react';
import { useEdition } from './Edition';
import { imgSrc } from '@/lib/config';
import { River } from './River';
import { useHome } from './home';

/* The two pages the taxonomy screen opens (10.2, 10.3). Both read the register the desk
   keeps, so a topic or a byline that was never named has no address to land on: the page
   says so instead of showing an empty list that looks like a mistake. */

function Missing({ what }: { what: string }) {
  const { ui } = useEdition();
  return (
    <main className="wrap" id="main">
      <div className="head">
        <h1>{ui(what)}</h1>
      </div>
      <p className="empty">
        Nothing is filed under this name yet.{' '}
        <a href="/">The front page</a> holds what is running today, or you can{' '}
        <a href="/contact">write to the desk</a> if you think a page is missing.
      </p>
    </main>
  );
}

function Waiting() {
  return (
    <main className="wrap" id="main">
      <div className="skeleton"><i /><i /><i /></div>
    </main>
  );
}

export function TopicView({ slug }: { slug: string }) {
  const { ui } = useEdition();
  const cfg = useHome();
  if (!cfg) return <Waiting />;
  const topic = cfg.topics.find((t) => t.slug === slug);
  if (!topic) return <Missing what="Topic" />;
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow">{ui('A standing topic')}</p>
        <h1>{ui(topic.name)}</h1>
        <p className="sub">
          {ui('Everything the desk has run under this mark, newest first. A topic folded into another carries its pieces to the new name.')}
        </p>
      </div>
      <River
        rail="row"
        showSubs={false}
        lock={`tag:${topic.name}`}
        endNote="That is everything we have run on this topic. The archive holds the rest."
      />
    </main>
  );
}

export function AuthorView({ slug }: { slug: string }) {
  const { ui } = useEdition();
  const cfg = useHome();
  if (!cfg) return <Waiting />;
  const person = cfg.columnists.find((c) => c.slug === slug);
  if (!person) return <Missing what="Byline" />;
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow">{ui(person.role === 'columnist' ? 'Columnist' : person.role === 'editor' ? 'Editor' : 'Contributor')}</p>
        <div className="author-line author-line--page">
          {person.photo ? (
            <span className="author-disc"><img src={imgSrc(person.photo) || ''} alt={person.name} /></span>
          ) : (
            <span className="author-disc"><span>{person.name.split(/\s+/).map((w) => w[0] || '').slice(0, 2).join('').toUpperCase()}</span></span>
          )}
          <h1 style={{ margin: 0 }}>{person.name}</h1>
        </div>
        {person.bio && <p className="sub">{person.bio}</p>}
        {person.beats.length > 0 && (
          <p className="hint" style={{ marginTop: '10px' }}>
            {ui('Beats:')} {person.beats.map((b) => ui(b)).join(', ')}
          </p>
        )}
      </div>
      <River
        rail="row"
        showSubs={false}
        lock={`author:${person.name}`}
        endNote="That is everything we have published under this byline."
      />
    </main>
  );
}
