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
