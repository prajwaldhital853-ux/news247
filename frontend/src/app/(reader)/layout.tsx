import type { Metadata } from "next";
import "../globals.css";
import "../../styles/news247.css";
import { EditionProvider } from "@/components/Edition";
import { Masthead } from "@/components/Masthead";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "News247. Opinion first, news beside it.",
  description:
    "News247 is an independent opinion publication with a daily news desk. Columns and news in six languages, one photograph each.",
  metadataBase: new URL("https://www.news-24.today"),
  alternates: { canonical: "/" },
  openGraph: {
    siteName: "News247",
    type: "website",
    url: "https://www.news-24.today/",
    title: "News247. Opinion first, news beside it.",
  },
  verification: process.env.GOOGLE_SITE_VERIFICATION
    ? { google: process.env.GOOGLE_SITE_VERIFICATION }
    : undefined,
  icons: {
    icon: [
      { url: "/icon.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180" }],
  },
};

/* The theme is chosen before the first paint: a page that flashes white and then
   settles dark reads as a bug, not as a setting. The edition is read the same way so
   fonts and tracking settle before the first line paints. */
const prePaint = `(function () {
  try {
    var t = localStorage.getItem('news247.theme');
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
    var l = localStorage.getItem('news247.lang');
    if (l === 'ne' || l === 'hi' || l === 'zh' || l === 'es' || l === 'fr') {
      document.documentElement.lang = l;
      document.documentElement.classList.add('lang-' + l);
      document.documentElement.dir = 'ltr';
    }
  } catch (e) {}
})();`;

export default function ReaderLayout({ children }: { children: React.ReactNode }) {
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: prePaint }} />
        {gaId && (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`} />
            <script dangerouslySetInnerHTML={{ __html: `window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', ${JSON.stringify(gaId).replace(/</g, '\\u003c')});` }} />
          </>
        )}
        <EditionProvider>
          <a className="skip" href="#main" data-ne="कथाहरूसम्म जानुहोस्">Skip to the stories</a>
          <Masthead />
          {children}
          <Footer />
        </EditionProvider>
      </body>
    </html>
  );
}
