import { NEWS_TAGS, River } from "@/components/River";
import { AdSlot1, MostReadAside } from "@/components/aside";

export const metadata = {
  title: "News. NNA Media Nepal",
  description:
    "Reported news from the NNA Media Nepal news desk, with Sports and the sub-sections the news desk opens.",
};

export default function NewsPage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="समाचार डेस्क">The news desk</p>
        <h1 data-ne="समाचार">News</h1>
      </div>

      <div className="layout layout--2">
        <section>
          <River
            initialTag="news"
            tags={NEWS_TAGS}
            pool="news"
            underLeadAd={<AdSlot1 />}
            endNote="That is every news item we have run. The archive holds the rest."
            moreLabel="Load older"
          />
        </section>
        <MostReadAside />
      </div>
    </main>
  );
}
