import { HOME_TAGS } from "@/lib/i18n";
import { River } from "@/components/River";
import { AdSlot1, Aside } from "@/components/aside";
import { InBriefBand, MostReadBand, Ticker } from "@/components/home";

export default function HomePage() {
  return (
    <main className="wrap home" id="main">
      <Ticker />
      <div className="layout layout--2">
        <section>
          <div className="bands"><MostReadBand /><InBriefBand /></div>
          <River
            rail="row"
            tags={HOME_TAGS}
            pool="all"
            initialTag="opinion"
            showSubs={true}
            underLeadAd={<AdSlot1 />}
            endNote="That is everything under this filter. The archive holds the rest."
            moreLabel="Load older"
          />
        </section>
        <Aside />
      </div>
    </main>
  );
}
