import { csrfToken } from './api';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

let deskCallsInFlight = 0;
const deskTrafficWatchers = new Set<() => void>();
const DESK_TRAFFIC_SKIP = ['/api/desk/bell', '/api/clock'];

function emitDeskTraffic() {
  deskTrafficWatchers.forEach((fn) => fn());
}

export function deskTraffic(): number {
  return deskCallsInFlight;
}

export function onDeskTraffic(fn: () => void): () => void {
  deskTrafficWatchers.add(fn);
  return () => {
    deskTrafficWatchers.delete(fn);
  };
}

/* A button whose handler fired a write and walked away without awaiting it still
   keeps its spinner until the requests behind it go quiet. */
export async function waitForDeskQuiet(timeoutMs = 15000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (deskCallsInFlight === 0) {
      await new Promise((r) => setTimeout(r, 160));
      if (deskCallsInFlight === 0) return;
    } else {
      await new Promise((r) => setTimeout(r, 70));
    }
  }
}

/*
 * The desk's own door. Its path is relative on purpose: `next.config.ts` proxies
 * `/api/*` to the API host, so the sign-in cookies stay first-party instead of
 * becoming cross-site ones a browser refuses to send. A write echoes the csrf
 * cookie back in a header, which is how the API tells this tab from a form on
 * somebody else's page.
 */
export async function deskApi(path: string, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const extra = init.headers as Record<string, string> | undefined;
  if (extra) Object.assign(headers, extra);
  const method = (init.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') headers['X-CSRF-Token'] = csrfToken();
  const tracked = !DESK_TRAFFIC_SKIP.some((part) => path.indexOf(part) !== -1);
  if (tracked) {
    deskCallsInFlight += 1;
    emitDeskTraffic();
  }
  try {
    return await fetch(path, { ...init, headers, credentials: 'include' });
  } finally {
    if (tracked) {
      deskCallsInFlight -= 1;
      emitDeskTraffic();
    }
  }
}

/**
 * A picture going up to the desk's upload door.
 *
 * No content type is named here: a multipart body carries its own boundary and the
 * browser has to be the one that writes it, which a hand-set header would overwrite.
 */
export async function deskUpload(file: File): Promise<{ url: string; name: string }> {
  deskCallsInFlight += 1;
  emitDeskTraffic();
  try {
    const body = new FormData();
    body.append('file', file);
    const res = await fetch('/api/desk/upload/', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrfToken() },
      credentials: 'include',
      body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(String(data.detail || 'The picture could not be filed.'));
    return data as { url: string; name: string };
  } finally {
    deskCallsInFlight -= 1;
    emitDeskTraffic();
  }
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
  author_photo?: string;
  place: string;
  lang: string;
  texts?: Record<string, { title: string; dek: string }>;
  translation_of: number | null;
  mins: number;
  mins_locked: boolean;
  views: number;
  img: string;
  alt: string;
  credit: string;
  clickable?: boolean;
  font_family?: string;
  font_size?: string;
  headline_size?: string;
  headline_weight?: string;
  body_size?: string;
  ads_every: number;
  no_ads: boolean;
  ads_enabled?: boolean;
  featured?: boolean;
  trending?: boolean;
  in_letter?: boolean;
  no_push?: boolean;
  translate_on_publish?: boolean;
  writer_signoff?: boolean;
  published?: boolean;
  published_at?: string | null;
  correction?: string;
  correction_at?: string | null;
  expires_at: string | null;
  when: string;
  time?: string;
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
  url?: string;
  adsense_code?: string;
}

export function pieceHref(p: { kind: string; slug: string }): string {
  return p.kind === 'news' ? `/news/${p.slug}` : `/article/${p.slug}`;
}

/** A cover's address. A filed upload carries its own path and is used as it stands; a
    bare name is a picture from the site's own image folder (2.5). */
export function imgSrc(img: string): string | null {
  if (!img) return null;
  if (img.startsWith('/') || img.startsWith('http://') || img.startsWith('https://')) return img;
  return `/img/${img}.jpg`;
}

export interface RiverResponse {
  lead: Piece | null;
  items: Piece[];
  page: number;
  size?: number;
  hasMore: boolean;
  total: number;
}

export type AdsSlots = Record<string, AdCreative>;

let adsRead: Promise<AdsSlots> | null = null;

/* One read of the ad board per page: every band, rail and in-piece slot shares it
   instead of each asking the API for the same four creatives. */
export function adsSlots(): Promise<AdsSlots> {
  if (typeof window === 'undefined') return Promise.resolve({});
  if (!adsRead) {
    adsRead = fetch(apiUrl('/api/ads/'))
      .then((r) => (r.ok ? r.json() : { slots: {} }))
      .then((d: { slots?: AdsSlots }) => d.slots || {})
      .catch(() => {
        adsRead = null;
        return {};
      });
  }
  return adsRead;
}
