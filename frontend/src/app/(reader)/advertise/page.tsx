import type { Metadata } from 'next';
import { BookingForm } from '@/components/pageforms';

export const metadata: Metadata = {
  title: 'Advertise with us. NNA Media Nepal',
  description:
    'Three advertising slots per page, each switchable from the desk, and sponsored articles that are marked as such.',
};

export default function AdvertisePage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow">Slots and sponsored pieces</p>
        <h1>Advertise with us</h1>
        <p className="sub">Three positions on a page, never more. You can send your own banner or your AdSense code, and the desk can close any slot on any section without touching a line of the site.</p>
      </div>

      <div className="layout layout--2">
        <section className="prose-lite">
          <div className="cols">
            <div className="tile">
              <h3>Slot 1. Under the lead</h3>
              <p>A wide band on the home page and at the top of an article. Reads as part of the page rather than as a popup.</p>
              <p className="meta">728 by 90 on desktop, 320 by 100 on phone.</p>
            </div>
            <div className="tile">
              <h3>Slot 2. Inside the piece</h3>
              <p>One placement between paragraphs, after the argument has already begun. Never above the headline.</p>
              <p className="meta">Responsive in-page unit.</p>
            </div>
            <div className="tile">
              <h3>Slot 3. The column</h3>
              <p>The right column on desktop. On a phone it sits below the river, so nobody has to scroll past it to read.</p>
              <p className="meta">300 by 250, and it does not follow you down the page.</p>
            </div>
            <div className="tile">
              <h3>Sponsored article</h3>
              <p>A paid piece runs with the label <em>Sponsored</em> in its row and in the letter, and is filed under News or a subject rather than under Editorial, Opinion or Commentary. It is written by the payer or by us, and the label stays whatever the deal is.</p>
            </div>
          </div>

          <h2>Formats we accept</h2>
          <p>Static banner images, your own HTML for an ad served elsewhere, or an AdSense unit code pasted into the desk. Nothing that autoplays sound, nothing that covers the article, no popups, and no ad above the headline. One photograph stays with each piece, which is why an ad never pretends to be a photo.</p>

          <h2>What we will not run</h2>
          <p>Currency schemes, miracle health claims, anything aimed at children, and political advertising presented as news. An advertiser cannot see an article before it is published and cannot have one removed after.</p>

          <h2>Rates</h2>
          <p>Every campaign is priced on the slot, the run length and the season, so there is no fixed table printed here. Write to the desk with the slot you want and how long you want it, and you get the current rate card by return. A sponsored article is priced separately and is always labelled as paid content.</p>

          <h2>Reach the desk directly</h2>
          <p>Rate questions and bookings reach a person directly at <a href="mailto:desk@news-24.today">desk@news-24.today</a>, or through the booking form below, which lands in the same desk inbox. Nothing on this page goes to a middleman or an agency.</p>

          <h2>Booking</h2>
          <BookingForm />
        </section>

        <aside className="aside">
          <div className="panel">
            <h4>Why the count stays at three</h4>
            <p>Google has no fixed cap on units per page any more; its rule is about placement and about ads that catch a click by accident. Three is our own limit, and the desk can close a slot on one section only.</p>
          </div>
          <div className="panel">
            <h4>Until AdSense arrives</h4>
            <p>A new site is usually approved after it has real content and some age on its own domain. Slots run your own banners in the meantime, so an empty box never shows on the page.</p>
          </div>
          <div className="ad ad--tall"><span>This is slot 3. Same box, your banner.</span></div>
        </aside>
      </div>
    </main>
  );
}
