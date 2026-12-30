import type { Metadata } from "next";
import "../globals.css";
import "../../styles/news247.css";
import { EditionProvider } from "@/components/Edition";
import { Masthead } from "@/components/Masthead";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "NNA Media Nepal. Opinion and News.",
  description:
    "NNA Media Nepal is an independent opinion publication with a daily news desk on www.news-24.today. Opinions and News in seven languages, one photograph each.",
  metadataBase: new URL("https://www.news-24.today"),
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "News247", statusBarStyle: "default" },
  alternates: { canonical: "/" },
  openGraph: {
    siteName: "NNA Media Nepal",
    type: "website",
    url: "https://www.news-24.today/",
    title: "NNA Media Nepal. Opinion and News.",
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
    var onDesk = window.location.pathname.indexOf('/admin') === 0;
    var l = onDesk ? 'en' : localStorage.getItem('news247.lang');
    if (l === 'en' || l === 'ne' || l === 'hi' || l === 'zh' || l === 'es' || l === 'ru' || l === 'fr') {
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;600;700&family=Noto+Sans+SC:wght@400;500;700&family=Noto+Serif:wght@400;600;700&display=swap"
        />
      </head>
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
