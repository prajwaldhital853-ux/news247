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

/* The About page's roster (Wyne's note: About needs space for the news crew). It reads the
   same register the bylines and the /author pages read, so a name appears here the moment the
   desk turns the profile on and leaves it the moment the desk takes it off. */
const CREW_ROLES: [string, string][] = [
  ['editor', 'Editor'],
  ['staff', 'Staff reporter'],
  ['columnist', 'Columnist'],
  ['contributor', 'Guest contributor'],
];

export function Crew() {
  const { ui } = useEdition();
  const cfg = useHome();
  if (!cfg) return <div className="skeleton" aria-hidden="true"><i /><i /><i /></div>;
  const rows = cfg.columnists;
  if (!rows.length) return null;
  return (
    <div className="crew" id="crew">
      <h2>{ui('Newsroom crew')}</h2>
      {CREW_ROLES.map(([role, label]) => {
        const people = rows.filter((c) => c.role === role);
        if (!people.length) return null;
        return (
          <div className="crew-group" key={role}>
            <h3>{ui(label)}</h3>
            <ul className="crew-list">
              {people.map((p) => (
                <li key={p.slug}>
                  {p.photo ? (
                    <span className="author-disc"><img src={imgSrc(p.photo) || ''} alt="" /></span>
                  ) : (
                    <span className="author-disc">
                      <span>{p.name.split(/\s+/).map((w) => w[0] || '').slice(0, 2).join('').toUpperCase()}</span>
                    </span>
                  )}
                  <span className="crew-who">
                    <a className="author-name" href={`/author/${p.slug}`}>{p.name}</a>
                    {p.beats.length > 0 && <span className="crew-beats">{p.beats.map((b) => ui(b)).join(', ')}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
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
