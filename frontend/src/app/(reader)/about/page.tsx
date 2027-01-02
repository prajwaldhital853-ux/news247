import type { Metadata } from 'next';
import { AdDemoCta } from '@/components/pageforms';
import { Crew } from '@/components/taxonomy';

export const metadata: Metadata = {
  title: 'About us. NNA Media Nepal',
  description:
    'Who publishes NNA Media Nepal, how the desk works, editorial independence, and the legal disclaimer.',
};

export default function AboutPage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow">The publication</p>
        <h1>About us</h1>
        <p className="sub">NNA Media Nepal is an opinion publication with a daily news desk beside it. We publish a small number of pieces, each written by a person whose name is printed, with one photograph.</p>
      </div>

      <div className="layout layout--2">
        <section className="prose-lite" id="mission">
          <h2>What we publish</h2>
          <p>Two kinds of thing. Articles, which are editorials, signed opinion columns, commentary and guest contributions; and news items, which the desk reports and which carry no opinion in the text. The label above every headline tells you which one you are reading, and the label is not a decoration: an editorial speaks for the publication, a signed column speaks for its writer, and a guest contribution speaks for neither of us.</p>
          <p>The paper reads in seven editions: English, Nepali, Hindi, Chinese, Spanish, Russian and French. Pick one at the top of any page and the whole site follows it, including the dates and the numbers. A piece keeps the language it was filed in as its original. Where a saved translation into your edition has been reviewed, approved or published by the desk, you read that translation; translations are prepared with machine assistance and checked by the desk, and where a translation differs from the filed text, the original governs. Where no approved edition exists yet in your language, the page says so and offers the original only when you choose it.</p>

          <h2>How the desk is arranged</h2>
          <p id="staff">One super admin holds the publication, the settings and the staff seats. An opinion editor runs the articles and chooses what is featured on the Opinion page. News editors run the daily news line, and there are several of them on purpose, so that a single absence cannot stop the publication. Editors may schedule a piece in advance; the schedule is kept in Nepal time and the site says so out loud.</p>
          <p>Every published piece keeps its history. An editor who changes a headline can put the earlier one back, and the earlier text is never thrown away. Nothing on this site is deleted to solve a problem.</p>

          <Crew />

          <h2 id="independence">Editorial independence</h2>
          <p>The desk decides what runs. Owners, advertisers and sponsors do not see a piece before it is published and cannot pull it down afterwards. Where a subject involves the publication&apos;s own funding, we say so inside the piece.</p>
          <p>Money from an advertiser buys a place, never a voice. A paid article is marked <em>Sponsored</em> in its label row and in the letter, and a paid article is never filed under Editorial or Commentary. Advertising slots are switchable from the desk, and the same is true of the editions and the alerts.</p>
          <p>If we get a fact wrong, we correct it at the foot of the piece, name what was wrong, and keep the date of the first publication visible. We do not quietly rewrite history.</p>

          <h2 id="disclaimer">Legal disclaimer</h2>
          <p>Articles are the personal views of their writers and do not necessarily reflect the position of NNA Media Nepal. Nothing published here is legal, medical, investment or tax advice.</p>
          <p>Photographs are either taken for the publication, supplied with written permission by the person or office named in the caption, or used under a licence that permits it. The written permission or licence for every image is held on file with the desk before the picture goes up, and a credit is printed on the page. If a rightsholder believes an image or a text has been used wrongly, the contact page carries the address and a removal is made without waiting for a legal notice.</p>
          <p>Every piece keeps one URL across all seven language editions. Menus, buttons and labels follow the edition picker, and a saved translation is shown only once the desk has reviewed, approved or published it in the content management system. If a translation is still awaiting review, has been flagged after a change to the original, or has not been approved or published, the page says so plainly and offers the original only when you choose to read it. Advertiser copy is never auto-translated. Where a translation differs from the filed text, the original governs.</p>
          <p>External links are pointed at for context. We do not control them and we do not answer for what they say. Advertisements on this site are marked as such; a reader who clicks one is dealing with the advertiser, not with the publication.</p>
          <p>This site keeps no reader account, asks no reader to log in, and does not comment on what readers say about each other, because there are no comments. What it stores in a browser is small and limited to four things: the list of pieces you saved for yourself, the language edition you read in, the light or dark theme you picked, and the subjects you ticked for the free email letter. Nothing else is kept in your browser, and your saved list never leaves it.</p>

          <p className="hint" style={{ marginTop: 22 }}>Published by <strong>NNA Media Nepal</strong>, Kathmandu, Nepal. Contact, corrections and complaints: <a href="/contact">the contact page</a>.</p>
        </section>

        <aside className="aside">
          <div className="panel">
            <h4>Elsewhere</h4>
            <ul className="list">
              <li><a href="/write">Write for us</a><span>Guest contributions, 700 to 1200 words</span></li>
              <li><a href="/advertise">Advertise with us</a><span>Three slots per page, and sponsored articles</span></li>
              <li><a href="/contact">Contact and corrections</a><span>One address, answered in working days</span></li>
              <li><a href="/archive">Archive</a><span>By month and by day. Nothing deleted</span></li>
            </ul>
          </div>
          <div className="adslot">
            <p className="adtag"><i>Ad</i> Slot 3.</p>
            <div className="creative ad-tall">
              <span className="ph"><img src="/img/market.jpg" alt="" /></span>
              <span className="bd">
                <span className="ad-brand"><b>B</b> Bazaar Nepal</span>
                <span className="ad-head">A ward store&apos;s groceries at your door in ninety minutes.</span>
                <span className="ad-sub">The shop keeps the margin. The delivery boy is paid by the trip, not the hour.</span>
                <span className="fine">Direct listing. Advertising rates and the list of open slots sit on the advertise page.</span>
                <AdDemoCta note="a shopping-shaped tall unit; on a live site AdSense or a retailer feed replaces this creative.">Start an order</AdDemoCta>
              </span>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
