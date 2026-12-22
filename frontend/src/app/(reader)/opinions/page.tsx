import { River } from "@/components/River";
import { OpinionsAside } from "@/components/aside";

export const metadata = {
  title: "Opinion. News247",
  description:
    "Editorials, opinion pieces, commentary and guest contributions on politics, economics, international affairs and society.",
};

/* The front story the subject row above picks, so the top of the page turns with the
   filter instead of staying put while the list below moves. */
function AuthoredLead() {
  return (
    <article className="feature" id="featureBase">
      <p className="kicker-row">
        <span className="kicker" data-ne="डेस्कले छानेको">Featured by the desk</span>
        <span className="cat" data-ne="राजनीति">Politics</span>
      </p>
      <h2><a href="/article/coalitions-are-not-a-policy-they-are-a-delay" data-ne="गठबन्धन नीति होइन, गठबन्धन भनेको ढिलाइ हो">Coalitions are not a policy. They are a delay.</a></h2>
      <p className="dek" data-ne="प्रत्येक प्रदेशमा त्यस्तो प्रतिबद्धताको बजेट लाइन छ जसको उदाहरण अब कसैले देखाउन सक्दैन।">Every province carries a budget line for a promise nobody can point to any more.</p>
      <a className="shot" href="/article/coalitions-are-not-a-policy-they-are-a-delay">
        <img src="/img/city.jpg" alt="Kathmandu seen from a hill" />
        <span data-ne="हत्तिबानबाट उपत्यका">The valley from Hattiban</span>
      </a>
      <p className="foot-row">
        <span className="meta">B. Thapa <span className="dot">.</span> 08 Dec 2026 <span className="dot">.</span> <span data-ne="६ मिनेट">6 min</span></span>
        <span className="views">1.5k <span data-ne="पठन">reads</span></span>
      </p>
    </article>
  );
}

/* The opinion line marks a column by its own subject, sports included, even though the
   reader is offered one "Current affairs" door on the main rail. The marks are the
   Opinion desk's own names for them (2.3), not the news beats underneath. */
const SUBJECT_TAGS: [string, string, string?][] = [
  ['all', 'Everything', 'सबै'],
  ['cat:Politics', 'Opinion politics', 'विचार राजनीति'],
  ['cat:Economics', 'Opinion economics', 'विचार अर्थतन्त्र'],
  ['cat:International', 'Opinion international affairs', 'विचार अन्तर्राष्ट्रिय'],
  ['cat:Society', 'Opinion society', 'विचार समाज'],
  ['cat:Sports', 'Opinion sports', 'विचार खेल'],
];

export default function OpinionsPage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="प्रकाशन">The publication</p>
        <h1 data-ne="विचार">Opinion</h1>
        <p className="sub" data-ne="राजनीति, अर्थतन्त्र, अन्तर्राष्ट्रिय, समाज र खेलका हस्ताक्षरित विचार लेखहरू, प्रत्येकमा एउटा तस्बिर। लेखको विषय विचार सम्पादकले टिप्छन्।">Signed opinion columns on politics, economics, international affairs, society and sports, each with one photograph. The opinion editor marks the subject of every column.</p>
      </div>

      <div className="layout layout--2">
        <section>
          <River
            tags={SUBJECT_TAGS}
            showSubs={false}
            pool="opinion"
            endNote="That is every opinion we have run this month. The archive holds the rest."
            moreLabel="Load older"
            authoredLead={<AuthoredLead />}
          />
        </section>
        <OpinionsAside />
      </div>
    </main>
  );
}
