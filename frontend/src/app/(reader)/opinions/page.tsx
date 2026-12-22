import { River } from "@/components/River";
import { OpinionsAside } from "@/components/aside";

export const metadata = {
  title: "Opinion. News247",
  description:
    "Editorials, opinion pieces, commentary and guest contributions on politics, economics, international affairs and society.",
};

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
      </div>

      <div className="layout layout--2">
        <section>
          <River
            tags={SUBJECT_TAGS}
            showSubs={false}
            pool="opinion"
            endNote="That is every opinion we have run this month. The archive holds the rest."
            moreLabel="Load older"
          />
        </section>
        <OpinionsAside />
      </div>
    </main>
  );
}
