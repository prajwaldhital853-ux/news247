import type { Metadata } from 'next';
import { PieceDetail, apiUrl, imgSrc } from '@/lib/config';
import { ReadPage } from '@/components/reading';
import { absUrl, pieceJsonLd, shareDescription } from '@/lib/seo';

/* The piece is served fresh on every request (the desk may change it any minute) and the
   share card needs the real title before anything streams, so this route blocks on purpose. */
export const instant = false;

async function fetchPiece(slug: string): Promise<PieceDetail | null> {
  try {
    const res = await fetch(apiUrl(`/api/pieces/${encodeURIComponent(slug)}/`), { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as PieceDetail;
  } catch {
    return null;
  }
}

/* A pasted link has to show the story before anybody clicks it: the title, the dek and the
   photograph travel in the share card (requirement 4.9). */
export async function generateMetadata({ params }: PageProps<'/article/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const piece = await fetchPiece(slug);
  if (!piece) return { title: 'Not found. NNA Media Nepal' };
  const img = absUrl(imgSrc(piece.img));
  const desc = shareDescription(piece);
  return {
    title: `${piece.title}. NNA Media Nepal`,
    description: desc,
    alternates: { canonical: `/article/${piece.slug}` },
    openGraph: {
      type: 'article',
      siteName: 'NNA Media Nepal',
      title: piece.title,
      description: desc,
      url: `/article/${piece.slug}`,
      images: [{ url: img, alt: piece.alt || piece.title }],
      ...(piece.date_iso ? { publishedTime: piece.date_iso, modifiedTime: piece.date_iso } : {}),
      authors: piece.author ? [piece.author] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: piece.title,
      description: desc,
      images: [img],
    },
  };
}

function NotFound() {
  return (
    <p className="empty">
      Nothing is published at this address. The piece may have been taken down, or the link may be off by a
      letter. Start again from the <a href="/">front page</a>.
    </p>
  );
}

export default async function ArticlePage({ params }: PageProps<'/article/[slug]'>) {
  const { slug } = await params;
  const piece = await fetchPiece(slug);
  return (
    <main className="wrap" id="main">
      {piece ? (
        <>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pieceJsonLd(piece) }} />
          <ReadPage piece={piece} />
        </>
      ) : <NotFound />}
    </main>
  );
}
