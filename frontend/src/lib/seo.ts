import { PieceDetail, imgSrc } from './config';

const SITE_BASE = 'https://www.news-24.today';

export function pieceJsonLd(piece: PieceDetail): string {
  const url = `${SITE_BASE}${piece.kind === 'news' ? '/news/' : '/article/'}${piece.slug}`;
  const img = imgSrc(piece.img);
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': piece.kind === 'news' ? 'NewsArticle' : 'Article',
    headline: piece.title,
    description: piece.dek || undefined,
    datePublished: piece.date_iso || piece.when || undefined,
    dateModified: piece.date_iso || undefined,
    author: [{ '@type': 'Person', name: piece.author || 'News247' }],
    publisher: {
      '@type': 'Organization',
      name: 'News247',
      url: SITE_BASE,
      logo: { '@type': 'ImageObject', url: `${SITE_BASE}/icon.png` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    url,
    inLanguage: piece.lang || 'en',
    isAccessibleForFree: true,
  };
  if (img) data.image = [img.startsWith('http') ? img : SITE_BASE + img];
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
