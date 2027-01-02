import { River } from "@/components/River";
import { AdSlot1, OpinionsAside } from "@/components/aside";
import { HOME_TAGS } from "@/lib/i18n";

export const metadata = {
  title: "Opinions. NNA Media Nepal",
  description:
    "Editorials, opinion pieces, commentary and guest contributions on politics, economics, international relations, society and sports.",
};

/* 2.3: the Opinion sub-labels, followed by any extra sub-sections the Opinion Editor opens.
   1.5: two main buttons ride above them (Opinion, News), and the desk's own Editorial
   sub-section joins the sub-row from the river, like Politics or Economics. */
const SUBJECT_TAGS: [string, string, string?][] = [
  ['cat:Politics', 'Opinion politics', 'विचार राजनीति'],
  ['cat:Economics', 'Opinion economics', 'विचार अर्थतन्त्र'],
  ['cat:International', 'Opinion international relations', 'विचार अन्तर्राष्ट्रिय सम्बन्ध'],
  ['cat:Society', 'Opinion society', 'विचार समाज'],
  ['cat:Sports', 'Opinion Sports', 'विचार खेल'],
];

export default function OpinionsPage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="प्रकाशन">The publication</p>
        <h1 data-ne="विचार">Opinions</h1>
      </div>

      <div className="layout layout--2">
        <section>
          <River
            tags={[...HOME_TAGS, ...SUBJECT_TAGS]}
            showSubs={true}
            subPool="opinion"
            pool="opinion"
            underLeadAd={<AdSlot1 />}
            endNote="That is every opinion we have run. The archive holds the rest."
            moreLabel="Load older"
          />
        </section>
        <OpinionsAside />
      </div>
    </main>
  );
}
