import type { Metadata } from 'next';
import { PieceDetail, apiUrl, imgSrc } from '@/lib/config';
import { ReadPage } from '@/components/reading';
import { absUrl, pieceJsonLd, shareDescription } from '@/lib/seo';

/* The piece is served fresh on every request (the desk may change it any minute) and the
   share card needs the real title before anything streams, so this route blocks on purpose. */
export const instant = false;

/* A reader reaching this page must be told one of three different things, and the old code
   collapsed the last two into "Nothing is published". A missing address is a real 404; an
   unreachable desk (a cold or briefly busy backend) is not, and blaming the link sends the
   reader off to the front page for nothing. */
type Loaded =
  | { status: 'found'; piece: PieceDetail }
  | { status: 'missing' }
  | { status: 'unreachable' };

async function loadPiece(slug: string): Promise<Loaded> {
  /* The route hands the address over still percent-encoded, so encoding it again here
     double-encodes a Devanagari or CJK slug and the desk answers 404 for a piece that is
     on the floor. Bring it back to the true slug, then encode exactly once. */
  let seg = slug;
  try {
    seg = decodeURIComponent(slug);
  } catch {
    /* A stray % that will not decode is the slug itself; send it as it arrived. */
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(apiUrl(`/api/pieces/${encodeURIComponent(seg)}/`), { cache: 'no-store' });
      if (res.status === 404) return { status: 'missing' };
      if (!res.ok) {
        if (attempt === 0) continue;
        return { status: 'unreachable' };
      }
      return { status: 'found', piece: (await res.json()) as PieceDetail };
    } catch {
      if (attempt === 0) continue;
      return { status: 'unreachable' };
    }
  }
  return { status: 'unreachable' };
}

/* A pasted link has to show the story before anybody clicks it: the title, the dek and the
   photograph travel in the share card (requirement 4.9). */
export async function generateMetadata({ params }: PageProps<'/article/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const loaded = await loadPiece(slug);
  if (loaded.status !== 'found') return { title: 'Not found. NNA Media Nepal' };
  const piece = loaded.piece;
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

/* The desk answered, but not with the story: the address is not published, so the link is
   right, the desk is briefly out. Saying so keeps a reader from hunting a phantom typo. */
function Unreachable() {
  return (
    <p className="empty">
      The desk is briefly unreachable, so this piece could not be read just now. The address is fine. Try
      again in a moment, or start from the <a href="/">front page</a>.
    </p>
  );
}

export default async function ArticlePage({ params }: PageProps<'/article/[slug]'>) {
  const { slug } = await params;
  const loaded = await loadPiece(slug);
  const piece = loaded.status === 'found' ? loaded.piece : null;
  return (
    <main className="wrap" id="main">
      {piece ? (
        <>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pieceJsonLd(piece) }} />
          <ReadPage piece={piece} />
        </>
      ) : loaded.status === 'unreachable' ? (
        <Unreachable />
      ) : (
        <NotFound />
      )}
    </main>
  );
}
