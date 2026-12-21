import { River } from "@/components/River";
import { AdSlot1, Aside } from "@/components/aside";
import { InBriefBand, MostReadBand, Ticker } from "@/components/home";

/* The front story the page authors: the desk's filter writes its own lead beside it and
   replaces this one while a filter is active, rather than sitting beside it. */
function AuthoredLead() {
  return (
    <article className="feature" id="featureBase">
      <p className="kicker-row">
        <span className="kicker" data-ne="विचार">Opinion</span>
        <span className="cat" data-ne="राजनीति">Politics</span>
        <span className="chip chip--breaking" data-ne="ब्रेकिङ">Breaking</span>
      </p>
      <h2><a href="/article/kathmandu-keeps-paying-for-water-it-never-receives" data-ne="काठमाडौँले कहिल्यै नपाउने पानीको भुक्तानी गरिरहेको छ">Kathmandu keeps paying for water it never receives</a></h2>
      <p className="dek" data-ne="दशकौँदेखिको महसुल, तीन अधुरा योजना, र त्यो फरकको जवाफ दिने कुनै कार्यालय छैन।">Two decades of tariffs, three unfinished schemes, and no office that answers for the gap between them.</p>
      <a className="shot" href="/article/kathmandu-keeps-paying-for-water-it-never-receives">
        <img src="/img/tanker.jpg" alt="A water tanker parked on a Kathmandu street" />
        <span data-ne="यातक्खा बहालमा पानी ट्यांकर">A tanker at Yatkha Bahal</span>
      </a>
      <span className="credit">Photograph: Immanuelle, Wikimedia Commons (CC BY 4.0)</span>
      <p className="foot-row">
        <span className="meta">R. Shrestha <span className="dot">.</span> 14 Dec 2026 <span className="dot">.</span> <span data-ne="७ मिनेट">7 min</span></span>
        <span className="views">1.2k <span data-ne="पठन">reads</span></span>
      </p>
    </article>
  );
}

export default function HomePage() {
  return (
    <main className="wrap home" id="main">
      <Ticker />
      <River
        rail="strip"
        endNote="That is every piece we have run. The archive holds the rest."
        authoredLead={<AuthoredLead />}
        beforeTitle={<><AdSlot1 /><div className="bands"><MostReadBand /><InBriefBand /></div></>}
        aside={<Aside />}
      />
    </main>
  );
}
