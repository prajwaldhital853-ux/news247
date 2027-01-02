import type { Metadata } from 'next';
import { ContactForm } from '@/components/pageforms';

export const metadata: Metadata = {
  title: 'Contact and corrections. NNA Media Nepal',
  description:
    'How to reach the NNA Media Nepal desk, report a correction, ask for an image credit to be fixed, or request a takedown.',
};

export default function ContactPage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow">One door, three addresses</p>
        <h1>Contact</h1>
        <p className="sub">There is no comment section on this site, so this is where a reader answers back. Mail is read by the desk, and a correction is printed on the article itself.</p>
      </div>

      <div className="layout layout--2">
        <section className="prose-lite">
          <div className="cols">
            <div className="tile">
              <h3>Corrections</h3>
              <p>Named, dated, and placed at the foot of the piece. We do not silently rewrite what we published.</p>
              <p className="meta">corrections@news-24.today</p>
            </div>
            <div className="tile">
              <h3>Rightsholders</h3>
              <p>An image or text used wrongly. Send the link and what you own. Removal does not wait for a legal notice.</p>
              <p className="meta">rights@news-24.today</p>
            </div>
            <div className="tile">
              <h3>Complaints</h3>
              <p>Anything about the desk, a writer, or an advert that broke our own rules.</p>
              <p className="meta">desk@news-24.today</p>
            </div>
            <div className="tile">
              <h3>Not answered here</h3>
              <p>Subscribers, saved pieces and alerts: the article letter carries an unsubscribe line in every issue, and a saved list is only on your own device so we cannot clear it for you.</p>
            </div>
          </div>

          <h2>Write to the desk</h2>
          <ContactForm />

          <p className="hint" style={{ marginTop: 16 }}>Published by NNA Media Nepal, Kathmandu, Nepal. Working days are Sunday to Friday. Mail sent to a writer&apos;s own address, where a piece prints one, does not reach the desk.</p>
        </section>

        <aside className="aside">
          <div className="panel">
            <h4>Why no comments</h4>
            <p>A comment board on a political site is a moderation job, and the liability for what strangers say is not worth the traffic. Write to us instead, and if a letter is worth publishing it runs as a guest contribution under its own label.</p>
          </div>
          <div className="panel">
            <h4>Elsewhere</h4>
            <ul className="list">
              <li><a href="/write">Write for us</a><span>Pitches to the opinion desk</span></li>
              <li><a href="/advertise">Advertise with us</a><span>Slots, banners, sponsored pieces</span></li>
              <li><a href="/about">About and legal</a><span>Independence, disclaimer, who runs the desk</span></li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
