export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/* Every desk write carries the seat's JWT, and every one of them is JSON. */
export async function deskApi(token: string | null, path: string, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const extra = init.headers as Record<string, string> | undefined;
  if (extra) Object.assign(headers, extra);
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(apiUrl(path), { ...init, headers });
}

/* Who may press publish, and so who may feature a piece at the head of a list (5).
   Both halves of the desk read this one list: the composer and the library row. */
export const PUBLISHING_ROLES = ['owner', 'editor', 'opinion', 'news'];

export interface Piece {
  kind: 'article' | 'news';
  slug: string;
  label: string;
  subject: string;
  section: string;
  tags: string[];
  sponsored: boolean;
  title: string;
  dek: string;
  title_card: string;
  title_ne: string;
  dek_ne: string;
  kicker: string;
  author: string;
  place: string;
  lang: string;
  translation_of: number | null;
  mins: number;
  mins_locked: boolean;
  views: number;
  img: string;
  alt: string;
  credit: string;
  ads_every: number;
  no_ads: boolean;
  expires_at: string | null;
  when: string;
  date_iso: string;
}

export interface PairRow {
  id: number;
  lang: string;
  slug: string;
  kind: 'article' | 'news';
  title: string;
}

export interface PieceDetail extends Piece {
  body: string;
  pair: PairRow[];
}

export interface AdCreative {
  slot: number;
  position: string;
  state: string;
  brand: string;
  head: string;
  sub: string;
  cta: string;
  fine: string;
  ad_note: string;
  img: string;
  alt_text: string;
}

export function pieceHref(p: { kind: string; slug: string }): string {
  return p.kind === 'news' ? `/news/${p.slug}` : `/article/${p.slug}`;
}

export function imgSrc(img: string): string | null {
  return img ? `/img/${img}.jpg` : null;
}

export interface RiverResponse {
  lead: Piece | null;
  items: Piece[];
  page: number;
  hasMore: boolean;
  total: number;
}
