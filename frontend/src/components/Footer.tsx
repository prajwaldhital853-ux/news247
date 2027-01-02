'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { AFFAIRS, LANGS } from '@/lib/i18n';
import { letterPrefs, saveLetterPrefs } from '@/lib/store';
import { apiUrl } from '@/lib/config';
import { useMenu } from './home';

const FOOT: [string, [string, string][]][] = [
  ['NNA Media Nepal', [['/about', 'About us'], ['/about#independence', 'Editorial independence'],
    ['/about#disclaimer', 'Legal disclaimer'], ['/contact', 'Contact']]],
  ['Sections', [['/opinions', 'Opinions'], ['/news', 'News'],
    ['/archive', 'Archive'], ['/saved', 'Saved Articles']]],
  ['Contribute', [['/write', 'Write for us'], ['/advertise', 'Advertise with us']]],
];

const publicHref = (href: string) => !href.startsWith('/admin') && !href.startsWith('/desk');

export function Footer() {
  const { ui, lang, toast } = useEdition();
  const [prefs, setPrefs] = useState<string[]>(() => letterPrefs([]));
  const [email, setEmail] = useState('');
  const [subLang, setSubLang] = useState<string>(lang);
  const [subjects, setSubjects] = useState<string[]>(AFFAIRS);
  const doors = useMenu('footer', []).filter(([href]) => publicHref(href));
  const cols: [string, [string, string][]][] = doors.length
    ? [['From the desk', doors], ...FOOT]
    : FOOT;

  useEffect(() => {
    setSubLang(lang);
  }, [lang]);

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
    const picked = prefs.filter((s) => subjects.indexOf(s) !== -1);
    if (picked.length === 0) {
      toast(ui('Tick at least one subject first.'));
      return;
    }
    try {
      const res = await fetch(apiUrl('/api/letter/subscribe/'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, subjects: picked, lang: subLang }),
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
        <div className="footer-brand">
          <span className="logo">
            <img className="logo-img" src="/news24-badge.webp" alt="NEWS-24.TODAY" width={256} height={256} />
          </span>
          <span className="mark-text">
            <strong className="mark-name">NNA Media Nepal</strong>
            <small className="mark-tag">{ui('Independent opinion publication with a daily news desk')}</small>
          </span>
        </div>
        <div className="footer-cols">
          {cols.map(([heading, links]) => (
            <div key={heading}>
              <h5>{ui(heading)}</h5>
              <ul>
                {links.filter(([href]) => publicHref(href)).map(([href, label]) => (
                  <li key={href + label}><a href={href}>{ui(label)}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <form className="news-signup" id="foot" style={{ scrollMarginTop: '90px' }} onSubmit={submit}>
          <h5>{ui('The article letter')}</h5>
          <p>{ui('Tick the subjects you want. Only those pieces reach your inbox, free, and you can leave at any time.')}</p>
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
          <label className="sub-lang-label" htmlFor="footLetterLang">
            {ui('Letter language')}
            <select
              className="lang-sub-sel"
              id="footLetterLang"
              value={subLang}
              onChange={(e) => setSubLang(e.target.value)}
            >
              {LANGS.map(([code, name]) => (
                <option key={code} value={code}>{name}</option>
              ))}
            </select>
          </label>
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
          {ui('NNA Media Nepal is an independent opinion publication with a daily news desk. Editions in English, Nepali, Hindi, Chinese, Spanish, Russian and French; the language a piece was filed in is the one that stands.')}
        </p>
      </div>
    </div>
  );
}
