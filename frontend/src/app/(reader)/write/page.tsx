import type { Metadata } from 'next';
import { PitchForm } from '@/components/pageforms';

export const metadata: Metadata = {
  title: 'Write for us. NNA Media Nepal',
  description: 'How to pitch a guest contribution to the NNA Media Nepal opinion desk.',
};

export default function WritePage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow">Guest contributions</p>
        <h1>Write for us</h1>
        <p className="sub">We pay nothing and we take a small number of pieces from writers outside the desk. What we ask for is a claim, evidence, and a reader who is not already convinced.</p>
      </div>

      <div className="layout layout--2">
        <section className="prose-lite">
          <h2>What fits</h2>
          <ul>
            <li>Politics, economics, international affairs, society and sports. If the piece needs a paragraph of background before it can argue, it belongs on a news item instead, and the desk can publish that as news rather than opinion.</li>
            <li>700 to 1200 words. Longer pieces run when the argument cannot be shorter, not when it is merely long.</li>
            <li>Your own analysis or your own reporting. We do not rewrite another outlet&apos;s work, and we will not publish a piece that does.</li>
            <li>One photograph if you hold the rights to it, with a credit line. Otherwise the desk chooses.</li>
          </ul>

          <h2>How the pitch goes</h2>
          <p>Send the argument in two sentences, the evidence you intend to use, and who you are. The desk answers every pitch within five working days. Nothing runs without your sign-off on the final text, and the label on your piece says <em>Guest contribution</em> so a reader knows whose view it is.</p>
          <p>We publish in the language you write in. If you write in Nepali, your Nepali text stays the original on the record; readers in other editions see your piece in their chosen language once a saved translation has been reviewed and approved by the desk, with your original governing on any difference.</p>

          <h2>Send it</h2>
          <PitchForm />
        </section>

        <aside className="aside">
          <div className="panel">
            <h4>Before you write</h4>
            <p>Read two pieces on the <a href="/opinions">Opinion page</a>. If you would not argue with either of them, this is probably the wrong shape for what you have.</p>
          </div>
          <div className="panel">
            <h4>We will not</h4>
            <ul className="list">
              <li><a href="/about#disclaimer">Take a fee to publish</a><span>Sponsored pieces are marked, and never called opinion</span></li>
              <li><a href="/about#independence">Run a piece an advertiser reviewed</a><span>The desk reads it first and last</span></li>
              <li><a href="/opinions">Publish a rewrite</a><span>Original work only, and other people&apos;s work is labelled</span></li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
