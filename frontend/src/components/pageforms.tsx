'use client';

import React, { useState } from 'react';
import { useEdition } from './Edition';
import { apiUrl } from '@/lib/config';

/* The two doors a reader writes through now carry the letter to the desk instead of
   thanking them and dropping it (9.7). The button wears a mark while the answer is on
   its way, and the desk's bell rings off the same row the inbox keeps. */

function useSender(ack: string) {
  const { toast } = useEdition();
  const [busy, setBusy] = useState(false);

  const send = async (e: React.FormEvent<HTMLFormElement>, subject: string, body: string, extra?: Record<string, unknown>) => {
    e.preventDefault();
    if (busy) return;
    const f = e.currentTarget;
    setBusy(true);
    try {
      const res = await fetch(apiUrl('/api/contact/'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: String(new FormData(f).get('name') || ''),
          email: String(new FormData(f).get('email') || ''),
          subject,
          message: body,
          ...(extra || {}),
        }),
      });
      if (res.ok) {
        f.reset();
        toast(ack);
        return;
      }
      const data = await res.json().catch(() => null);
      toast((data && typeof data.detail === 'string' && data.detail) || 'The desk could not be reached. Try again.');
    } catch {
      toast('The desk could not be reached. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return { busy, send };
}

function SendBtn({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button className="btn" type="submit" disabled={busy}>
      {busy && <i className="spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

const PITCH_ACK =
  'Pitch received. The desk answers every pitch within five working days, and nothing publishes before you sign off the final text.';

export function PitchForm() {
  const { busy, send } = useSender(PITCH_ACK);
  return (
    <form
      className="block"
      onSubmit={(e) => {
        const d = new FormData(e.currentTarget);
        const lines = [
          `Language of the piece: ${d.get('lang')}`,
          `Subject: ${d.get('subject')}`,
          '',
          'The argument, in two sentences:',
          String(d.get('pitch') || ''),
          '',
          'The evidence I would cite:',
          String(d.get('evidence') || ''),
          '',
          'About me:',
          String(d.get('bio') || ''),
          '',
          'Draft link or attached text:',
          String(d.get('draft') || '(none)'),
          '',
          'Writer sign-off: this is my own work and I have told the desk where it has appeared before.',
        ];
        return send(e, `A writer's pitch: ${d.get('subject')}`, lines.join('\n'), {
          kind: 'pitch',
          argument: String(d.get('pitch') || ''),
          evidence: String(d.get('evidence') || ''),
          bio: String(d.get('bio') || ''),
          original_signoff: d.get('original_signoff') === 'on',
        });
      }}
    >
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="wName">Your name</label>
          <input className="input" id="wName" name="name" required />
        </div>
        <div className="field">
          <label className="label" htmlFor="wEmail">Email</label>
          <input className="input" id="wEmail" name="email" type="email" required />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="wLang">Language of the piece</label>
          <select className="select" id="wLang" name="lang">
            <option>English</option>
            <option>नेपाली (Nepali)</option>
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="wCat">Subject</label>
          <select className="select" id="wCat" name="subject">
            <option>Politics</option>
            <option>Economics</option>
            <option>International affairs</option>
            <option>Society</option>
            <option>Sports</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="wPitch">The argument, in two sentences</label>
        <textarea className="textarea" id="wPitch" name="pitch" required />
      </div>
      <div className="field">
        <label className="label" htmlFor="wEvidence">The evidence you would cite</label>
        <textarea className="textarea" id="wEvidence" name="evidence" required />
      </div>
      <div className="field">
        <label className="label" htmlFor="wBio">A line about you</label>
        <input className="input" id="wBio" name="bio" required />
      </div>
      <div className="field">
        <label className="label" htmlFor="wDraft">Draft link or attached text</label>
        <input className="input" id="wDraft" name="draft" placeholder="Optional. A link or a file name is enough at this stage." />
      </div>
      <div className="field">
        <label className="label" htmlFor="wSign">
          <input id="wSign" name="original_signoff" type="checkbox" required /> This is my own work, and I have told the desk where it has appeared before.
        </label>
      </div>
      <p className="hint">The desk answers every pitch within five working days. Nothing publishes before you sign off the final text.</p>
      <div className="actions">
        <SendBtn busy={busy}>Send the pitch</SendBtn>
      </div>
    </form>
  );
}

const BOOKING_ACK =
  'Thank you. The desk answers booking mail within two working days with dates and a rate card.';

export function BookingForm() {
  const { busy, send } = useSender(BOOKING_ACK);
  return (
    <form
      className="block"
      onSubmit={(e) => {
        const d = new FormData(e.currentTarget);
        const lines = [
          `Slot: ${d.get('slot')}`,
          `Run dates: ${d.get('run') || '(not set)'}`,
          '',
          'What is being advertised:',
          String(d.get('note') || ''),
        ];
        return send(e, `An advertising booking: ${d.get('slot')}`, lines.join('\n'));
      }}
    >
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="adName">Organisation and contact name</label>
          <input className="input" id="adName" name="name" required />
        </div>
        <div className="field">
          <label className="label" htmlFor="adEmail">Email</label>
          <input className="input" id="adEmail" name="email" type="email" required />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="adSlot">Which slot</label>
          <select className="select" id="adSlot" name="slot">
            <option>Slot 1, under the lead</option>
            <option>Slot 2, inside the piece</option>
            <option>Slot 3, the column</option>
            <option>Sponsored article</option>
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="adRun">Run dates</label>
          <input className="input" id="adRun" name="run" placeholder="For example: 01 Jan to 31 Jan 2027" />
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="adNote">What is being advertised</label>
        <textarea className="textarea" id="adNote" name="note" required />
      </div>
      <div className="actions">
        <SendBtn busy={busy}>Ask for dates</SendBtn>
      </div>
    </form>
  );
}

/* contact.html posts to the desk's own door: the prototype's cName/cEmail/cKind/cBody
   fields go out as {name, email, subject, message}; the link field stays on the page only. */
export function ContactForm() {
  const { busy, send } = useSender(
    'Sent. The desk answers in working days, and a correction goes on the article rather than in a private reply.',
  );
  return (
    <form
      className="block"
      onSubmit={(e) => {
        const d = new FormData(e.currentTarget);
        return send(
          e,
          String(d.get('subject') || 'Something else'),
          `${String(d.get('message') || '')}\n\nPiece: ${String(d.get('link') || '(none)')}`,
        );
      }}
    >
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="cName">Your name</label>
          <input className="input" id="cName" name="name" required />
        </div>
        <div className="field">
          <label className="label" htmlFor="cEmail">Email for the reply</label>
          <input className="input" id="cEmail" name="email" type="email" required />
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="cKind">What this is about</label>
        <select className="select" id="cKind" name="subject" style={{ maxWidth: 320 }}>
          <option>A correction</option>
          <option>An image or text right</option>
          <option>A complaint about an advert</option>
          <option>Feedback to a writer</option>
          <option>Something else</option>
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="cLink">Link to the piece, if there is one</label>
        <input className="input" id="cLink" name="link" type="url" placeholder="https://" />
      </div>
      <div className="field">
        <label className="label" htmlFor="cBody">Your message</label>
        <textarea className="textarea" id="cBody" name="message" required />
      </div>
      <div className="actions">
        <SendBtn busy={busy}>Send to the desk</SendBtn>
      </div>
    </form>
  );
}

/* The about page's demo creative: the prototype toasts the note filed on the button. */
export function AdDemoCta({ note, children }: { note: string; children: React.ReactNode }) {
  const { toast } = useEdition();
  return (
    <button className="ad-cta" type="button" data-ad={note} onClick={() => toast(`Demo creative. ${note}`)}>
      {children}
    </button>
  );
}
