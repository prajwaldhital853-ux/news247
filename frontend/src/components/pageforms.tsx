'use client';

import React from 'react';
import { useEdition } from './Edition';
import { apiUrl } from '@/lib/config';

/* write.html and advertise.html keep the prototype's mock: native validation, then the
   acknowledgement filed on the form itself (data-ack), then a reset. No mail is sent. */
export function PitchForm() {
  const { toast } = useEdition();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const ack = e.currentTarget.getAttribute('data-ack');
    toast(ack || '');
    e.currentTarget.reset();
  };
  return (
    <form className="block" data-ack="Pitch received. The opinion desk reads every one and answers within five working days." onSubmit={submit}>
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="wName">Your name</label>
          <input className="input" id="wName" required />
        </div>
        <div className="field">
          <label className="label" htmlFor="wEmail">Email</label>
          <input className="input" id="wEmail" type="email" required />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="wLang">Language of the piece</label>
          <select className="select" id="wLang">
            <option>English</option>
            <option>नेपाली (Nepali)</option>
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="wCat">Subject</label>
          <select className="select" id="wCat">
            <option>Politics</option>
            <option>Economics</option>
            <option>International affairs</option>
            <option>Society</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="wPitch">The argument, in two sentences</label>
        <textarea className="textarea" id="wPitch" required />
      </div>
      <div className="field">
        <label className="label" htmlFor="wDraft">Draft link or attached text</label>
        <input className="input" id="wDraft" placeholder="Optional. A link or a file name is enough at this stage." />
      </div>
      <div className="actions">
        <button className="btn" type="submit">Send the pitch</button>
      </div>
    </form>
  );
}

export function BookingForm() {
  const { toast } = useEdition();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const ack = e.currentTarget.getAttribute('data-ack');
    toast(ack || '');
    e.currentTarget.reset();
  };
  return (
    <form className="block" data-ack="Thank you. The desk answers booking mail within two working days with dates and a rate card." onSubmit={submit}>
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="adName">Organisation and contact name</label>
          <input className="input" id="adName" required />
        </div>
        <div className="field">
          <label className="label" htmlFor="adEmail">Email</label>
          <input className="input" id="adEmail" type="email" required />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="adSlot">Which slot</label>
          <select className="select" id="adSlot">
            <option>Slot 1, under the lead</option>
            <option>Slot 2, inside the piece</option>
            <option>Slot 3, the column</option>
            <option>Sponsored article</option>
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="adRun">Run dates</label>
          <input className="input" id="adRun" placeholder="For example: 01 Jan to 31 Jan 2027" />
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="adNote">What is being advertised</label>
        <textarea className="textarea" id="adNote" required />
      </div>
      <div className="actions">
        <button className="btn" type="submit">Ask for dates</button>
      </div>
    </form>
  );
}

/* contact.html posts to the desk's own door: the prototype's cName/cEmail/cKind/cBody
   fields go out as {name, email, subject, message}; the link field stays on the page only. */
export function ContactForm() {
  const { toast } = useEdition();
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = e.currentTarget;
    const d = new FormData(f);
    try {
      const res = await fetch(apiUrl('/api/contact/'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: d.get('name'),
          email: d.get('email'),
          subject: d.get('subject'),
          message: d.get('message'),
        }),
      });
      if (res.ok) {
        f.reset();
        toast('Sent. The desk answers in working days, and a correction goes on the article rather than in a private reply.');
        return;
      }
      const body = await res.json().catch(() => null);
      const detail = body && typeof body.detail === 'string' ? body.detail : null;
      toast(detail || 'The desk could not be reached. Try again.');
    } catch {
      toast('The desk could not be reached. Try again.');
    }
  };
  return (
    <form className="block" onSubmit={submit}>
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
        <input className="input" id="cLink" type="url" placeholder="https://" />
      </div>
      <div className="field">
        <label className="label" htmlFor="cBody">Your message</label>
        <textarea className="textarea" id="cBody" name="message" required />
      </div>
      <div className="actions">
        <button className="btn" type="submit">Send to the desk</button>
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
