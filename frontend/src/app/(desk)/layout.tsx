import type { Metadata } from "next";
import "../globals.css";
import "../../styles/news247.css";
import { EditionProvider } from "@/components/Edition";
import { SessionProvider } from "@/lib/session";

export const metadata: Metadata = {
  title: "NNA Media Nepal · Publishing desk",
  description: "The NNA Media Nepal publishing desk: compose, schedule, keep history, seats, ad slots and alerts.",
  robots: { index: false, follow: false },
};

/* The desk keeps the theme the reader chose, but never the reader's language chrome:
   the console is English chrome with Nepali pairs beside the fields it edits. */
const prePaint = `(function () {
  try {
    var t = localStorage.getItem('news247.theme');
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
  } catch (e) {}
  document.documentElement.lang = 'en';
})();`;

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="admin-body">
        <script dangerouslySetInnerHTML={{ __html: prePaint }} />
        <EditionProvider>
          <SessionProvider>
            {children}
          </SessionProvider>
        </EditionProvider>
      </body>
    </html>
  );
}
