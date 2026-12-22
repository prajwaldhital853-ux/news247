import { NEWS_TAGS, River } from "@/components/River";
import { MostReadAside } from "@/components/aside";

export const metadata = {
  title: "News. News247",
  description:
    "Reported news from the News247 desk, with Sports and the sub-sections the news desk opens.",
};

export default function NewsPage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="समाचार डेस्क">The news desk</p>
        <h1 data-ne="समाचार">News</h1>
        <p className="sub" data-ne="समाचार डेस्कका समाचार, खेल र अन्य उपविभागसहित।">Reported items from the news desk, with Sports and the sub-sections our news editors open.</p>
      </div>

      <div className="layout layout--2">
        <section>
          <River
            initialTag="news"
            tags={NEWS_TAGS}
            pool="news"
            endNote="That is every news item we have run. The archive holds the rest."
            moreLabel="Load older"
          />
        </section>
        <MostReadAside />
      </div>
    </main>
  );
}
