'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { AFFAIRS } from '@/lib/i18n';
import { letterPrefs, saveLetterPrefs } from '@/lib/store';
import { apiUrl } from '@/lib/config';
import { useMenu } from './home';

const FOOT: [string, [string, string][]][] = [
  ['News247', [['/about', 'About us'], ['/about#independence', 'Editorial independence'],
    ['/about#disclaimer', 'Legal disclaimer'], ['/contact', 'Contact']]],
  ['Sections', [['/stories', 'All stories'], ['/opinions', 'Opinion'],
    ['/archive', 'Archive'], ['/saved', 'Saved articles']]],
  ['Contribute', [['/write', 'Write for us'], ['/advertise', 'Advertise with us']]],
];

export function Footer() {
  const { ui, lang, toast } = useEdition();
  const [prefs, setPrefs] = useState<string[]>(() => letterPrefs(AFFAIRS));
  const [email, setEmail] = useState('');
  /* The subjects a reader may ask the letter for: the marks a piece carries, plus the
     sub-sections the news desk has opened (3.4). */
  const [subjects, setSubjects] = useState<string[]>(AFFAIRS);
  /* A door the desk put in the footer leads the columns; the filed rows follow it. */
  const doors = useMenu('footer', []);
  const cols: [string, [string, string][]][] = doors.length
    ? [['From the desk', doors], ...FOOT]
    : FOOT;

  useEffect(() => {
    fetch(apiUrl('/api/subjects/'))
      .then((r) => r.json())
      .then((d) => {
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
    <div className="footer">
      <div className="wrap footer-in">
        <div className="footer-cols">
          {cols.map(([heading, links]) => (
            <div key={heading}>
              <h5>{ui(heading)}</h5>
              <ul>
                {links.map(([href, label]) => (
                  <li key={href + label}><a href={href}>{ui(label)}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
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
        <p className="fine">
          {ui('News247 is an independent opinion publication with a daily news desk. Editions in English, Nepali, Hindi, Chinese, Spanish and French; the language a piece was filed in is the one that stands.')}
        </p>
      </div>
    </div>
  );
}
