import { PieceDetail, imgSrc } from './config';

const SITE_BASE = 'https://www.news-24.today';

export function absUrl(src: string | null): string {
  if (!src) return `${SITE_BASE}/icon.png`;
  return src.startsWith('http') ? src : `${SITE_BASE}${src.startsWith('/') ? '' : '/'}${src}`;
}

export function shareDescription(piece: PieceDetail): string {
  const dek = (piece.dek || '').trim();
  if (dek) return dek;
  const plain = (piece.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return plain ? (plain.length > 160 ? `${plain.slice(0, 157).trimEnd()}...` : plain) : piece.title;
}

export function pieceJsonLd(piece: PieceDetail): string {
  const url = `${SITE_BASE}${piece.kind === 'news' ? '/news/' : '/article/'}${piece.slug}`;
  const img = absUrl(imgSrc(piece.img));
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': piece.kind === 'news' ? 'NewsArticle' : 'Article',
    headline: piece.title,
    description: shareDescription(piece),
    image: [img],
    datePublished: piece.date_iso || piece.when || undefined,
    dateModified: piece.date_iso || undefined,
    author: [{ '@type': 'Person', name: piece.author || 'NNA Media Nepal' }],
    publisher: {
      '@type': 'Organization',
      name: 'NNA Media Nepal',
      url: SITE_BASE,
      logo: { '@type': 'ImageObject', url: `${SITE_BASE}/icon.png` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    url,
    inLanguage: piece.lang || 'en',
    isAccessibleForFree: true,
  };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
