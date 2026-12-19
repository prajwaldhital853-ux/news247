import { River } from "@/components/River";
import { MostReadAside } from "@/components/aside";

export const metadata = {
  title: "All stories. News247",
  description:
    "Every news item and opinion piece on News247, newest first, with one door to filter them.",
};

export default function AllStoriesPage() {
  return (
    <main className="wrap" id="main">
      <div className="head">
        <p className="eyebrow" data-ne="समाचार धारा">The river</p>
        <h1 data-ne="सबै कथाहरू">All stories</h1>
        <p className="sub" data-ne="समाचार र विचार लेख एकै धारमा, नयाँ पहिले। यस पृष्ठबाट केही पनि हटाइँदैन; पुरानो लेख संग्रहमा सर्छ।">News items and opinion pieces in one line, newest first. Nothing on this page is ever deleted. Older work moves to the archive.</p>
      </div>

      <div className="layout layout--2">
        <section>
          <River
            endNote="You have reached the end of the live river. The archive keeps everything older."
            moreLabel="Load older"
          />
        </section>
        <MostReadAside />
      </div>
    </main>
  );
}
