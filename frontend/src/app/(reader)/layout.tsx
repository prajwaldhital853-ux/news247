import type { Metadata } from "next";
import "../globals.css";
import "../../styles/news247.css";
import { EditionProvider } from "@/components/Edition";
import { Masthead } from "@/components/Masthead";
import { Footer } from "@/components/Footer";
import { TranslatePrompt } from "@/components/TranslatePrompt";

export const metadata: Metadata = {
  title: "News247. Opinion first, news beside it.",
  description:
    "News247 is an independent opinion publication with a daily news desk. Columns and news in four languages, one photograph each.",
  metadataBase: new URL("https://www.news-24.today"),
  alternates: { canonical: "/" },
  openGraph: {
    siteName: "News247",
    type: "website",
    url: "https://www.news-24.today/",
    title: "News247. Opinion first, news beside it.",
  },
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
};

/* The theme is chosen before the first paint: a page that flashes white and then
   settles dark reads as a bug, not as a setting. The edition is read the same way:
   an Urdu page that paints left to right and then turns throws every column about. */
const prePaint = `(function () {
  try {
    var t = localStorage.getItem('news247.theme');
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
    var l = localStorage.getItem('news247.lang');
    if (l === 'ne' || l === 'hi' || l === 'ur') {
      document.documentElement.lang = l;
      document.documentElement.classList.add('lang-' + l);
      if (l === 'ur') document.documentElement.dir = 'rtl';
    }
  } catch (e) {}
})();`;

export default function ReaderLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: prePaint }} />
        <EditionProvider>
          <a className="skip" href="#main" data-ne="कथाहरूसम्म जानुहोस्">Skip to the stories</a>
          <Masthead />
          {children}
          <Footer />
          <TranslatePrompt />
        </EditionProvider>
      </body>
    </html>
  );
}
