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
   reader is offered one "Current affairs" door on the main rail. */
const SUBJECT_TAGS: [string, string, string?][] = [
  ['all', 'Everything', 'सबै'],
  ['cat:Politics', 'Politics', 'राजनीति'],
  ['cat:Economics', 'Economics', 'अर्थतन्त्र'],
  ['cat:International', 'International affairs', 'अन्तर्राष्ट्रिय'],
  ['cat:Society', 'Society', 'समाज'],
  ['cat:Sports', 'Sports', 'खेल'],
];

export default function OpinionsPage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="प्रकाशन">The publication</p>
        <h1 data-ne="विचार">Opinion</h1>
        <p className="sub" data-ne="News247 वास्तवमै यसकै लागि छ। सम्पादकीय, हस्ताक्षरित स्तम्भ, टिप्पणी र अतिथि लेख, प्रत्येकमा एउटा फोटो र पाठकले मागेको अनुवाद। कुन लेख माथि बस्छ भन्ने निर्णय डेस्कको हो।">This is what News247 exists for. Editorials, signed columns, commentary and guest contributions, each with one photograph and a translation the reader asks for. The desk chooses what sits at the top.</p>
      </div>

      <div className="layout layout--2">
        <section>
          <River
            tags={SUBJECT_TAGS}
            showSubs={false}
            pool="articles"
            endNote="That is every article we have run this month. The archive holds the rest."
            moreLabel="Load older"
            authoredLead={<AuthoredLead />}
            beforeTitle={(
              <p className="hint" style={{ marginBottom: '8px' }}>
                <span data-ne="लेबलहरू:">Labels:</span>{' '}
                <a className="chip" href="/search?q=editorial" data-ne="सम्पादकीय">Editorial</a>{' '}
                <a className="chip" href="/search?q=opinion" data-ne="विचार">Opinion</a>{' '}
                <a className="chip" href="/search?q=commentary" data-ne="टिप्पणी">Commentary</a>{' '}
                <a className="chip" href="/search?q=guest" data-ne="अतिथि लेख">Guest contribution</a>
              </p>
            )}
          />
        </section>
        <OpinionsAside />
      </div>
    </main>
  );
}
