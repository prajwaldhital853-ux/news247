'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiUrl, deskApi, deskUpload, imgSrc, PUBLISHING_ROLES } from '@/lib/config';
import type { PieceDetail } from '@/lib/config';
import { ReadPage } from './reading';
import { useEdition } from './Edition';
import { AlertQueue, InboxPane, LibraryPane, ReadersPane, SectionsPane, TodayPane } from './desk-admin';
import { DashboardPane } from './desk-analytics';
import { AuditPane } from './desk-audit';
import { ConfirmButton, DeskButtonBusy, SkeletonRows } from './desk-ask';
import { HomepagePane, TaxonomyPane } from './desk-site';
import { RichEditor } from './desk-editor';
import { TranslationsPanel } from './desk-translations';
import { Pager } from './Pager';
import DeskSignIn from './desk-signin';
import { AccessPane } from './desk-access';
import { useSession } from '@/lib/session';
import type { DeskPiece } from './desk-admin';

/* ------------------------------------------------------------------ roles */

type Role = 'owner' | 'superadmin' | 'editor' | 'reporter' | 'contributor' | 'admanager' | 'opinion' | 'news';
type TabName =
  | 'dashboard'
  | 'today'
  | 'new'
  | 'scheduled'
  | 'library'
  | 'history'
  | 'sections'
  | 'homepage'
  | 'taxonomy'
  | 'ads'
  | 'alerts'
  | 'readers'
  | 'inbox'
  | 'editors'
  | 'activity';
type Src = 'idle' | 'api' | 'mock';

/* The seat decides which desks open. The owner keeps every door; the ad manager gets
   the ad desk and nothing else; a reporter or a contributor sees the writing rooms
   only (5). */
const PERMS: Record<Role, TabName[]> = {
  owner: ['dashboard', 'today', 'new', 'scheduled', 'library', 'history', 'sections', 'homepage', 'taxonomy', 'ads', 'alerts', 'readers', 'inbox', 'editors', 'activity'],
  superadmin: ['dashboard', 'editors', 'activity'],
  editor: ['dashboard', 'today', 'new', 'scheduled', 'library', 'history', 'sections', 'taxonomy', 'alerts', 'readers', 'inbox', 'activity'],
  reporter: ['today', 'new', 'library', 'history', 'inbox'],
  contributor: ['today', 'new', 'library', 'history', 'inbox'],
  admanager: ['dashboard', 'ads', 'activity'],
  opinion: ['today', 'new', 'scheduled', 'library', 'history', 'sections', 'taxonomy', 'alerts', 'readers', 'inbox'],
  news: ['today', 'new', 'scheduled', 'library', 'history', 'sections', 'taxonomy', 'inbox'],
};

const ROLE_NOTES: Record<Role, string> = {
  owner: 'Super admin: every desk and publishing line, and full authority over every seat including Administrator.',
  superadmin: 'Administrator: staff accounts below Administrator, Dashboard and Activity. Does not publish or feature.',
  editor: 'Editor: works both lines, approves what reporters file, and publishes.',
  reporter: 'Reporter: files news under their own byline. An editor decides what publishes.',
  contributor: 'Contributor: files opinion under their own byline. An editor decides what publishes.',
  admanager: 'Ad manager: owns the ad slots and nothing else.',
  opinion: 'Opinion editor: publishes articles and features them on the Opinion page. News is not this seat.',
  news: 'News editor: publishes news items and schedules them. Articles are not this seat.',
};

/* The seats the owner can hand out, by the value the API stores. */
const SEAT_ROLES: [string, string][] = [
  ['owner', 'Super admin'],
  ['superadmin', 'Administrator'],
  ['opinion', 'Opinion editor'],
  ['news', 'News editor'],
  ['reporter', 'Reporter (drafts only)'],
];

const SEAT_LABEL: Record<string, string> = {
  owner: 'Super admin',
  superadmin: 'Administrator',
  editor: 'Editor',
  reporter: 'Reporter / author',
  contributor: 'Contributor',
  admanager: 'Ad manager',
  opinion: 'Opinion editor',
  news: 'News editor',
};

const LOCKED_TITLE = 'Your role cannot open this desk.';

/* What each door opens, for the hover note under a seat's cursor (4). */
const TAB_NOTE: Record<TabName, string> = {
  dashboard: 'Opens the desk at a glance: what is filed, what is waiting and what is read today.',
  today: 'Opens the pieces with a moment on them today: what just went out and what is on the clock.',
  new: 'Opens the composer, where a piece is written and filed.',
  scheduled: 'Opens the pieces waiting for their moment, so a time can be moved or a schedule dropped.',
  library: 'Opens every piece the desk holds, with the filters and the row actions.',
  history: 'Opens what has been changed and who changed it, with the way back to any earlier state.',
  sections: 'Opens the news sub-sections, the doors a news editor opens by name.',
  homepage: 'Opens the front page arrangement: the ticker, the bands, what sits in each slot and the lead rule.',
  taxonomy: 'Opens the topic marks, the byline profiles and the navigation the desk has registered.',
  ads: 'Opens the paid slots: what each shows and when it runs.',
  alerts: 'Opens the breaking alerts: what is queued to ring and what has already gone out.',
  readers: 'Opens the reader list: who has written in and what they asked for.',
  inbox: 'Opens the mail from readers: pitches, corrections, complaints and booking asks.',
  editors: 'Opens the seats: who holds which role, and what that role may open.',
  activity: 'Opens the running record of every action taken on the desk.',
};

const TABS: [TabName, string][] = [
  ['dashboard', 'Dashboard'],
  ['today', 'Today'],
  ['new', 'Compose'],
  ['scheduled', 'Schedule'],
  ['library', 'Library'],
  ['history', 'History'],
  ['sections', 'Sections'],
  ['homepage', 'Front page'],
  ['taxonomy', 'Topics and bylines'],
  ['ads', 'Ad slots'],
  ['alerts', 'Alerts'],
  ['readers', 'Readers'],
  ['inbox', 'Inbox'],
  ['editors', 'Seats'],
  ['activity', 'Activity'],
];

/* The drawer reads like the SS console: flat doors for the rooms you open hourly,
   grouped doors for the rest, so the list never grows past one glance. */
interface NavLeaf {
  tab: TabName;
  label: string;
}
interface NavNode {
  key: string;
  label: string;
  tab?: TabName;
  items?: NavLeaf[];
}

const NAV: NavNode[] = [
  { key: 'dashboard', label: 'Dashboard', tab: 'dashboard' },
  { key: 'today', label: 'Today', tab: 'today' },
  {
    key: 'desk',
    label: 'News desk',
    items: [
      { tab: 'new', label: 'Compose' },
      { tab: 'scheduled', label: 'Schedule' },
      { tab: 'library', label: 'Library' },
      { tab: 'history', label: 'History' },
    ],
  },
  {
    key: 'site',
    label: 'The site',
    items: [
      { tab: 'sections', label: 'Sections' },
      { tab: 'homepage', label: 'Front page' },
      { tab: 'taxonomy', label: 'Topics and bylines' },
    ],
  },
  {
    key: 'mail',
    label: 'Mail',
    items: [{ tab: 'inbox', label: 'Inbox' }],
  },
  { key: 'ads', label: 'Ad slots', tab: 'ads' },
  {
    key: 'audience',
    label: 'Audience',
    items: [
      { tab: 'alerts', label: 'Alerts' },
      { tab: 'readers', label: 'Letter readers' },
    ],
  },
  {
    key: 'admin',
    label: 'Administration',
    items: [
      { tab: 'editors', label: 'Seats' },
      { tab: 'activity', label: 'Activity' },
    ],
  },
];

/* Hand-drawn glyphs, no icon package: the desk is its own deploy, and a dependency tree
   for a dozen strokes is not worth the cold start. */
function ico(children: React.ReactNode) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const ICONS: Record<string, React.ReactNode> = {
  dashboard: ico(<><path d="M4 19V5" /><path d="M4 19h16" /><path d="M8 15l4-6 3 4 4-7" /></>),
  today: ico(<path d="M3 12h4l2.5-6 3 12 2.5-6h6" />),
  new: ico(<><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1z" /><path d="M14.5 6.5l3 3" /></>),
  scheduled: ico(<><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>),
  library: ico(<><rect x="4" y="4" width="16" height="7" rx="1.5" /><rect x="4" y="13" width="16" height="7" rx="1.5" /><path d="M8 7.5h.01M8 16.5h.01" /></>),
  history: ico(<><path d="M20 12a8 8 0 10-3 6.2" /><path d="M20 6v6h-6" /></>),
  sections: ico(<><path d="M5 5h14M5 12h14M5 19h9" /><circle cx="17.5" cy="19" r="1.6" /></>),
  homepage: ico(<><path d="M4 11l8-6 8 6" /><path d="M6 10v9h12v-9" /><path d="M10 19v-5h4v5" /></>),
  taxonomy: ico(<><path d="M4 7h7M4 12h7M4 17h5" /><circle cx="16.5" cy="7" r="2" /><circle cx="16.5" cy="16" r="2" /><path d="M16.5 9v5" /></>),
  ads: ico(<><path d="M4 9l1.5-4h13L20 9" /><path d="M5 9h14v10a1 1 0 01-1 1H6a1 1 0 01-1-1V9z" /><path d="M9.5 20v-6h5v6" /></>),
  alerts: ico(<><path d="M4 10v4l10 4V6L4 10z" /><path d="M14 8.5a3.5 3.5 0 010 7" /><path d="M6 14v4a1.5 1.5 0 003 0v-2.6" /></>),
  readers: ico(<><circle cx="9" cy="9" r="3" /><path d="M3 19a6 6 0 0112 0" /><path d="M16 8.5a3 3 0 010 5" /><path d="M18.5 19a5.5 5.5 0 00-2-4" /></>),
  inbox: ico(<path d="M4 5h16v11H9l-5 4V5z" />),
  editors: ico(<><circle cx="12" cy="8" r="3.4" /><path d="M5.5 20a6.5 6.5 0 0113 0" /></>),
  activity: ico(<path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z" />),
  search: ico(<><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>),
  go: ico(<><path d="M5 12h12" /><path d="M12 6l6 6-6 6" /></>),
  logout: ico(<><path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3" /><path d="M10 8l-4 4 4 4" /><path d="M6 12h9" /></>),
  bell: ico(<><path d="M6 9a6 6 0 0112 0c0 4 1.4 5.4 2 6H4c.6-.6 2-2 2-6z" /><path d="M10 19a2 2 0 004 0" /></>),
};

/* The bell (5): every wait on the desk folds into one tray, and the per-screen counts
   off the same list paint the drawer badges, so both counters move together. */
type BellItem = { id: number; kind: string; text: string; route: string; at: string; piece?: number | null };
type BellTray = { items: BellItem[]; unread: number; routes: Record<string, number> };
const EMPTY_BELL: BellTray = { items: [], unread: 0, routes: {} };

function trayOf(items: BellItem[]): BellTray {
  const routes: Record<string, number> = {};
  for (const it of items) routes[it.route] = (routes[it.route] || 0) + 1;
  return { items, unread: items.length, routes };
}

function ago(at: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const KIND_LABEL: Record<string, string> = {
  review: 'Review',
  scheduled: 'Scheduled',
  inbox: 'Letter',
  alerts: 'Alert',
};

const MOCK_NOTICES: BellItem[] = [
  { id: -1, kind: 'review', text: 'Kathmandu keeps paying for water it never receives is filed for review.', route: 'dashboard', at: new Date(Date.now() - 4 * 60000).toISOString() },
  { id: -2, kind: 'scheduled', text: 'Parliament passes the local finance calendar is on the clock for 20 Dec 07:30.', route: 'scheduled', at: new Date(Date.now() - 52 * 60000).toISOString() },
  { id: -3, kind: 'inbox', text: 'R. Karki: photo credit on the flood gallery', route: 'inbox', at: new Date(Date.now() - 3 * 3600000).toISOString() },
  { id: -4, kind: 'alerts', text: 'Alert on the bench: Monsoon relief appeal', route: 'alerts', at: new Date(Date.now() - 26 * 3600000).toISOString() },
];

const SUBJECTS = ['Politics', 'Economics', 'International', 'Society', 'Sports'];
/* The quick marks a desk puts above a headline, and the datelines it files from (1.1). */
const KICKERS = ['Exclusive', 'Analysis', 'Developing', 'Fact Check', 'Explainer', 'Live', 'Interview'];
/* 2.2 / 3.9: editor-chosen news label above the headline, with no Latest or New chip by default. */
const NEWS_KICKERS = ['Breaking', 'Exclusive', 'Developing', 'Fact Check', 'Interview'];
const PLACES = ['Kathmandu', 'Pokhara', 'Lalitpur', 'Biratnagar', 'Bharatpur', 'Butwal', 'Hetauda', 'Dhangadhi', 'Janakpur', 'Nepalgunj'];
const BASE_SUBS = ['Sports', 'Politics', 'Business', 'World', 'Society'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* "Place in the river" is the piece's rank, and rank is what the ordering reads: smaller
   sorts higher, and 90 or above leaves the river for the archive shelf. A filing the desk
   never placed sits at the top of the river, so a new piece leads every list it is in. */
const PIN_RANK: Record<string, number> = {
  'Top of the river': 1,
  'In the river': 20,
  'Late in the river': 60,
  'Archive shelf': 95,
};
const RANK_PIN = (rank: number): string =>
  rank >= 90 ? 'Archive shelf' : rank <= 1 ? 'Top of the river' : rank <= 30 ? 'In the river' : 'Late in the river';

const UNPUBLISH_TOAST = 'Moved back to draft. The schedule is empty and nothing published.';
const PUBLISH_TOAST = 'Published. It is live on its Opinion or News page now.';
const kindFields = (kind: 'article' | 'news') => ({
  kind,
  label: kind === 'news' ? 'News' : 'Opinion',
  sub: '',
  newSub: '',
  kicker: kind === 'news' ? '' : 'Analysis',
  reviewTo: 'line',
});
const DRAFT_TOAST = 'Draft saved. Nothing is live until you or an editor publishes it.';
const SCHEDULE_TOAST = 'Scheduled. It publishes on the Nepal time you set.';
const DEMO_PANE_NOTE =
  'The desk API could not be reached, so this pane shows the prototype\u2019s demo rows; nothing here is saved.';

/* ------------------------------------------------------- demo-data.json seed */

/* The extracted prototype rows (.qa/demo-data.json, key "admin"). They are the first
   paint of every pane, so the desk is never empty, and they come back whenever the
   Django API cannot be reached. */
interface QueueRow {
  id: number;
  title: string;
  line1: string;
  line2: string;
  when: string;
  setBy: string;
  sponsored: boolean;
  href: string;
}

const MOCK_QUEUE: QueueRow[] = [
  { id: -1, title: 'The census is a promise the map cannot keep', line1: 'Article', line2: 'Society', when: '17 Dec 2026, 07:30 NPT', setBy: 'S. Maharjan', sponsored: false, href: '/stories' },
  { id: -2, title: 'Cross border power trade talks resume in Kathmandu', line1: 'News', line2: 'International', when: '17 Dec 2026, 18:15 NPT', setBy: 'P. Karki', sponsored: false, href: '/stories' },
  { id: -3, title: 'What a district hospital learns that a capital hospital never will', line1: 'Article', line2: 'Guest contribution', when: '20 Dec 2026, 08:00 NPT', setBy: 'Ad desk', sponsored: true, href: '/stories' },
];

interface VersionRow {
  id: number;
  label: string;
  change: string;
  when: string;
  by: string;
  live: boolean;
}

const MOCK_HISTORY_PIECE = 'Kathmandu keeps paying for water it never receives';

const MOCK_VERSIONS: VersionRow[] = [
  { id: 4, label: 'v4', change: 'Headline shortened, one figure moved to the second paragraph', when: '14 Dec, 11:02', by: 'R. Shrestha', live: true },
  { id: 3, label: 'v3', change: "Correction line added after the reader's letter", when: '14 Dec, 10:44', by: 'Opinion desk', live: false },
  { id: 2, label: 'v2', change: 'Two paragraphs swapped, photograph replaced', when: '14 Dec, 09:15', by: 'S. Maharjan', live: false },
  { id: 1, label: 'v1', change: 'First publication', when: '14 Dec, 08:30', by: 'R. Shrestha', live: false },
];

interface SeatRow {
  id: number;
  name: string;
  seat: string;
  status: 'Active' | 'Asleep';
  removable: boolean;
}

const MOCK_SEATS: SeatRow[] = [
  { id: -1, name: 'Super admin', seat: 'Super admin', status: 'Active', removable: false },
  { id: -2, name: 'S. Maharjan', seat: 'Opinion editor', status: 'Active', removable: true },
  { id: -3, name: 'P. Karki', seat: 'News editor', status: 'Active', removable: true },
  { id: -4, name: 'N. Adhikari', seat: 'News editor', status: 'Active', removable: true },
  { id: -5, name: 'T. Lama', seat: 'News editor', status: 'Asleep', removable: true },
];

interface AdSlotState {
  n: number;
  live: boolean;
  fill: 'banner' | 'adsense' | 'off';
  code: string;
  img: string;
  alt: string;
  url: string;
  brand: string;
  head: string;
  sub: string;
  cta: string;
}

const MOCK_ADS: AdSlotState[] = [
  { n: 1, live: true, fill: 'banner', code: '', img: '', alt: '', url: '', brand: '', head: '', sub: '', cta: '' },
  { n: 2, live: true, fill: 'adsense', code: '', img: '', alt: '', url: '', brand: '', head: '', sub: '', cta: '' },
  { n: 3, live: false, fill: 'off', code: '', img: '', alt: '', url: '', brand: '', head: '', sub: '', cta: '' },
];

/* ------------------------------------------------------------------ helpers */

/* Kathmandu keeps one fixed clock (UTC+5:45, no daylight saving), so an ISO moment
   with an offset is shifted by hand and a bare local string is printed as entered. */
function fmtNpt(when: string): string {
  if (!when) return 'Not set';
  if (/^\d{4}-\d{2}-\d{2}[T ].*(Z|[+-]\d{2}:?\d{2})$/.test(when)) {
    const t = new Date(when).getTime();
    if (!Number.isNaN(t)) {
      const npt = new Date(t + (5 * 60 + 45) * 60000);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${npt.getUTCDate()} ${MONTHS[npt.getUTCMonth()]} ${npt.getUTCFullYear()}, ${pad(npt.getUTCHours())}:${pad(npt.getUTCMinutes())} NPT`;
    }
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(when);
  if (!m) return when;
  const [, y, mo, d, h = '00', mi = '00'] = m;
  return `${Number(d)} ${MONTHS[Number(mo) - 1]} ${y}, ${h}:${mi} NPT`;
}

/* Every wall clock in the composer is Nepal Time (9.1), whatever zone the seat's laptop uses. */
function nptWall(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}`;
}

function nextHourLocal(): string {
  return nptWall(new Date(Date.now() + 60 * 60 * 1000));
}

function snapshotText(snapshot: unknown): string {
  if (typeof snapshot === 'string') return snapshot;
  if (snapshot && typeof snapshot === 'object') {
    const s = snapshot as Record<string, unknown>;
    for (const k of ['summary', 'note', 'change', 'title', 'dek']) {
      if (typeof s[k] === 'string') return s[k] as string;
    }
  }
  return 'Snapshot restored';
}

function mapQueueRow(r: QueueApiRow, i: number): QueueRow {
  const isNews = r.kind === 'news';
  return {
    id: typeof r.id === 'number' ? r.id : -(i + 1),
    title: r.title || 'Untitled piece',
    line1: isNews ? 'News' : 'Article',
    line2: r.subject || r.label || '',
    when: fmtNpt(r.scheduled_at || r.when || ''),
    setBy: r.set_by || 'Desk',
    sponsored: Boolean(r.sponsored),
    href: r.slug ? (isNews ? `/news/${r.slug}` : `/article/${r.slug}`) : '/stories',
  };
}

async function apiDetail(res: Response, fallback: string): Promise<string> {
  const data: { detail?: string } = await res.json().catch(() => ({}));
  return data.detail || fallback;
}

const QUEUE_PAGE_SIZE = 50;
const HISTORY_PAGE_SIZE = 20;

function mapVersionRow(v: HistoryApiVersion, i: number, offset: number, total: number): VersionRow {
  const pos = offset + i;
  return {
    id: typeof v.id === 'number' ? v.id : -(pos + 1),
    label: `v${Math.max(1, total - pos)}`,
    change: snapshotText(v.snapshot),
    when: v.at || '',
    by: v.actor || 'Desk',
    live: pos === 0,
  };
}

function mapSeatRow(r: SeatApiRow, i: number): SeatRow {
  const role = r.role || 'news';
  return {
    id: typeof r.id === 'number' ? r.id : -(i + 1),
    name: r.name || 'Editor',
    seat: r.seat || SEAT_LABEL[role] || SEAT_LABEL.news,
    status: r.active === false || r.status === 'Asleep' ? 'Asleep' : 'Active',
    removable: role !== 'owner' && r.name !== 'Super admin',
  };
}

function mapAdsSlots(slots: Record<string, AdsApiSlot>): AdSlotState[] {
  return [1, 2, 3].map((n) => {
    const s = slots[String(n)];
    if (!s) return { ...MOCK_ADS[n - 1] };
    const state = typeof s.state === 'string' ? s.state : 'banner';
    const fill: AdSlotState['fill'] = state === 'adsense' ? 'adsense' : state === 'closed' ? 'off' : 'banner';
    return {
      n,
      live: state !== 'closed',
      fill,
      code: s.adsense_code || '',
      img: s.img || '',
      alt: s.alt_text || '',
      url: s.url || '',
      brand: s.brand || '',
      head: s.head || '',
      sub: s.sub || '',
      cta: s.cta || '',
    };
  });
}

/* ------------------------------------------------------------ api payloads */

interface QueueApiRow {
  id?: number;
  title?: string;
  kind?: string;
  slug?: string;
  subject?: string;
  label?: string;
  when?: string;
  scheduled_at?: string;
  set_by?: string;
  sponsored?: boolean;
}
interface QueueApiData {
  scheduled?: QueueApiRow[];
  drafts?: QueueApiRow[];
  total?: number;
  draftTotal?: number;
}
interface HistoryApiVersion {
  id?: number;
  actor?: string;
  at?: string;
  snapshot?: unknown;
}
interface HistoryApiData {
  versions?: HistoryApiVersion[];
  total?: number;
}
interface SeatApiRow {
  id?: number;
  name?: string;
  role?: string;
  seat?: string;
  email?: string;
  status?: string;
  active?: boolean;
}
interface AdsApiSlot {
  state?: string | boolean;
  img?: string;
  alt_text?: string;
  url?: string;
  brand?: string;
  head?: string;
  sub?: string;
  cta?: string;
  adsense_code?: string;
}
interface AdsApiData {
  slots?: Record<string, AdsApiSlot>;
}
interface AlertsApiData {
  max_per_day?: number;
  kinds?: string[];
}
interface MeResponse {
  name?: string;
  role?: string;
}
interface PieceResponse {
  id?: number;
}

/* The other half of a language pair, as the library search hands it back. */
interface PairHit {
  id: number;
  title: string;
  lang: string;
}

interface NoteRow {
  id: number;
  actor: string;
  body: string;
  at: string;
}

interface ReviewerOption {
  username: string;
  role: string;
  label: string;
}

interface ComposerState {
  kind: 'article' | 'news';
  title: string;
  titleCard: string;
  dek: string;
  kicker: string;
  lang: string;
  body: string;
  label: string;
  subject: string;
  sub: string;
  newSub: string;
  author: string;
  authorPhoto: string;
  reviewTo: string;
  place: string;
  minsOverride: string;
  url: string;
  tags: string;
  breaking: boolean;
  featured: boolean;
  trending: boolean;
  pin: string;
  img: string;
  alt: string;
  credit: string;
  paid: boolean;
  letter: boolean;
  clickable: boolean;
  headlineSize: string;
  headlineWeight: string;
  bodySize: string;
  pair: PairHit | null;
  noAds: boolean;
  noPush: boolean;
  autoTranslate: boolean;
  fbOn: boolean;
  fbCaption: string;
  writerSignoff: boolean;
  correction: string;
  adsEvery: string;
  expires: string;
  publish: 'draft' | 'now' | 'later';
  when: string;
}

const EMPTY_PHOTO_NOTE = 'No picture chosen. One image per piece, no gallery and no video.';

const blankComposer = (kind: 'article' | 'news', author = ''): ComposerState => ({
  kind,
  title: '',
  titleCard: '',
  dek: '',
  kicker: '',
  lang: 'en',
  body: '',
  label: kind === 'news' ? 'News' : 'Opinion',
  subject: 'Politics',
  sub: '',
  newSub: '',
  author,
  authorPhoto: '',
  reviewTo: 'line',
  place: '',
  minsOverride: '',
  url: '',
  tags: '',
  breaking: false,
  featured: false,
  trending: false,
  pin: 'Top of the river',
  img: '',
  alt: '',
  credit: '',
  paid: false,
  letter: true,
  clickable: true,
  headlineSize: '',
  headlineWeight: '',
  bodySize: '',
  pair: null,
  noAds: false,
  noPush: false,
  autoTranslate: true,
  fbOn: false,
  fbCaption: '',
  writerSignoff: false,
  correction: '',
  adsEvery: '3',
  expires: '',
  publish: 'now',
  when: nextHourLocal(),
});

/* ------------------------------------------------------------------ desk */

export function Desk() {
  const { toast, theme, setTheme } = useEdition();
  const { status, session, newCodes, offline, signOut: leaveDesk, resume } = useSession();

  /* 'unseated' is its own answer: the console door opened for this address, but no desk
     seat is attached to it, so the desk has nothing to show and saying "sign in" would be
     a lie the seat would chase in circles. */
  const [auth, setAuth] = useState<'checking' | 'out' | 'unseated' | 'in' | 'demo'>('checking');
  const [me, setMe] = useState<{ name: string; role: Role } | null>(null);
  const [role, setRole] = useState<Role>('owner');
  const [tab, setTab] = useState<TabName>('today');
  const [visited, setVisited] = useState<TabName[]>([]);
  useEffect(() => {
    if (auth === 'checking') return;
    setVisited((prev) => (prev.indexOf(tab) !== -1 ? prev : prev.concat(tab)));
  }, [tab, auth]);
  /* Bumped whenever the desk writes a piece, so open lists (Library, Today) ask again
     without a page refresh. */
  const [libTick, setLibTick] = useState(0);
  const [libOpenState, setLibOpenState] = useState<{ state: string; tick: number } | null>(null);
  /* The News|Opinion line under the crumb: it filters the desk and drives the composer's kind. */
  const [mode, setMode] = useState<'all' | 'news' | 'article'>('all');
  const [full, setFull] = useState(false);
  useEffect(() => {
    const read = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', read);
    return () => document.removeEventListener('fullscreenchange', read);
  }, []);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    void document.documentElement.requestFullscreen().catch(() => {
      toast('The browser would not hand over the full screen. Press F11 instead.');
    });
  }, [toast]);
  /* The bar's query: it narrows the drawer to the screen the seat names. */
  const [jump, setJump] = useState('');
  /* The bell (5): one tray of every wait on the desk. */
  const [bell, setBell] = useState<BellTray>(EMPTY_BELL);
  const [bellOpen, setBellOpen] = useState(false);
  const trayRef = useRef<HTMLDivElement | null>(null);

  /* composer + live preview */
  const [c, setC] = useState<ComposerState>(() => blankComposer('article'));
  const [composerReset, setComposerReset] = useState(0);
  const [reviewers, setReviewers] = useState<ReviewerOption[]>([]);
  const [authorPhotoBusy, setAuthorPhotoBusy] = useState(false);
  const [photoName, setPhotoName] = useState(EMPTY_PHOTO_NOTE);
  const [uploading, setUploading] = useState(false);
  const [subs, setSubs] = useState<string[]>(BASE_SUBS);
  const [osubs, setOsubs] = useState<string[]>([]);
  const [composerNote, setComposerNote] = useState('');
  /* A name typed into the cover field only becomes an image once the file exists on disk;
     a miss keeps the frame empty rather than printing a broken picture. */
  const [imgOk, setImgOk] = useState(true);
  useEffect(() => {
    setImgOk(true);
  }, [c.img]);
  /* The screen the composer was opened from, so its back button has somewhere real to go. */
  const [returnTab, setReturnTab] = useState<TabName>('library');

  const releasePiece = async () => {
    if (editing != null && auth === 'in') {
      try {
        await deskApi(`/api/desk/pieces/${editing}/lock/`, { method: 'DELETE' });
      } catch {
        /* the lock lapses on its own; the seat is still leaving */
      }
    }
    setEditing(null);
    setReviewing(false);
    setLockedBy('');
    setNotes([]);
    setNoteDraft('');
    setComposerNote('');
  };

  const startBlankPiece = (kind?: 'article' | 'news') => {
    const nextKind = kind || (c.kind === 'news' ? 'news' : 'article');
    const held = editing;
    setEditing(null);
    setReviewing(false);
    setLockedBy('');
    setNotes([]);
    setNoteDraft('');
    setComposerNote('');
    setC(blankComposer(nextKind, me?.name || ''));
    setMode(nextKind);
    setPhotoName(EMPTY_PHOTO_NOTE);
    setComposerReset((n) => n + 1);
    if (held != null && auth === 'in') {
      void deskApi(`/api/desk/pieces/${held}/lock/`, { method: 'DELETE' }).catch(() => {});
    }
  };

  /* The composer holds the bench open, so leaving it is a decision: the seat goes back
     to the screen that opened it and the lock goes with them (1.1). */
  const closeComposer = async () => {
    await releasePiece();
    setTab(returnTab);
  };

  const composerHasWork = () =>
    c.title.trim() !== ''
    || c.dek.trim() !== ''
    || c.body.replace(/<[^>]+>/g, '').trim() !== ''
    || !!c.img;

  useEffect(() => {
    if (auth !== 'in') {
      setReviewers([]);
      return undefined;
    }
    let alive = true;
    deskApi(`/api/desk/reviewers/?kind=${c.kind}`)
      .then((res) => (res.ok ? res.json() : { reviewers: [] }))
      .then((data: { reviewers?: ReviewerOption[] }) => {
        if (alive) setReviewers(data.reviewers || []);
      })
      .catch(() => {
        if (alive) setReviewers([]);
      });
    return () => {
      alive = false;
    };
  }, [auth, c.kind]);

  /* Clicking Compose with a saved piece open, or on a blank editor, starts a clean
     piece. Unsaved words already typed on a new piece stay put until the seat
     presses New blank piece or saves them. */
  const goTab = (t: TabName) => {
    if (t === 'new' && (tab !== 'new' || editing != null)) {
      if (tab !== 'new') setReturnTab(tab);
      if (editing != null || !composerHasWork()) startBlankPiece();
      setTab('new');
      return;
    }
    setTab(t);
  };

  /* Opening a notice clears it here and on the drawer badge in the same breath: both
     read one list, so a row opened from the tray or walked into on its screen moves
     both counters together (5). */
  const markRead = useCallback(async (body: { id?: number; route?: string; all?: boolean }) => {
    setBell((prev) => trayOf(prev.items.filter((it) =>
      body.all ? false : body.id != null ? it.id !== body.id : it.route !== body.route)));
    if (auth !== 'in') return;
    try {
      const res = await deskApi('/api/desk/bell/read/', { method: 'POST', body: JSON.stringify(body) });
      if (res.ok) {
        const data: { items?: BellItem[] } = await res.json();
        setBell(trayOf(data.items || []));
      }
    } catch {
      /* the notice is still on the screen it came from, which is the point of it */
    }
  }, [auth]);

  /* A notice clears only when its row is opened or the seat presses Mark all read.
     Auto-clearing on whatever tab happened to be open was emptying the bell before
     an editor ever saw a new filing. */

  useEffect(() => {
    if (!bellOpen) return undefined;
    const away = (event: MouseEvent) => {
      if (trayRef.current && !trayRef.current.contains(event.target as Node)) setBellOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBellOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [bellOpen]);

  /* A row clicked in the tray is read the moment it is clicked, and it walks the seat
     to the screen that answers it, where this seat holds the door (5). */
  const openNotice = (item: BellItem) => {
    void markRead({ id: item.id });
    setBellOpen(false);
    if (item.kind === 'review') {
      if (item.piece && PERMS[role].indexOf('new') !== -1) {
        void openById(item.piece);
        return;
      }
      if (PERMS[role].indexOf('library') !== -1) {
        setLibOpenState({ state: 'pending', tick: Date.now() });
        goTab('library');
        return;
      }
    }
    const route = item.route as TabName;
    if (PERMS[role].indexOf(route) !== -1) goTab(route);
  };

  /* The library hands a live piece back to the composer with its id, so a save writes
     over that piece instead of filing a second one beside it. */
  const [editing, setEditing] = useState<number | null>(null);
  /* The hand-off round (5): who holds the bench, whether the piece waits on an editor,
     and the desk's own notes on it. */
  const [reviewing, setReviewing] = useState(false);
  const [lockedBy, setLockedBy] = useState('');
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [noteDraft, setNoteDraft] = useState('');

  /* panes, each seeded from demo-data.json so the desk is never empty */
  const [queueRows, setQueueRows] = useState<QueueRow[]>(MOCK_QUEUE);
  const [draftRows, setDraftRows] = useState<QueueRow[]>([]);
  const [queueSrc, setQueueSrc] = useState<Src>('idle');
  const [queuePage, setQueuePage] = useState(1);
  const [draftPage, setDraftPage] = useState(1);
  const [queueTotal, setQueueTotal] = useState(0);
  const [draftTotal, setDraftTotal] = useState(0);
  const [history, setHistory] = useState<{
    piece: string;
    id: number | null;
    rows: VersionRow[];
    src: Src;
    total: number;
    page: number;
  }>({
    piece: MOCK_HISTORY_PIECE,
    id: null,
    rows: MOCK_VERSIONS.map((v) => ({ ...v })),
    src: 'idle',
    total: MOCK_VERSIONS.length,
    page: 1,
  });
  const [restored, setRestored] = useState<number[]>([]);
  const [seats, setSeats] = useState<SeatRow[]>(MOCK_SEATS);
  const [seatsSrc, setSeatsSrc] = useState<Src>('idle');
  const [seatName, setSeatName] = useState('');
  const [seatEmail, setSeatEmail] = useState('');
  const [seatPass, setSeatPass] = useState('');
  const [seatRole, setSeatRole] = useState('news');
  const [ads, setAds] = useState<AdSlotState[]>(MOCK_ADS.map((a) => ({ ...a })));
  const [adsSrc, setAdsSrc] = useState<Src>('idle');
  const [pushWho, setPushWho] = useState<'breaking' | 'opinion'>('breaking');
  const [manualKind, setManualKind] = useState<'breaking' | 'lead_opinion'>('breaking');
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushLink, setPushLink] = useState('');
  const [alertsMax, setAlertsMax] = useState(3);
  const [alertsSrc, setAlertsSrc] = useState<Src>('idle');
  /* Bumped whenever the queue changes so the list under the form asks again. */
  const [alertTick, setAlertTick] = useState(0);

  /* ------------------------------------------------------------- loading */

  const loadBell = useCallback(async () => {
    try {
      const res = await deskApi('/api/desk/bell/');
      if (!res.ok) throw new Error('bell');
      const data: { items?: BellItem[] } = await res.json();
      setBell(trayOf(data.items || []));
    } catch {
      /* a seat whose window just ended has bigger things to read than a bell error */
    }
  }, []);

  const loadDemoPanes = useCallback(() => {
    setBell(trayOf(MOCK_NOTICES.map((n) => ({ ...n }))));
    setQueueRows(MOCK_QUEUE.map((r) => ({ ...r })));
    setDraftRows([]);
    setQueueSrc('mock');
    setQueuePage(1);
    setDraftPage(1);
    setQueueTotal(MOCK_QUEUE.length);
    setDraftTotal(0);
    setHistory({
      piece: MOCK_HISTORY_PIECE,
      id: null,
      rows: MOCK_VERSIONS.map((v) => ({ ...v })),
      src: 'mock',
      total: MOCK_VERSIONS.length,
      page: 1,
    });
    setRestored([]);
    setSeats(MOCK_SEATS.map((s) => ({ ...s })));
    setSeatsSrc('mock');
    setAds(MOCK_ADS.map((a) => ({ ...a })));
    setAdsSrc('mock');
    setAlertsSrc('mock');
  }, []);

  /* Only the clock queue: a schedule or draft write refreshes this alone so the seat
     lands on Schedule already holding the new row, without reloading the whole desk. */
  const loadQueue = useCallback(async (fallbackMock = false, qPage = 1, dPage = 1) => {
    try {
      const res = await deskApi(
        `/api/desk/queue/?page=${qPage}&draft_page=${dPage}&size=${QUEUE_PAGE_SIZE}`
      );
      if (!res.ok) throw new Error('queue');
      const data: QueueApiData = await res.json();
      const scheduled = (data.scheduled || []).map(mapQueueRow);
      const drafts = (data.drafts || []).map(mapQueueRow);
      setQueueRows(scheduled);
      setDraftRows(drafts);
      setQueueTotal(typeof data.total === 'number' ? data.total : scheduled.length);
      setDraftTotal(typeof data.draftTotal === 'number' ? data.draftTotal : drafts.length);
      setQueuePage(qPage);
      setDraftPage(dPage);
      setQueueSrc('api');
      return scheduled[0] || drafts[0] || null;
    } catch {
      if (fallbackMock) {
        setQueueRows(MOCK_QUEUE.map((r) => ({ ...r })));
        setDraftRows([]);
        setQueueTotal(MOCK_QUEUE.length);
        setDraftTotal(0);
        setQueuePage(1);
        setDraftPage(1);
        setQueueSrc('mock');
        return MOCK_QUEUE[0] || null;
      }
      return null;
    }
  }, []);

  const loadHistory = useCallback(async (id: number, title: string, page: number) => {
    try {
      const res = await deskApi(
        `/api/desk/pieces/${id}/history/?page=${page}&size=${HISTORY_PAGE_SIZE}`
      );
      if (!res.ok) throw new Error('history');
      const data: HistoryApiData = await res.json();
      const versions = data.versions || [];
      const total = typeof data.total === 'number' ? data.total : versions.length;
      const offset = (page - 1) * HISTORY_PAGE_SIZE;
      setHistory({
        piece: title,
        id,
        rows: versions.map((v, i) => mapVersionRow(v, i, offset, total)),
        src: 'api',
        total,
        page,
      });
      setRestored([]);
      return true;
    } catch {
      return false;
    }
  }, []);

  const loadDesk = useCallback(async () => {
    /* The independent reads run side by side rather than one after another. */
    await Promise.all([
      loadQueue(true),
      (async () => {
        try {
          const res = await deskApi('/api/desk/seats/');
          if (!res.ok) throw new Error('seats');
          const data = await res.json();
          const list: SeatApiRow[] = Array.isArray(data) ? data : data.seats || [];
          setSeats(list.map(mapSeatRow));
          setSeatsSrc('api');
        } catch {
          setSeats(MOCK_SEATS.map((s) => ({ ...s })));
          setSeatsSrc('mock');
        }
      })(),
      (async () => {
        try {
          const res = await deskApi('/api/desk/ads/');
          if (!res.ok) throw new Error('ads');
          const data: AdsApiData = await res.json();
          setAds(mapAdsSlots(data.slots || {}));
          setAdsSrc('api');
        } catch {
          setAds(MOCK_ADS.map((a) => ({ ...a })));
          setAdsSrc('mock');
        }
      })(),
      (async () => {
        try {
          const res = await deskApi('/api/desk/alerts/');
          if (!res.ok) throw new Error('alerts');
          const data: AlertsApiData = await res.json();
          setPushWho((data.kinds || []).indexOf('lead_opinion') !== -1 ? 'opinion' : 'breaking');
          if (typeof data.max_per_day === 'number') setAlertsMax(data.max_per_day);
          setAlertsSrc('api');
        } catch {
          setAlertsSrc('mock');
        }
      })(),
      /* The bell carries the door badges too: its per-screen counts are what the drawer
         numbers read, so opening a notice moves both counters together (5). */
      loadBell(),
    ]);
  }, [loadBell, loadQueue]);

  /* History loads only when its tab is opened, so signing in never waits on versions. */
  const histRequested = useRef(false);
  useEffect(() => {
    if (tab !== 'history' || auth !== 'in' || histRequested.current) return;
    histRequested.current = true;
    let alive = true;
    (async () => {
      let id: number | null = null;
      let title = '';
      try {
        const res = await deskApi('/api/desk/library/?page=1&size=1');
        if (res.ok) {
          const d: { items?: { id: number; title: string }[] } = await res.json();
          if (d.items && d.items[0]) {
            id = d.items[0].id;
            title = d.items[0].title;
          }
        }
      } catch {
        /* fall through to demo rows */
      }
      const ok = id != null ? await loadHistory(id, title, 1) : false;
      if (!ok && alive) {
        histRequested.current = false;
        setHistory({
          piece: MOCK_HISTORY_PIECE,
          id: null,
          rows: MOCK_VERSIONS.map((v) => ({ ...v })),
          src: 'mock',
          total: MOCK_VERSIONS.length,
          page: 1,
        });
      }
    })();
    return () => {
      alive = false;
    };
  }, [tab, auth, loadHistory]);

  /* An open desk tab keeps the NPT clock moving once a minute while the tab is visible (6.2, 9.1). */
  useEffect(() => {
    if (auth !== 'in') return undefined;
    let busy = false;
    const tick = () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      fetch(apiUrl('/api/clock/'))
        .catch(() => {})
        .finally(() => {
          busy = false;
        });
    };
    tick();
    const id = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [auth]);

  /* Keep the bell fresh while the desk is open: a filing from another seat lands on
     the badge without anyone having to click the bell first. */
  useEffect(() => {
    if (auth !== 'in') return undefined;
    const pull = () => {
      if (document.visibilityState === 'visible') void loadBell();
    };
    const id = setInterval(pull, 15000);
    document.addEventListener('visibilitychange', pull);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', pull);
    };
  }, [auth, loadBell]);

  const [pulledRows, setPulledRows] = useState<{ id: number; title: string; slug: string; author?: string }[]>([]);
  useEffect(() => {
    if (tab !== 'history' || auth !== 'in') return undefined;
    let alive = true;
    deskApi('/api/desk/library/?state=all&size=50')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: { id: number; title: string; slug: string; author?: string; published?: boolean }[] } | null) => {
        if (!alive || !d) return;
        setPulledRows((d.items || []).filter((p) => !p.published).slice(0, 10).map((p) => ({ id: p.id, title: p.title, slug: p.slug, author: p.author })));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tab, auth, libTick]);

  /* --------------------------------------------------------------- mount */

  /* The seat's cookie is the whole session, so the desk asks the API who is standing
     here instead of reading what this tab kept. The console door proved the person;
     /api/desk/me/ answers which desk that person sits at, and it is a separate roster:
     a signed-in console seat with no desk row is shut out of the publishing desk. */
  useEffect(() => {
    if (status === 'loading') {
      setAuth('checking');
      return undefined;
    }
    if (status !== 'in') {
      setMe(null);
      setRole('owner');
      if (offline) {
        setAuth('demo');
        loadDemoPanes();
        return undefined;
      }
      setAuth('out');
      return undefined;
    }
    /* A first enrolment keeps the card until the recovery codes are put away, and only
       then does the desk open. */
    if (newCodes) {
      setAuth('checking');
      return undefined;
    }
    let alive = true;
    (async () => {
      try {
        const res = await deskApi('/api/desk/me/');
        if (!alive) return;
        if (res.status === 401) {
          void resume();
          setAuth('out');
          return;
        }
        if (res.status === 403) {
          setAuth('unseated');
          return;
        }
        if (!res.ok) throw new Error('me');
        const data: MeResponse = await res.json();
        const r: Role = data.role && PERMS[data.role as Role] ? (data.role as Role) : 'owner';
        setMe({ name: data.name || 'Editor', role: r });
        setRole(r);
        setTab(PERMS[r].indexOf('dashboard') !== -1 ? 'dashboard' : PERMS[r][0]);
        setAuth('in');
        void loadDesk();
      } catch {
        /* The desk API was not reachable at all: the prototype's rows stand in, which is
           how this console is read on a machine with no backend of its own. */
        if (!alive) return;
        setMe(null);
        setRole('owner');
        setAuth('demo');
        loadDemoPanes();
      }
    })();
    return () => {
      alive = false;
    };
  }, [status, newCodes, offline, loadDesk, loadDemoPanes, resume]);

  /* ---------------------------------------------------------- role locks */

  const signOut = async () => {
    /* The lock goes back before the cookie does: after the door closes there is no
       seat left to hand the bench over to. */
    await releasePiece();
    await leaveDesk();
    setMe(null);
    setRole('owner');
    setTab('today');
    setBell(EMPTY_BELL);
    setBellOpen(false);
    setAuth('out');
    toast('Signed out of the desk.');
  };

  /* applyRole() from the prototype: disabled tabs with a title, is-locked panes and
     publication-line radios, the role note, and a jump to the first allowed desk. */
  const allowed = PERMS[role];
  /* The line a seat may work (5): editors work both, a reporter files news and a
     contributor files opinion. */
  const okArticle = role === 'owner' || role === 'editor' || role === 'opinion' || role === 'contributor';
  const okNews = role === 'owner' || role === 'editor' || role === 'news' || role === 'reporter';
  /* The go button that reaches readers is an editor's call; a filing seat keeps to
     drafts and the review queue (5). */
  const goLive = c.publish !== 'draft' && PUBLISHING_ROLES.indexOf(role) === -1;
  /* Featuring is the same editorial call: an opinion editor puts their pick at the head
     of the list, a filing seat does not (5, client note). */
  const canFeature = PUBLISHING_ROLES.indexOf(role) !== -1;
  const canPublish = canFeature;
  /* Approving a review is the same editorial call as publishing, and it stays on the
     reviewer's own line: an opinion editor clears opinion pieces, a news editor clears
     news, owner and editor clear both (5, client note). The desk API enforces this too. */
  const canApproveThis = canPublish && (c.kind === 'article' ? okArticle : okNews);
  const lineReviewLabel = c.kind === 'news' ? 'Super admin + News editors' : 'Super admin + Opinion editors';
  const reviewTargetLabel = c.reviewTo && c.reviewTo !== 'line'
    ? (reviewers.find((r) => r.username === c.reviewTo)?.label || c.reviewTo)
    : lineReviewLabel;

  /* applyRole() also snapped the open desk and the publication line to what the seat
     allows. That adjustment is made against the previous role during render, the way
     React prefers, rather than in an effect that renders the page twice. */
  const [prevRole, setPrevRole] = useState<Role>(role);
  if (prevRole !== role) {
    setPrevRole(role);
    if (allowed.indexOf(tab) === -1) setTab(allowed[0]);
    if (role === 'opinion' && c.kind === 'news') setC((p) => ({ ...p, ...kindFields('article') }));
    if (role === 'news' && c.kind === 'article') setC((p) => ({ ...p, ...kindFields('news') }));
    if (role === 'opinion' && mode === 'news') setMode('article');
    if (role === 'news' && mode === 'article') setMode('news');
  }

  /* The line buttons and the composer's kind are one switch read from two places. */
  const [prevMode, setPrevMode] = useState(mode);
  if (prevMode !== mode) {
    setPrevMode(mode);
    if (mode === 'news' && c.kind !== 'news') setC((p) => ({ ...p, ...kindFields('news') }));
    if (mode === 'article' && c.kind !== 'article') setC((p) => ({ ...p, ...kindFields('article') }));
  }

  const reqClass = (name: TabName) => (allowed.indexOf(name) === -1 ? ' is-locked' : '');

  /* ---------------------------------------------------------- sub-sections */

  useEffect(() => {
    let alive = true;
    if (auth !== 'in') return;
    deskApi('/api/desk/sections/')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { sections?: { label: string; group: string; on: boolean }[] } | null) => {
        if (!alive || !d || !Array.isArray(d.sections)) return;
        const names: string[] = [];
        const onames: string[] = [];
        for (const s of d.sections) {
          if (s.group === 'sub' && s.on && s.label && names.indexOf(s.label) === -1) names.push(s.label);
          if (s.group === 'osub' && s.on && s.label && onames.indexOf(s.label) === -1) onames.push(s.label);
        }
        setSubs(BASE_SUBS.concat(names.filter((s) => BASE_SUBS.indexOf(s) === -1)));
        setOsubs(onames);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [auth]);

  const addSub = async () => {
    const name = c.newSub.trim().slice(0, 40);
    if (!name) {
      toast('Give the sub-section a name first.');
      return;
    }
    try {
      const res = await deskApi('/api/desk/sections/', {
        method: 'POST',
        body: JSON.stringify({ label: name, group: 'sub', on: true, in_letter: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && !(res.status === 400 && data && data.code === 'duplicate_key')) {
        toast((data && data.detail) || 'The sub-section could not be opened.');
        return;
      }
      setSubs((prev) => (prev.indexOf(name) !== -1 ? prev : prev.concat(name)));
      setC((p) => ({ ...p, newSub: '', sub: name }));
      toast(
        res.ok
          ? `${name} is open inside News and appears on the reader page once a published news item uses it.`
          : `${name} is already on the News list.`,
      );
    } catch {
      toast('The desk API is unreachable. The sub-section was not opened.');
    }
  };

  const addOSub = async () => {
    const name = c.newSub.trim().slice(0, 40);
    if (!name) {
      toast('Give the Opinion sub-section a name first.');
      return;
    }
    try {
      const res = await deskApi('/api/desk/sections/', {
        method: 'POST',
        body: JSON.stringify({ label: name, group: 'osub', on: true, in_letter: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && !(res.status === 400 && data && data.code === 'duplicate_key')) {
        toast((data && data.detail) || 'The Opinion sub-section could not be opened.');
        return;
      }
      setOsubs((prev) => (prev.indexOf(name) !== -1 ? prev : prev.concat(name)));
      setC((p) => ({ ...p, newSub: '', sub: name }));
      toast(
        res.ok
          ? `${name} is open under Opinions. Readers and editors see it now.`
          : `${name} is already on the Opinion sub-section list.`,
      );
    } catch {
      toast('The desk API is unreachable. The Opinion sub-section was not opened.');
    }
  };

  /* ------------------------------------------------------------ composer */

  const up = (k: keyof ComposerState, v: string | boolean | PairHit | null) => setC((p) => ({ ...p, [k]: v }));

  /* The pair picker: the desk names the other half of the language pair by finding it
     in the library. Two clicks, and the two pieces carry each other's address (1.1). */
  const [pairQ, setPairQ] = useState('');
  const [pairHits, setPairHits] = useState<PairHit[]>([]);
  const searchPair = async (q: string) => {
    setPairQ(q);
    if (q.trim().length < 2) {
      setPairHits([]);
      return;
    }
    if (auth === 'in') {
      try {
        const res = await deskApi(`/api/desk/library/?q=${encodeURIComponent(q.trim())}&state=all`);
        const d = await res.json();
        if (res.ok) {
          setPairHits(
            (d.items || [])
              .filter((r: { id: number }) => r.id !== editing)
              .slice(0, 5)
              .map((r: { id: number; title: string; lang?: string }) => ({
                id: r.id,
                title: r.title,
                lang: r.lang || 'en',
              }))
          );
          return;
        }
      } catch {
        /* fall through to the quiet empty list */
      }
    }
    setPairHits([]);
  };

  const editPiece = (p: DeskPiece) => {
    const marks = (p.tags || []).filter((t) => t.toLowerCase() !== 'breaking');
    /* The pair is restored from the link itself when it is there, so a piece that carries
       two halves keeps the one the desk tied it to. */
    const rows = p.pair || [];
    const hit = rows.find((r) => r.id === p.translation_of) || rows[0];
    setC((prev) => ({
      ...prev,
      kind: p.kind === 'news' ? 'news' : 'article',
      title: p.title,
      titleCard: p.title_card || '',
      dek: p.dek || '',
      kicker: p.kicker || '',
      lang: p.lang || (p.title_ne ? 'ne' : 'en'),
      body: p.body || '',
      label: p.label,
      subject: p.subject,
      sub: p.section || '',
      author: p.author,
      authorPhoto: p.author_photo || '',
      reviewTo: p.review_to || 'line',
      place: p.place || '',
      minsOverride: p.mins_locked && p.mins ? String(p.mins) : '',
      url: p.slug,
      tags: marks.join(', '),
      breaking: (p.tags || []).some((t) => t.toLowerCase() === 'breaking'),
      featured: !!p.featured,
      trending: !!p.trending,
      pin: RANK_PIN(p.rank == null ? 1 : p.rank),
      img: p.img || '',
      alt: p.alt || '',
      credit: p.credit || '',
      paid: !!p.sponsored,
      letter: p.in_letter !== false,
      clickable: p.clickable !== false,
      headlineSize: p.headline_size || '',
      headlineWeight: p.headline_weight || '',
      bodySize: p.body_size || '',
      pair: hit ? { id: hit.id, title: hit.title, lang: hit.lang } : null,
      noAds: !!p.no_ads,
      noPush: !!p.no_push,
      autoTranslate: p.translate_on_publish !== false,
      fbOn: !!p.fb_on,
      fbCaption: p.fb_caption || '',
      writerSignoff: !!p.writer_signoff,
      correction: p.correction || '',
      adsEvery: String(p.ads_every == null ? 3 : p.ads_every),
      expires: p.expires_at ? nptWall(new Date(p.expires_at)) : '',
      publish: p.published ? 'now' : p.scheduled_at ? 'later' : 'draft',
      when: p.scheduled_input || prev.when,
    }));
    setPhotoName(p.img ? `${p.img} is the picture on file.` : 'No picture chosen.');
    setComposerReset((n) => n + 1);
    setEditing(p.id);
    setReviewing(!!p.submitted_at);
    setLockedBy(p.locked_by || '');
    setNoteDraft('');
    if (p.id > 0) {
      void holdLock(p.id);
      void loadNotes(p.id);
    } else {
      setNotes([]);
    }
    setReturnTab(tab === 'new' ? 'library' : tab);
    setTab('new');
    toast('Opened in the composer. Saving writes over this piece instead of filing a new one.');
  };

  /* The dashboard's review list carries an id, not a row, so the piece is fetched the
     way the library fetches it before handing it to the composer (1). */
  const openById = async (id: number) => {
    if (auth !== 'in') {
      toast('Sign in to the desk to open that piece.');
      return;
    }
    try {
      const res = await deskApi(`/api/desk/pieces/${id}/`);
      if (!res.ok) throw new Error('open');
      editPiece((await res.json()) as DeskPiece);
    } catch {
      toast('The desk API would not hand that piece over.');
    }
  };

  const buildPieceFields = () => {
    const marks = c.tags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      kind: c.kind,
      title: c.title,
      dek: c.dek,
      title_ne: c.lang === 'ne' ? c.title : '',
      dek_ne: c.lang === 'ne' ? c.dek : '',
      body: c.body,
      label: c.kind === 'news' ? 'News' : (c.label === 'News' ? 'Opinion' : c.label),
      subject: c.subject,
      section: c.sub,
      tags: c.breaking ? marks.concat(marks.indexOf('breaking') === -1 ? ['breaking'] : []) : marks,
      sponsored: c.paid,
      in_letter: c.letter,
      clickable: c.clickable,
      headline_size: c.headlineSize,
      headline_weight: c.headlineWeight,
      body_size: c.bodySize,
      no_push: c.noPush,
      translate_on_publish: c.autoTranslate,
      fb_on: c.fbOn,
      fb_caption: c.fbCaption,
      ...(canPublish ? { writer_signoff: c.writerSignoff } : {}),
      img: c.img,
      credit: c.credit,
      alt: c.alt,
      author: c.author,
      author_photo: c.authorPhoto,
      title_card: c.titleCard,
      kicker: c.kicker,
      place: c.place,
      lang: c.lang,
      translation_of: c.pair ? c.pair.id : null,
      mins_locked: c.minsOverride !== '',
      ...(c.minsOverride !== '' ? { mins: Math.max(1, parseInt(c.minsOverride, 10) || 1) } : {}),
      ads_every: Math.max(0, parseInt(c.adsEvery, 10) || 0),
      no_ads: c.noAds,
      correction: c.correction.trim(),
      expires_at: c.expires ? `${c.expires}:00+05:45` : null,
      featured: c.featured,
      trending: c.trending,
      rank: PIN_RANK[c.pin],
    };
  };

  const submitComposer = async (mode: 'draft' | 'now' | 'later') => {
    setComposerNote('');
    if (mode !== 'draft' && !c.title.trim()) {
      toast('Write a headline before publishing or scheduling this piece.');
      setComposerNote('A headline is required before a piece can leave the draft desk.');
      document.getElementById('cTitle')?.focus();
      return;
    }
    if (mode === 'draft' && !c.title.trim() && !c.body.replace(/<[^>]+>/g, '').trim()) {
      toast('Write a headline or some body text before saving a draft.');
      setComposerNote('A completely blank piece cannot be saved.');
      document.getElementById('cTitle')?.focus();
      return;
    }
    if (mode === 'later' && !c.when) {
      toast('Pick the date and time for the schedule first.');
      setComposerNote('Choose when this piece should publish before scheduling it.');
      return;
    }
    if (mode === 'later' && c.when < nptWall(new Date())) {
      toast('That Nepal Time has already passed. Pick a later time or choose Publish now.');
      setComposerNote('The schedule time is in the past (Nepal Time). Pick a time ahead of now, or choose Publish now.');
      return;
    }
    if (mode !== 'draft' && c.label === 'Guest contribution' && !c.writerSignoff) {
      toast('A guest contribution needs the writer sign-off switch before it can publish or be scheduled.');
      setComposerNote('Writer sign-off is still off. Get the final text signed off and switch it on first (9.7).');
      return;
    }
    const filed = buildPieceFields();
    const schedule =
      mode === 'later'
        ? { scheduled_at: `${c.when}:00+05:45` }
        : mode === 'draft'
          ? { scheduled_at: null, status: 'draft' }
          : {};
    const payload =
      editing == null
        ? Object.assign({ slug: c.url }, filed, schedule)
        : Object.assign({}, filed, schedule);
    const line = mode === 'draft' ? DRAFT_TOAST : mode === 'now' ? PUBLISH_TOAST : SCHEDULE_TOAST;
    if (auth === 'in') {
      try {
        const res =
          editing == null
            ? await deskApi('/api/desk/pieces/', { method: 'POST', body: JSON.stringify(payload) })
            : await deskApi(`/api/desk/pieces/${editing}/`, {
                method: 'PATCH',
                body: JSON.stringify(payload),
              });
        if (!res.ok) {
          if (res.status === 409) {
            const d: { detail?: string } = await res.json().catch(() => ({}));
            const line2 = d.detail || 'Another seat is editing this piece.';
            setLockedBy(line2.replace(/ is editing this piece\.$/, ''));
            toast(line2);
            setComposerNote(line2);
            return;
          }
          throw new Error(await apiDetail(res, 'The desk API refused that. Nothing was saved.'));
        }
        const piece: PieceResponse = await res.json();
        const id = editing == null ? piece.id : editing;
        if (mode === 'now' && id != null) {
          const pub = await deskApi(`/api/desk/pieces/${id}/publish/`, {
            method: 'POST',
            body: JSON.stringify({ action: 'publish' }),
          });
          if (!pub.ok) {
            const msg = await apiDetail(pub, 'The text saved, but publishing was refused.');
            setEditing(id);
            toast(msg);
            setComposerNote(msg);
            return;
          }
        }
        if (mode === 'draft') {
          /* Keep the saved id and the text in the editor: saving a second time updates
             this draft instead of filing a duplicate beside it. */
          setEditing(id ?? editing);
          toast('Draft saved on the desk. The text stays right here so you can keep writing or send it for review.');
          setComposerNote('Draft saved. Reopening it from Schedule (Drafts on the desk) or Library brings all of this text back.');
          setLibTick((n) => n + 1);
          void loadBell();
          void loadQueue(false, queuePage, 1);
          return;
        }
        setEditing(null);
        toast(editing == null ? line : `Saved. ${line.charAt(0).toLowerCase()}${line.slice(1)}`);
        setLibTick((n) => n + 1);
        void loadBell();
        if (mode === 'later') {
          await loadQueue(false, 1, draftPage);
          goTab('scheduled');
          return;
        }
        if (mode === 'now') goTab('library');
        return;
      } catch (err) {
        const msg = err instanceof Error && err.message ? err.message : 'The desk API could not be reached; the piece was not saved.';
        toast(msg);
        setComposerNote(msg);
        return;
      }
    }
    toast(line);
    if (auth === 'demo') {
      setComposerNote('Demo mode: the desk API is unreachable, so nothing was saved.');
    }
  };

  /* ------------------------------------------------------- the hand-off */

  /* The bench lock (5): whoever opens a piece claims it, and a 409 names the seat
     already inside. Force walks in anyway. */
  const holdLock = async (id: number, force = false) => {
    if (auth !== 'in') return;
    try {
      const res = await deskApi(`/api/desk/pieces/${id}/lock/`, {
        method: 'POST',
        body: JSON.stringify(force ? { force: true } : {}),
      });
      const d: { locked_by?: string; detail?: string } = await res.json().catch(() => ({}));
      if (res.ok) {
        setLockedBy(d.locked_by || '');
        return;
      }
      if (res.status === 409) {
        setLockedBy((d.detail || '').replace(/ is editing this piece\.$/, ''));
        toast(d.detail || 'Another seat is editing this piece.');
      }
    } catch {
      /* The lock is a courtesy between seats; a dead API just leaves the bench open. */
    }
  };

  const takeOver = async () => {
    if (editing == null) return;
    await holdLock(editing, true);
    toast('The bench is yours now.');
  };

  const loadNotes = async (id: number) => {
    setNotes([]);
    if (auth !== 'in') return;
    try {
      const res = await deskApi(`/api/desk/pieces/${id}/notes/`);
      const d: { notes?: NoteRow[] } = await res.json().catch(() => ({}));
      if (res.ok) setNotes(d.notes || []);
    } catch {
      /* An empty note rail is honest. */
    }
  };

  const addNote = async () => {
    const body = noteDraft.trim();
    if (!body || editing == null) return;
    if (auth === 'in') {
      try {
        const res = await deskApi(`/api/desk/pieces/${editing}/notes/`, {
          method: 'POST',
          body: JSON.stringify({ body }),
        });
        const d: NoteRow = await res.json().catch(() => ({ id: 0, actor: '', body: '', at: '' }));
        if (!res.ok) throw new Error('note');
        setNotes((rows) => rows.concat(d));
        setNoteDraft('');
        return;
      } catch {
        toast('The desk API refused that. The note was not kept.');
        return;
      }
    }
    toast('The desk API refused that. The note was not kept.');
  };

  const dropNote = async (row: NoteRow) => {
    if (editing == null) return;
    if (auth === 'in') {
      try {
        const res = await deskApi(`/api/desk/pieces/${editing}/notes/${row.id}/`, { method: 'DELETE' });
        if (!res.ok) throw new Error('note');
      } catch {
        toast('The desk API refused that. The note is still there.');
        return;
      }
    }
    setNotes((rows) => rows.filter((n) => n.id !== row.id));
    toast('Note torn up.');
  };

  const submitForReview = async () => {
    setComposerNote('');
    if (!c.title.trim()) {
      toast('Write a headline before sending this piece for review.');
      setComposerNote('A headline is required so the reviewer knows what they are opening.');
      document.getElementById('cTitle')?.focus();
      return;
    }
    if ((c.kind === 'article' && !okArticle) || (c.kind === 'news' && !okNews)) {
      toast('Your seat cannot file on this publication line.');
      setComposerNote('Switch the publication line to one your seat can file on first.');
      return;
    }
    if (auth !== 'in') {
      toast('Sign in to the desk to send a piece for review.');
      return;
    }
    try {
      const payload = Object.assign(
        {},
        buildPieceFields(),
        editing == null ? { slug: c.url, scheduled_at: null } : {},
      );
      const saveRes = editing == null
        ? await deskApi('/api/desk/pieces/', { method: 'POST', body: JSON.stringify(payload) })
        : await deskApi(`/api/desk/pieces/${editing}/`, { method: 'PATCH', body: JSON.stringify(payload) });
      if (!saveRes.ok) {
        throw new Error(await apiDetail(saveRes, 'The desk API refused the save. The piece was not sent for review.'));
      }
      const saved: PieceResponse = await saveRes.json();
      const id = saved.id || editing;
      if (!id) throw new Error('The piece saved without an address. Try again.');
      const res = await deskApi(`/api/desk/pieces/${id}/submit/`, {
        method: 'POST',
        body: JSON.stringify({ review_to: c.reviewTo || 'line' }),
      });
      if (!res.ok) {
        throw new Error(await apiDetail(res, 'The desk API refused that. The piece was not filed.'));
      }
      setEditing(id);
      setReviewing(true);
      setLibTick((n) => n + 1);
      void loadBell();
      const msg = `Sent to ${reviewTargetLabel}. They get a bell notice that opens this piece directly.`;
      toast(msg);
      setComposerNote(msg);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'The desk API refused that. The piece was not filed.';
      toast(msg);
      setComposerNote(msg);
    }
  };

  const approvePiece = async (publish: boolean) => {
    if (editing == null) return;
    if (auth === 'in') {
      try {
        const res = await deskApi(`/api/desk/pieces/${editing}/approve/`, {
          method: 'POST',
          body: JSON.stringify(publish ? { action: 'publish' } : {}),
        });
        if (!res.ok) throw new Error('approve');
      } catch {
        toast('The desk API refused that. Nothing changed.');
        return;
      }
    }
    setReviewing(false);
    setLibTick((n) => n + 1);
    void loadBell();
    if (publish) void loadQueue(false, queuePage, draftPage);
    toast(publish ? PUBLISH_TOAST : 'Approved. The piece is off review; publish when you are ready.');
    if (publish) goTab('library');
  };

  /* --------------------------------------------------------------- queue */

  const unschedule = async (row: QueueRow) => {
    if (auth === 'in' && row.id > 0) {
      try {
        const res = await deskApi(`/api/desk/pieces/${row.id}/`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'draft' }),
        });
        if (!res.ok) throw new Error('unschedule');
        toast(UNPUBLISH_TOAST);
        setQueueRows((rows) => rows.filter((r) => r.id !== row.id));
        setLibTick((n) => n + 1);
        void loadQueue(false, queuePage > 1 && queueRows.length <= 1 ? queuePage - 1 : queuePage, draftPage);
        return;
      } catch {
        toast('The desk API refused that. The schedule is unchanged.');
        return;
      }
    }
    toast(UNPUBLISH_TOAST);
  };

  const publishDraft = async (row: QueueRow) => {
    if (auth === 'in' && row.id > 0) {
      try {
        const res = await deskApi(`/api/desk/pieces/${row.id}/publish/`, {
          method: 'POST',
          body: JSON.stringify({ action: 'publish' }),
        });
        if (!res.ok) throw new Error('publish');
        toast(PUBLISH_TOAST);
        setDraftRows((rows) => rows.filter((r) => r.id !== row.id));
        setQueueRows((rows) => rows.filter((r) => r.id !== row.id));
        setLibTick((n) => n + 1);
        void loadQueue(false, queuePage, draftPage > 1 && draftRows.length <= 1 ? draftPage - 1 : draftPage);
        return;
      } catch {
        toast('The desk API refused that. The draft is unchanged.');
        return;
      }
    }
    toast(PUBLISH_TOAST);
  };

  /* ------------------------------------------------------------- history */

  const revert = async (row: VersionRow) => {
    const n = row.label.replace(/[^0-9]/g, '') || row.label;
    if (auth === 'in' && history.id != null && history.id > 0) {
      try {
        const res = await deskApi(`/api/desk/pieces/${history.id}/revert/`, {
          method: 'POST',
          body: JSON.stringify({ version_id: row.id }),
        });
        if (!res.ok) throw new Error('revert');
      } catch {
        toast('The desk API refused that. The live text is unchanged.');
        return;
      }
    }
    toast(`Version ${n} restored as the live text. The old version stays in history.`);
    setRestored((ids) => (ids.indexOf(row.id) === -1 ? ids.concat(row.id) : ids));
    if (auth === 'in' && history.id != null && history.id > 0) {
      await loadHistory(history.id, history.piece, 1);
    }
  };

  /* --------------------------------------------------------------- seats */

  const addSeat = async () => {
    const name = seatName.trim();
    if (!name) {
      toast('Give the seat a name first.');
      return;
    }
    const roleValue = seatRole;
    const seatWord = SEAT_LABEL[roleValue] || roleValue;
    const row: SeatRow = {
      id: -(Date.now()),
      name,
      seat: seatWord,
      status: 'Active',
      removable: true,
    };
    if (auth === 'in') {
      try {
        const res = await deskApi('/api/desk/seats/', {
          method: 'POST',
          body: JSON.stringify({ name, role: roleValue, email: seatEmail.trim(), password: seatPass }),
        });
        if (!res.ok) throw new Error('seat');
        const data: SeatApiRow = await res.json();
        if (typeof data.id === 'number') row.id = data.id;
        setSeats((rows) => rows.concat(row));
        setSeatName('');
        setSeatEmail('');
        setSeatPass('');
        toast(`${name} can sign in as ${seatWord} now.`);
        return;
      } catch {
        toast('The desk API refused that. The seat was not created.');
        return;
      }
    }
    setSeats((rows) => rows.concat(row));
    setSeatName('');
    setSeatEmail('');
    setSeatPass('');
    toast(`${name} can sign in as ${seatWord} now.`);
    if (auth === 'demo') setSeatsSrc('mock');
  };

  const removeSeat = async (row: SeatRow) => {
    if (auth === 'in' && row.id > 0) {
      try {
        const res = await deskApi(`/api/desk/seats/${row.id}/`, { method: 'DELETE' });
        if (!res.ok) throw new Error('seat');
      } catch {
        /* The prototype removed the row without a server; keep that behaviour. */
      }
    }
    setSeats((rows) => rows.filter((r) => r.id !== row.id));
  };

  /* ----------------------------------------------------------------- ads */

  const patchSlot = async (n: number, body: Record<string, unknown>): Promise<boolean> => {
    if (auth !== 'in') return false;
    try {
      const res = await deskApi(`/api/desk/ads/${n}/`, { method: 'PATCH', body: JSON.stringify(body) });
      return res.ok;
    } catch {
      return false;
    }
  };

  const switchSlot = async (n: number, checked: boolean) => {
    const prev = ads;
    const cur = ads.find((s) => s.n === n);
    const nextFill: AdSlotState['fill'] = checked && (!cur || cur.fill === 'off') ? 'banner' : cur ? cur.fill : 'banner';
    setAds((rows) => rows.map((s) => (s.n === n ? { ...s, live: checked, fill: nextFill } : s)));
    const state = !checked || nextFill === 'off' ? 'closed' : nextFill;
    if (auth !== 'in') {
      toast('Demo view only. Sign in to the desk to change live ad slots.');
      return;
    }
    if (await patchSlot(n, { state, position: n === 1 ? 'under_lead' : n === 2 ? 'in_piece' : 'side' })) {
      toast(`Slot ${n} is ${checked ? 'on' : 'closed'} on the reader pages now.`);
    } else {
      setAds(prev);
      toast(`Slot ${n} could not be changed. Nothing was saved.`);
    }
  };

  const fillSlot = async (n: number, fill: AdSlotState['fill']) => {
    const prev = ads;
    const live = fill !== 'off';
    setAds((rows) => rows.map((s) => (s.n === n ? { ...s, fill, live } : s)));
    if (auth !== 'in') return;
    const ok = await patchSlot(n, { state: fill === 'off' ? 'closed' : fill, position: n === 1 ? 'under_lead' : n === 2 ? 'in_piece' : 'side' });
    if (ok) toast(fill === 'off' ? `Slot ${n} is closed.` : `Slot ${n} now runs ${fill === 'adsense' ? 'AdSense code' : 'your banner'}.`);
    else {
      setAds(prev);
      toast('The fill could not be changed. Nothing was saved.');
    }
  };

  const uploadBanner = async (n: number, file: File | undefined) => {
    if (!file) return;
    setAds((rows) => rows.map((s) => (s.n === n ? { ...s, alt: s.alt || file.name } : s)));
    try {
      const upFile = await deskUpload(file);
      setAds((rows) => rows.map((s) => (s.n === n ? { ...s, img: upFile.url, fill: s.fill === 'off' ? 'banner' : s.fill } : s)));
      toast('Banner picture uploaded. Press Save ad settings to publish it.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'The banner picture could not be uploaded.');
    }
  };

  const saveAds = async () => {
    if (auth !== 'in') {
      toast('Demo view only. Sign in to the desk to save ad settings.');
      return;
    }
    // A live banner runs only with alt text (10.5); the API refuses it without one.
    const missing = ads.find((s) => s.live && s.fill === 'banner' && s.img && !s.alt.trim());
    if (missing) {
      toast(`Slot ${missing.n} needs alt text for its banner. Describe the picture for a reader who cannot see it, then save again.`);
      return;
    }
    let failed = 0;
    for (const s of ads) {
      const state = !s.live || s.fill === 'off' ? 'closed' : s.fill;
      const ok = await patchSlot(s.n, {
        state,
        position: s.n === 1 ? 'under_lead' : s.n === 2 ? 'in_piece' : 'side',
        adsense_code: s.code,
        img: s.img,
        url: s.url,
        alt_text: s.alt,
        brand: s.brand,
        head: s.head,
        sub: s.sub,
        cta: s.cta,
      });
      if (!ok) failed += 1;
    }
    if (!failed) toast('Ad settings saved. The reader pages show these slots now.');
    else toast(`${failed} ad slot${failed === 1 ? '' : 's'} could not be saved. Check the settings and press Save again.`);
  };

  /* -------------------------------------------------------------- alerts */

  const saveAlertSettings = async () => {
    const kinds = pushWho === 'breaking' ? ['breaking'] : ['breaking', 'lead_opinion'];
    if (!(auth === 'in')) {
      toast('The desk API is unreachable, so alert settings were not saved.');
      return;
    }
    try {
      const res = await deskApi('/api/desk/alerts/', {
        method: 'PATCH',
        body: JSON.stringify({ max_per_day: Math.max(1, Math.min(3, alertsMax)), kinds }),
      });
      if (!res.ok) throw new Error('alerts');
      toast('Alert mode and daily cap saved.');
      setAlertTick((n) => n + 1);
    } catch {
      toast('The desk API refused that. Alert settings are unchanged (only an owner or opinion editor saves these).');
    }
  };

  useEffect(() => {
    if (tab !== 'alerts' || auth !== 'in') return;
    deskApi('/api/desk/alerts/')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: AlertsApiData | null) => {
        if (!d) return;
        setPushWho((d.kinds || []).indexOf('lead_opinion') !== -1 ? 'opinion' : 'breaking');
        if (typeof d.max_per_day === 'number') setAlertsMax(Math.min(3, Math.max(1, d.max_per_day)));
        setAlertsSrc('api');
      })
      .catch(() => {});
  }, [tab, auth]);

  const queueAlert = async () => {
    if (!(auth === 'in')) {
      toast('The desk API is unreachable, so no alert was sent.');
      return;
    }
    if (!pushTitle.trim() || !pushLink.trim()) {
      toast('An alert needs a headline and a direct link to the piece on this site.');
      return;
    }
    try {
      const queued = await deskApi('/api/desk/alerts/queue/', {
        method: 'POST',
        body: JSON.stringify({ title: pushTitle.trim(), body: pushBody.trim(), url: pushLink.trim(), kind: manualKind }),
      });
      if (!queued.ok) {
        const err: { detail?: string } = await queued.json().catch(() => ({}));
        toast(err.detail || 'The desk API refused that. No alert was sent.');
        return;
      }
      const qd: { sent_to?: number } = await queued.json();
      setAlertTick((n) => n + 1);
      toast(`Alert sent to ${qd.sent_to || 0} subscribed browser${qd.sent_to === 1 ? '' : 's'}.`);
    } catch {
      toast('The desk API refused that. No alert was sent.');
    }
  };

  /* -------------------------------------------------------------- render */

  const tabLabel = TABS.find(([name]) => name === tab)?.[1] || '';
  const crumb = tab === 'new' ? (editing != null ? 'Edit a piece' : 'Create') : tabLabel;
  /* The bar's query: it narrows the drawer to the screen the seat names. */
  const q = jump.trim().toLowerCase();
  const shown: NavNode[] = NAV.map((node) => {
    if (node.tab) return q && node.label.toLowerCase().indexOf(q) === -1 ? null : node;
    const items = (node.items || []).filter((l) => !q || l.label.toLowerCase().indexOf(q) !== -1);
    return items.length ? { ...node, items } : null;
  }).filter((n): n is NavNode => n !== null);
  const plainBody = c.body.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').trim();
  const words = plainBody ? plainBody.split(/\s+/).length : 0;
  const readMin = Math.max(1, Math.round(words / 220));
  const previewPiece = useMemo<PieceDetail>(() => {
    const marks = c.tags.split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.toLowerCase());
    if (c.breaking && marks.indexOf('breaking') === -1) marks.push('breaking');
    return {
      kind: c.kind,
      slug: c.url || 'draft-preview',
      label: c.kind === 'news' ? 'News' : c.label || 'Opinion',
      subject: c.subject,
      section: c.sub,
      tags: marks,
      sponsored: c.paid,
      title: c.title || 'Headline goes here',
      dek: c.dek || 'The one line that makes a reader stay.',
      title_card: c.titleCard,
      title_ne: '',
      dek_ne: '',
      kicker: c.kicker,
      author: c.author,
      author_photo: c.authorPhoto,
      place: c.place,
      lang: c.lang || 'en',
      translation_of: c.pair ? c.pair.id : null,
      mins: c.minsOverride ? Math.max(1, parseInt(c.minsOverride, 10) || readMin) : readMin,
      mins_locked: c.minsOverride !== '',
      views: 0,
      img: c.img,
      alt: c.alt,
      credit: c.credit,
      clickable: c.clickable,
      ads_every: Math.max(0, parseInt(c.adsEvery, 10) || 0),
      no_ads: c.noAds,
      ads_enabled: !c.noAds,
      correction: c.correction.trim(),
      expires_at: null,
      when: '',
      date_iso: new Date().toISOString(),
      headline_size: c.headlineSize,
      headline_weight: c.headlineWeight,
      body_size: c.bodySize,
      featured: c.featured,
      in_letter: c.letter,
      body: c.body || '<p>First paragraph.</p>',
      pair: [],
    };
  }, [c, readMin]);

  /* Every step of the door lives in the card: the address and password, the temporary
     password swap, the QR, the code or a recovery sheet, and the mailed reset. The desk
     itself is only ever drawn for a seat that has proved both halves. */
  if (auth === 'out' || auth === 'checking') return <DeskSignIn />;

  if (auth === 'unseated')
    return (
      <div className="dlogin">
        <div className="dlogin-brand">
          <div className="dlogin-lockup">
            <span className="dlogin-mark" aria-hidden="true">
              N
            </span>
            <p className="dlogin-kicker">NNA Media Nepal · The desk</p>
          </div>
          <p className="dlogin-foot">
            The console behind www.news-24.today. Everything the site carries is filed from here.
          </p>
        </div>
        <div className="dlogin-side">
          <div className="dlogin-card">
            <h1>Signed in, no desk</h1>
            <p className="dlogin-sub">
              {session?.user.email || 'That address'} holds a staff seat and its second factor
              passed, but no publishing desk is attached to it yet.
            </p>
            <p className="dlogin-note">
              Console access is a set of permission keys, and this desk is a seat of its own. An
              owner lays one from the Seats screen; signing in again will not change it.
            </p>
            <ConfirmButton
              className="btn"
              question="Sign out of the desk?"
              detail="Anything in the composer that has not been saved is dropped."
              title="Signs this seat out of the desk. Anything unsaved in the composer is dropped."
              onConfirm={() => void signOut()}
            >
              Sign out
            </ConfirmButton>
          </div>
        </div>
      </div>
    );

  return (
    <div className="desk-shell">
      <DeskButtonBusy />
      <aside className="sdrawer">
        <div className="sdrawer-brand">
          <span className="sdrawer-glyph" aria-hidden="true">N</span>
          <span className="sdrawer-names">
            <b>NNA Media Nepal</b>
            <em>Desk console</em>
          </span>
        </div>
        <nav className="sdrawer-nav">
          {shown.map((node) => {
            if (node.tab) {
              const ok = allowed.indexOf(node.tab) !== -1;
              return (
                <button
                  key={node.key}
                  type="button"
                  className={`dleaf${tab === node.tab ? ' is-on' : ''}${ok ? '' : ' is-locked'}`}
                  disabled={!ok}
                  title={ok ? TAB_NOTE[node.tab] : LOCKED_TITLE}
                  onClick={() => node.tab && goTab(node.tab)}
                >
                  <span className="dleaf-ic">{ICONS[node.tab]}</span>
                  <span>{node.label}</span>
                </button>
              );
            }
            return (
              <div className="dgroup" key={node.key}>
                <span className="dgroup-label">{node.label}</span>
                {(node.items || []).map((leaf) => {
                  const ok = allowed.indexOf(leaf.tab) !== -1;
                  return (
                    <button
                      key={leaf.tab}
                      type="button"
                      className={`dleaf${tab === leaf.tab ? ' is-on' : ''}${ok ? '' : ' is-locked'}`}
                      disabled={!ok}
                      title={ok ? TAB_NOTE[leaf.tab] : LOCKED_TITLE}
                      onClick={() => goTab(leaf.tab)}
                    >
                      <span className="dleaf-ic">{ICONS[leaf.tab]}</span>
                      <span>{leaf.label}</span>
                      {bell.routes[leaf.tab] > 0 && <em>{bell.routes[leaf.tab] > 99 ? '99+' : bell.routes[leaf.tab]}</em>}
                    </button>
                  );
                })}
              </div>
            );
          })}
          {!shown.length && <p className="dnav-note">No screen is called “{jump.trim()}”.</p>}
        </nav>
        <div className="sdrawer-foot">
          <a
            className="sdrawer-visit"
            href="/"
            onClick={(e) => {
              e.preventDefault();
              location.href = location.origin.replace('//admin.', '//');
            }}
          >
            <span className="dleaf-ic">{ICONS.go}</span>
            <span>View the site</span>
          </a>
          <div className="sdrawer-seat">
            <span className="sdrawer-avatar" aria-hidden="true">{(me ? me.name : 'G').charAt(0).toUpperCase()}</span>
            <span className="sdrawer-who">
              <b>{me ? me.name : 'Guest'}</b>
              <em>{SEAT_LABEL[role] || role}</em>
            </span>
          </div>
          <ConfirmButton
            className="sdrawer-out"
            question="Log out of the desk?"
            detail="Anything in the composer that has not been saved is dropped."
            title="Log out. Ends this seat's session and returns to the sign-in door."
            onConfirm={signOut}
          >
            <span className="dleaf-ic">{ICONS.logout}</span>
            <span>Log out</span>
          </ConfirmButton>
        </div>
      </aside>

      <div className="desk-canvas">
        <header className="desk-top">
          <label className="desk-jump">
            {ICONS.search}
            <input
              value={jump}
              onChange={(e) => setJump(e.target.value)}
              placeholder="Jump to a screen"
              aria-label="Jump to a screen"
              type="search"
              name="deskJump"
              autoComplete="off"
            />
          </label>
          <div className="desk-top-r">
            {/* The desk keeps the reader's theme choice and fills the window on request.
                Both are labelled, so neither hides behind a mark you have to guess. */}
            <button
              type="button"
              className="theme-btn"
              aria-pressed={theme === 'dark' ? 'true' : 'false'}
              title={theme === 'dark'
                ? 'Light mode. Puts the desk back on a white page and remembers the choice for next time.'
                : 'Dark mode. Dims the desk for night work and remembers the choice for next time.'}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              <i></i>
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              className="theme-btn"
              aria-pressed={full ? 'true' : 'false'}
              title={full
                ? 'Leave full screen. Brings the browser bar and the taskbar back.'
                : 'Full screen. Fills the whole window with the desk and hides the browser bar.'}
              onClick={toggleFull}
            >
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none"
                stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" />
              </svg>
              <span>{full ? 'Exit full screen' : 'Full screen'}</span>
            </button>
            {/* Role switching is off: the seat signed into decides the desk, for every
                seat including the owner. The row stays as the seat's own mark. */}
            <span
              className="desk-role"
              title="Role switching is off. The seat you signed in with decides what you see."
            >
              {SEAT_LABEL[role] || role}
            </span>
            <div className="bell" ref={trayRef}>
              <button
                type="button"
                className={`icon-btn${bell.unread > 0 ? ' armed' : ''}`}
                aria-label={bell.unread > 0 ? `${bell.unread} unread notices` : 'No unread notices'}
                aria-expanded={bellOpen}
                title="The bell. Everything waiting on this seat: a piece filed for review, a piece on the clock, a reader's letter, an alert on the bench."
                onClick={() => {
                  const next = !bellOpen;
                  setBellOpen(next);
                  if (next && auth === 'in') void loadBell();
                }}
              >
                {ICONS.bell}
                {bell.unread > 0 && <span className="bell-count">{bell.unread > 99 ? '99+' : bell.unread}</span>}
              </button>
              {bellOpen && (
                <div className="bell-tray" role="dialog" aria-label="Notices for this seat">
                  <div className="bell-tray-head">
                    <b>What arrived</b>
                    {bell.unread > 0 && (
                      <ConfirmButton
                        className="bell-link"
                        question="Mark every notice read?"
                        detail="The tray keeps the notices, but the unread count goes to zero."
                        title="Mark all read. Clears the unread count without removing the notices."
                        onConfirm={() => markRead({ all: true })}
                      >
                        Mark all read
                      </ConfirmButton>
                    )}
                  </div>
                  {bell.items.length === 0 ? (
                    <p className="bell-empty">
                      Nothing is waiting. A piece filed for review, a piece on the clock, a reader&apos;s letter or an alert on the bench lands here.
                    </p>
                  ) : (
                    <ul className="bell-list">
                      {bell.items.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            className={`bell-item kind-${item.kind}`}
                            title="Open the screen this notice belongs to."
                            onClick={() => openNotice(item)}
                          >
                            <span className="bell-item-kind">{KIND_LABEL[item.kind] || item.kind}</span>
                            <span className="bell-item-text">{item.text}</span>
                            <span className="bell-item-ago">{ago(item.at)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="desk-head">
          <p className="desk-crumb">
            <b>NNA Media Nepal</b> <span>▸</span> {crumb}
          </p>
        </div>

        <main className="desk-body" id="main">
          <>
            {auth === 'demo' && (
            <div className="note" role="status">
              The Django desk API is unreachable, so the desk is demonstrating with the prototype&apos;s demo data.
              Nothing you do here is saved; sign-in and every write need the API.
            </div>
          )}

          {/* dashboard */}
          <section className="pane tabpane" id="pane-dashboard" hidden={tab !== 'dashboard'}>
            {visited.indexOf('dashboard') !== -1 && (
              <>
            <DashboardPane seated={auth === 'in'} onNew={() => goTab('new')} onOpenPiece={(id) => void openById(id)} />
              </>
            )}
          </section>

          {/* today */}
          <section className="pane tabpane" id="pane-today" hidden={tab !== 'today'}>
            {visited.indexOf('today') !== -1 && (
              <>
            <TodayPane seated={auth === 'in'} onOpen={(t) => goTab(t as TabName)} onEdit={editPiece} tick={libTick} />
              </>
            )}
          </section>

          {/* compose */}
          <section className="pane tabpane" id="pane-new" hidden={tab !== 'new'}>
            {visited.indexOf('new') !== -1 && (
              <>
            <div className="desk-editing">
              <ConfirmButton
                className="btn btn--ghost btn--sm"
                question="Leave the composer?"
                detail={editing != null
                  ? 'The hold on this piece is released so another seat can pick it up. Nothing already saved is lost.'
                  : 'Nothing in the composer is saved until you file it.'}
                title="Back. Leaves the composer and releases the hold on the piece."
                onConfirm={closeComposer}
              >
                ← Back
              </ConfirmButton>
              <span>
                {editing != null
                  ? `The composer holds piece #${editing}. Saving writes over that piece; the river keeps its place until you do.`
                  : 'Filing a new piece. Nothing leaves the desk until you say so.'}
              </span>
              {(editing != null || c.title.trim() !== '' || c.body.replace(/<[^>]+>/g, '').trim() !== '') && (
                <ConfirmButton
                  className="btn btn--ghost btn--sm"
                  question="Start a new blank piece?"
                  detail={editing != null
                    ? 'The editor is cleared and the hold on this piece is released. Anything typed here and not saved is dropped.'
                    : 'Anything typed here and not saved is cleared.'}
                  title="Clears the editor for a brand new piece and releases the hold on any piece open here."
                  onConfirm={() => startBlankPiece()}
                >
                  New blank piece
                </ConfirmButton>
              )}
            </div>
            {editing != null && lockedBy && lockedBy !== (me?.name || '') && (
              <div className="desk-editing">
                <span>{lockedBy} is editing this piece.</span>
                <ConfirmButton
                  className="btn btn--ghost btn--sm"
                  question={`Take the piece off ${lockedBy}?`}
                  detail="Their hold is released and this seat becomes the one editing. Anything they typed and did not save is dropped."
                  title="Take over. Moves the editing hold to this seat."
                  onConfirm={takeOver}
                >
                  Take over
                </ConfirmButton>
              </div>
            )}
            {editing != null && reviewing && (
              <div className="desk-editing" id="reviewBanner">
                <span>In review with {reviewTargetLabel}. The reviewer finds it in their bell, and clicking that notice opens this exact piece. It stays off the site until a publishing editor approves it.</span>
              </div>
            )}
            <div className="desk-compose">
              {/* left card: the piece and its furniture */}
              <div className="block desk-card">
                <div className="field">
                  <span className="label">Publication line</span>
                  <div className="seg">
                    <button
                      type="button"
                      className={c.kind === 'article' ? 'is-on' : undefined}
                      disabled={!okArticle}
                      title={okArticle
                        ? 'Publication line: Article. An editorial, opinion column, commentary or guest contribution, and it carries a read count.'
                        : LOCKED_TITLE}
                      onClick={() => {
                        setC((p) => ({ ...p, ...kindFields('article') }));
                        setMode('article');
                      }}
                    >
                      Article
                    </button>
                    <button
                      type="button"
                      className={c.kind === 'news' ? 'is-on' : undefined}
                      disabled={!okNews}
                      title={okNews
                        ? 'Publication line: News. A desk written news item. No read count is shown to readers.'
                        : LOCKED_TITLE}
                      onClick={() => {
                        setC((p) => ({ ...p, ...kindFields('news') }));
                        setMode('news');
                      }}
                    >
                      News
                    </button>
                  </div>
                  <p className="hint">
                    {c.kind === 'article'
                      ? 'Editorial, opinion, commentary or a guest contribution. Carries a read count.'
                      : 'A desk written news item. No read count is shown to readers.'}
                  </p>
                </div>

                <div className="field">
                  <span className="label">Piece typography (this piece only, site default otherwise)</span>
                  <div className="grid-2" style={{ rowGap: 10 }}>
                    <div className="field">
                      <label className="label" htmlFor="cHSize">Headline size</label>
                      <select className="select" id="cHSize" value={c.headlineSize} onChange={(e) => up('headlineSize', e.target.value)}>
                        <option value="">Site default</option>
                        <option value="small">Smaller headline</option>
                        <option value="large">Larger headline</option>
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="cHWeight">Headline weight</label>
                      <select className="select" id="cHWeight" value={c.headlineWeight} onChange={(e) => up('headlineWeight', e.target.value)}>
                        <option value="">Site default weight</option>
                        <option value="400">Regular (400)</option>
                        <option value="500">Medium (500)</option>
                        <option value="600">Semibold (600)</option>
                        <option value="700">Bold (700)</option>
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="cBSize">Body size</label>
                      <select className="select" id="cBSize" value={c.bodySize} onChange={(e) => up('bodySize', e.target.value)}>
                        <option value="">Site default body size</option>
                        <option value="small">Smaller body text</option>
                        <option value="large">Larger body text</option>
                      </select>
                    </div>
                  </div>
                  <p className="hint">Headline size, headline weight and body size apply to this piece alone. The typeface and the rest of the site stay unchanged.</p>
                </div>

                <div className="desk-flags">
                  <label className="switch-row">
                    <input
                      className="switch"
                      type="checkbox"
                      checked={c.breaking}
                      onChange={(e) => up('breaking', e.target.checked)}
                    />
                    <span>
                      <strong>Breaking tag</strong>
                      <br />
                      <span className="hint">A tag, not a section. Works on an article or a news item, wears the Breaking chip and is eligible for a push alert.</span>
                    </span>
                  </label>
                  <label className="switch-row">
                    <input
                      className="switch"
                      type="checkbox"
                      disabled={!canFeature}
                      checked={c.pin === 'Top of the river'}
                      onChange={(e) =>
                        up(
                          'pin',
                          e.target.checked
                            ? 'Top of the river'
                            : c.pin === 'Top of the river'
                              ? 'In the river'
                              : c.pin
                        )
                      }
                    />
                    <span>
                      <strong>Show on the slider</strong>
                      <br />
                      <span className="hint">Sits at the very top of the home river while it is live.</span>
                    </span>
                  </label>
                  <label className="switch-row" title={canFeature ? undefined : 'An editor features a piece; a filing seat files it.'}>
                    <input
                      className="switch"
                      type="checkbox"
                      checked={c.featured}
                      disabled={!canFeature}
                      onChange={(e) => up('featured', e.target.checked)}
                    />
                    <span>
                      <strong>Feature at the top</strong>
                      <br />
                      <span className="hint">
                        Sits above all others on Opinion and at the top of its own subject list, whatever the publish date, until switched off (8.3).
                      </span>
                    </span>
                  </label>
                  <label className="switch-row" title={canFeature ? undefined : 'An editor marks what trends.'}>
                    <input
                      className="switch"
                      type="checkbox"
                      checked={c.trending}
                      disabled={!canFeature}
                      onChange={(e) => up('trending', e.target.checked)}
                    />
                    <span>
                      <strong>Trending</strong>
                      <br />
                      <span className="hint">Wears the rising mark wherever the piece is listed (2).</span>
                    </span>
                  </label>
                </div>

                <div className="field">
                  <label className="label" htmlFor="cTitle">
                    Title
                  </label>
                  <input
                    className="input"
                    id="cTitle"
                    maxLength={250}
                    value={c.title}
                    onChange={(e) => up('title', e.target.value)}
                  />
                  <p className="hint">{c.title.length} of 250 characters.</p>
                </div>

                <div className="field">
                  <label className="label" htmlFor="cTitleCard">
                    Card headline
                  </label>
                  <input
                    className="input"
                    id="cTitleCard"
                    maxLength={120}
                    value={c.titleCard}
                    placeholder="The short headline the river cards print. Blank keeps the full title."
                    onChange={(e) => up('titleCard', e.target.value)}
                  />
                  <p className="hint">{c.titleCard.length} of 120 characters.</p>
                </div>

                <div className="field">
                  <label className="label" htmlFor="cDek">
                    One line under the title
                  </label>
                  <input className="input" id="cDek" value={c.dek} onChange={(e) => up('dek', e.target.value)} />
                </div>

                <div className="field">
                  <label className="label" htmlFor="cKicker">
                    {c.kind === 'news' ? 'News label above headline' : 'Kicker'}
                  </label>
                  <input
                    className="input"
                    id="cKicker"
                    value={c.kicker}
                    placeholder={c.kind === 'news' ? 'Blank prints News (or Breaking on a breaking item)' : 'Blank prints none'}
                    onChange={(e) => up('kicker', e.target.value)}
                  />
                  <div className="cat-row" style={{ marginTop: 8 }}>
                    {(c.kind === 'news' ? NEWS_KICKERS : KICKERS).map((k) => (
                      <button
                        key={k}
                        type="button"
                        className={`cat-chip${c.kicker === k ? ' is-on' : ''}`}
                        title={c.kind === 'news' ? `Prints "${k}" as the label above this news headline.` : `Sets the kicker to ${k}. Click to set it.`}
                        onClick={() => up('kicker', c.kind === 'news' && c.kicker === k ? '' : k)}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                  <p className="hint">
                    {c.kind === 'news'
                      ? 'The News label above the headline (Breaking, News, etc.) is yours to choose.'
                      : 'Prints beside the opinion label as a small extra mark. The label above the headline is set under Opinion subject below.'}
                  </p>
                </div>

                <div className="grid-2">
                  <div className="field">
                    <label className="label" htmlFor="cPlace">
                      Dateline
                    </label>
                    <select className="select" id="cPlace" value={c.place} onChange={(e) => up('place', e.target.value)}>
                      <option value="">No dateline</option>
                      {PLACES.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                    <p className="hint">Prints in bold caps at the head of the lead paragraph.</p>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="cMins">
                      Reading time (minutes)
                    </label>
                    <input
                      className="input"
                      id="cMins"
                      type="number"
                      min={1}
                      max={99}
                      placeholder="Counted from the text"
                      value={c.minsOverride}
                      onChange={(e) => up('minsOverride', e.target.value)}
                    />
                    <p className="hint">Blank counts it from the text; a number holds it there.</p>
                  </div>
                </div>

                <div className="field">
                  <label className="label" htmlFor="cAuthor">
                    Author
                  </label>
                  <input className="input" id="cAuthor" value={c.author} onChange={(e) => up('author', e.target.value)} />
                </div>

                <div className="field">
                  <label className="label" htmlFor="cAuthorPhoto">Author profile photo</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                    <span
                      className="author-disc"
                      style={{ width: 48, height: 48, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: '50%' }}
                    >
                      {c.authorPhoto ? (
                        <img src={imgSrc(c.authorPhoto) || ''} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <span>{(c.author || 'N').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || 'N'}</span>
                      )}
                    </span>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <label className="btn btn--ghost btn--sm" style={{ cursor: 'pointer', margin: 0 }} title="Upload a photo from your computer. It saves to the media server and fills the box below.">
                        {authorPhotoBusy ? 'Uploading photo...' : 'Upload photo'}
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          disabled={authorPhotoBusy}
                          onChange={async (e) => {
                            const f = e.target.files && e.target.files[0];
                            if (!f) return;
                            setAuthorPhotoBusy(true);
                            try {
                              const filed = await deskUpload(f);
                              up('authorPhoto', filed.url);
                              toast('Author photo uploaded. Save the draft or send for review to keep it on this piece.');
                            } catch {
                              toast('That photo upload failed. Try another image file.');
                            } finally {
                              setAuthorPhotoBusy(false);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                      {c.authorPhoto && (
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => up('authorPhoto', '')}>
                          Remove photo
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    className="input"
                    id="cAuthorPhoto"
                    placeholder="Photo URL, or use Upload photo above"
                    value={c.authorPhoto}
                    onChange={(e) => up('authorPhoto', e.target.value)}
                  />
                  <p className="hint">Prints in the circle beside the author name on the story and on cards. Leave blank to use the matching Columnists profile photo, or initials if there is none. A reusable author portrait can also be set once on the Columnists screen.</p>
                </div>

                <div className="field">
                  <span className="label">{c.kind === 'news' ? 'News category' : 'Opinion subject'}</span>
                  <div className="cat-row">
                    {SUBJECTS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className={`cat-chip${c.subject === s ? ' is-on' : ''}`}
                        title={c.kind === 'news' ? `Files this news item under ${s}.` : `Prints "Opinion: ${s}" above the headline when the label is Opinion, and drives the Opinions filter.`}
                        onClick={() => up('subject', s)}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <div className="grid-2" style={{ marginTop: 10 }}>
                    {c.kind === 'article' ? (
                      <div className="field">
                        <label className="label" htmlFor="cLabel">
                          Label above headline
                        </label>
                        <select className="select" id="cLabel" value={c.label === 'News' ? 'Opinion' : c.label} onChange={(e) => up('label', e.target.value)}>
                          <option value="Opinion">Opinion: subject</option>
                          <option value="Featured by the Desk">Featured by the Desk</option>
                          <option value="Editorial">Editorial</option>
                          <option value="Guest contribution">Guest Contribution</option>
                          <option value="Commentary">Commentary</option>
                        </select>
                      </div>
                    ) : (
                      <div className="field">
                        <span className="label">Label above headline</span>
                        <p className="hint" style={{ margin: '8px 0 0' }}>{c.kicker || (c.breaking ? 'Breaking' : 'News')} (set in News label above)</p>
                      </div>
                    )}
                    <div className="field">
                      <label className="label" htmlFor="cUrl">
                        Address
                      </label>
                      <input
                        className="input"
                        id="cUrl"
                        value={c.url}
                        placeholder="Leave blank; the desk builds it from the headline"
                        onChange={(e) => up('url', e.target.value)}
                      />
                    </div>
                  </div>
                  <p className="hint">
                    {c.kind === 'news'
                      ? 'The subject keeps search and tags tidy. News items never show a read count, and the address carries no date.'
                      : 'Opinion, Featured by the Desk, Editorial, Guest Contribution or Opinion: subject. A paid piece is marked Sponsored and never filed as Editorial or Commentary.'}
                  </p>
                </div>

                {c.kind === 'article' && (
                <div className="field">
                  <span className="label">Opinion sub-section (optional)</span>
                  <p className="hint">
                    The five standing Opinion labels (politics, economics, international relations, society, Sports) already filter Opinions.
                    Open extra sub-sections here at the Opinion Editor&apos;s discretion; they join the sub-label row on the Opinions page.
                  </p>
                  {osubs.length > 0 && (
                    <div className="desk-subs" id="oSubChips">
                      {osubs.map((s) => (
                        <button
                          type="button"
                          className={`desk-sub${c.sub === s ? ' is-on' : ''}`}
                          key={s}
                          aria-pressed={c.sub === s}
                          title={`Files this article inside Opinions under ${s}. Click to untick.`}
                          onClick={() => up('sub', c.sub === s ? '' : s)}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="grid-2" style={{ marginTop: 10 }}>
                    <div className="field">
                      <label className="label" htmlFor="cOSub">
                        File this article under an extra sub-section
                      </label>
                      <select className="select" id="cOSub" value={c.sub} onChange={(e) => up('sub', e.target.value)}>
                        <option value="">Subject label only (no extra sub-section)</option>
                        {c.sub && osubs.indexOf(c.sub) === -1 && <option value={c.sub}>{c.sub}</option>}
                        {osubs.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="newOSub">
                        Open a new Opinion sub-section
                      </label>
                      <input
                        className="input"
                        id="newOSub"
                        maxLength={40}
                        value={c.newSub}
                        onChange={(e) => up('newSub', e.target.value)}
                        placeholder="For example Media or Climate"
                      />
                    </div>
                  </div>
                  <div className="actions" style={{ marginTop: 2 }}>
                    <ConfirmButton
                      className="btn btn--ghost btn--sm"
                      id="addOSubBtn"
                      title="Opens the Opinion sub-section on the server so it appears on the Opinions page."
                      question="Open this sub-section under Opinions?"
                      detail={`${c.newSub.trim() || 'This name'} will appear among the Opinion sub-labels and this article will be filed in it.`}
                      onConfirm={addOSub}
                    >
                      Open the Opinion sub-section
                    </ConfirmButton>
                  </div>
                </div>
                )}

                {c.kind === 'news' && (
                <div className="field">
                  <span className="label">Sub-section inside News</span>
                  <p className="hint">
                    News is one door for the reader, with Sports and your own sub-sections sitting inside it. A
                    sub-section you open here is saved on the server and shows inside News for every reader and editor.
                  </p>
                  <div className="desk-subs" id="subChips">
                    {subs.map((s) => (
                      <button
                        type="button"
                        className={`desk-sub${c.sub === s ? ' is-on' : ''}`}
                        key={s}
                        aria-pressed={c.sub === s}
                        title={`Files this news item inside News under ${s}.`}
                        onClick={() => up('sub', s)}
                      >
                        {s}
                        {BASE_SUBS.indexOf(s) === -1 && <i>desk sub-section</i>}
                      </button>
                    ))}
                  </div>
                  <div className="grid-2" style={{ marginTop: 10 }}>
                    <div className="field">
                      <label className="label" htmlFor="cSub">
                        File this news item under
                      </label>
                      <select className="select" id="cSub" value={c.sub} onChange={(e) => up('sub', e.target.value)}>
                        <option value="">News front page (no sub-section)</option>
                        {c.sub && subs.indexOf(c.sub) === -1 && <option value={c.sub}>{c.sub}</option>}
                        {subs.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="newSub">
                        Open a new sub-section
                      </label>
                      <input
                        className="input"
                        id="newSub"
                        maxLength={40}
                        value={c.newSub}
                        onChange={(e) => up('newSub', e.target.value)}
                        placeholder="One or two words, as printed on the rail"
                      />
                    </div>
                  </div>
                  <div className="actions" style={{ marginTop: 2 }}>
                    <ConfirmButton
                      className="btn btn--ghost btn--sm"
                      id="addSubBtn"
                      title="Opens the sub-section on the server so readers and every editor see it inside News."
                      question="Open this sub-section inside News?"
                      detail={`${c.newSub.trim() || 'This name'} will appear in the sub-section row when a reader opens News.`}
                      onConfirm={addSub}
                    >
                      Open the sub-section
                    </ConfirmButton>
                  </div>
                </div>
                )}

                <div className="field">
                  <label className="label" htmlFor="cTags">
                    Custom tags
                  </label>
                  <input className="input" id="cTags" value={c.tags} onChange={(e) => up('tags', e.target.value)} />
                  <p className="hint">
                    Breaking is spent on a piece the desk would ring an alert for, and a news editor&apos;s own tags
                    stay on news. The Opinion page is arranged by the opinion editor.
                  </p>
                </div>

                <div className="field">
                  <span className="label">Picture (optional)</span>
                  <div className="cover-prev">
                    {imgSrc(c.img) && imgOk ? (
                      <img src={imgSrc(c.img) || ''} alt={c.alt} onError={() => setImgOk(false)} />
                    ) : (
                      <span>No cover chosen.</span>
                    )}
                  </div>
                  <input
                    className="input"
                    id="cImg"
                    placeholder="Filled in by the upload, or a picture name from the site's image folder"
                    value={c.img}
                    onChange={(e) => up('img', e.target.value)}
                  />
                  <input
                    className="input"
                    id="cPhoto"
                    type="file"
                    accept="image/*"
                    style={{ marginTop: 8 }}
                    disabled={uploading}
                    onChange={async (e) => {
                      const f = e.target.files && e.target.files[0];
                      if (!f) {
                        setPhotoName('No picture chosen.');
                        return;
                      }
                      setUploading(true);
                      setPhotoName(`Filing ${f.name}...`);
                      try {
                        const filed = await deskUpload(f);
                        up('img', filed.url);
                        setImgOk(true);
                        setPhotoName(`${f.name} filed and attached.`);
                      } catch (err) {
                        setPhotoName(err instanceof Error ? err.message : 'The picture could not be filed.');
                      } finally {
                        setUploading(false);
                        e.target.value = '';
                      }
                    }}
                  />
                  <p className="hint" id="photoName">
                    {uploading ? 'Filing the picture...' : photoName} The file goes up to the desk and is
                    attached to this piece, so the preview above and the page a reader opens both show it.
                  </p>
                  <input
                    className="input"
                    placeholder="Alt text, for a reader who cannot see the picture"
                    style={{ marginTop: 8 }}
                    value={c.alt}
                    onChange={(e) => up('alt', e.target.value)}
                  />
                  <input
                    className="input"
                    placeholder="Image copyright, as printed under the picture"
                    style={{ marginTop: 8 }}
                    value={c.credit}
                    onChange={(e) => up('credit', e.target.value)}
                  />
                </div>

                <div className="switch-row">
                  <input className="switch" type="checkbox" id="cPaid" checked={c.paid} onChange={(e) => up('paid', e.target.checked)} />
                  <div>
                    <strong>Paid placement</strong>
                    <br />
                    <span className="hint">Prints the Sponsored chip on the card, the article and in the letter.</span>
                  </div>
                </div>
                <div className="switch-row">
                  <input
                    className="switch"
                    type="checkbox"
                    id="cLetter"
                    checked={c.letter}
                    onChange={(e) => up('letter', e.target.checked)}
                  />
                  <div>
                    <strong>Include in the article letter</strong>
                    <br />
                    <span className="hint">When off, this piece stays out of every email send, even after publishing (6.5). Switching it off mid-send stops further letter emails for it.</span>
                  </div>
                </div>
                <div className="switch-row">
                  <input
                    className="switch"
                    type="checkbox"
                    id="cNoPush"
                    checked={c.noPush}
                    onChange={(e) => up('noPush', e.target.checked)}
                  />
                  <div>
                    <strong>No push alert for this piece</strong>
                    <br />
                    <span className="hint">Keeps this piece out of browser push alerts even when it carries the breaking tag (8.7).</span>
                  </div>
                </div>
                <div className="switch-row">
                  <input
                    className="switch"
                    type="checkbox"
                    id="cAutoTr"
                    checked={c.autoTranslate}
                    onChange={(e) => up('autoTranslate', e.target.checked)}
                  />
                  <div>
                    <strong>Auto-translate on publish</strong>
                    <br />
                    <span className="hint">Switches automatic translation on or off for this piece (8.7).</span>
                  </div>
                </div>
                <div className="switch-row">
                  <input
                    className="switch"
                    type="checkbox"
                    id="cFbOn"
                    checked={c.fbOn}
                    onChange={(e) => up('fbOn', e.target.checked)}
                  />
                  <div>
                    <strong>Post to the Facebook page on publish</strong>
                    <br />
                    <span className="hint">When this piece goes live, the desk page gets one post with the headline, a short description, the picture and the link. The site still publishes even if Facebook fails (18.3).</span>
                  </div>
                </div>
                {c.fbOn && (
                  <div className="switch-row" style={{ display: 'block' }}>
                    <label htmlFor="cFbCap"><strong>Facebook post text</strong></label>
                    <textarea
                      id="cFbCap"
                      className="input"
                      rows={3}
                      style={{ marginTop: 6, width: '100%', resize: 'vertical' }}
                      placeholder="Leave empty to use the headline, the description and the link."
                      value={c.fbCaption}
                      onChange={(e) => up('fbCaption', e.target.value)}
                    />
                    <span className="hint">Optional. Your own text replaces the default headline-plus-description line. One post goes out per piece; editing after a successful post does not send a second one.</span>
                  </div>
                )}
                {c.label === 'Guest contribution' && (
                  <div className="switch-row" title={canPublish ? undefined : 'Only a publishing editor switches writer sign-off.'}>
                    <input
                      className="switch"
                      type="checkbox"
                      id="cWriterSignoff"
                      disabled={!canPublish}
                      checked={c.writerSignoff}
                      onChange={(e) => up('writerSignoff', e.target.checked)}
                    />
                    <div>
                      <strong>Writer signed off the final text</strong>
                      <br />
                      <span className="hint">Required before a guest contribution can publish, be scheduled or be approved to go live (9.7).</span>
                    </div>
                  </div>
                )}

                {c.kind === 'news' && (
                  <div className="switch-row">
                    <input className="switch" type="checkbox" id="cClickable" checked={c.clickable} onChange={(e) => up('clickable', e.target.checked)} />
                    <div>
                      <strong>Clickable headline</strong>
                      <br />
                      <span className="hint">When off, readers see this news item in the list but cannot click its headline or picture to open it.</span>
                    </div>
                  </div>
                )}

                <div className="field">
                  <label className="label" htmlFor="cPin">
                    Place in the river
                  </label>
                  <select className="select" id="cPin" value={c.pin} onChange={(e) => up('pin', e.target.value)}>
                    {Object.keys(PIN_RANK).map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div className="desk-flags">
                  <label className="switch-row">
                    <input className="switch" type="checkbox" checked={c.noAds} onChange={(e) => up('noAds', e.target.checked)} />
                    <span>
                      <strong>No ads on this piece</strong>
                      <br />
                      <span className="hint">Every paid placement stays off its page, for an obituary, a correction, anything the desk would not sell beside.</span>
                    </span>
                  </label>
                </div>

                <div className="grid-2">
                  <div className="field">
                    <label className="label" htmlFor="cAdsEvery">
                      Ad break every N blocks
                    </label>
                    <input
                      className="input"
                      id="cAdsEvery"
                      type="number"
                      min={0}
                      max={20}
                      value={c.adsEvery}
                      onChange={(e) => up('adsEvery', e.target.value)}
                    />
                    <p className="hint">A block is a paragraph, a list or a quote. 0 leaves the text unbroken.</p>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="cExpires">
                      Takes itself down at (Nepal Time, NPT)
                    </label>
                    <input
                      className="input"
                      id="cExpires"
                      type="datetime-local"
                      value={c.expires}
                      onChange={(e) => up('expires', e.target.value)}
                    />
                    <p className="hint">Blank keeps it up. Meant for a notice that stops being true.</p>
                  </div>
                </div>

                <div className="field">
                  <label className="label" htmlFor="cCorrection">
                    Correction note (optional)
                  </label>
                  <textarea
                    className="textarea"
                    id="cCorrection"
                    rows={3}
                    placeholder="What changed, for example: Corrects the minister's name in the third paragraph."
                    value={c.correction}
                    onChange={(e) => up('correction', e.target.value)}
                  />
                  <p className="hint">Printed at the foot of the piece with the original publication date kept visible. Clear the box to remove the note.</p>
                </div>

                <div className="field">
                  <span className="label">Publication date &amp; time (Nepal Time, NPT)</span>
                  <div className="seg">
                    {(['draft', 'now', 'later'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={m !== 'draft' && (!canPublish || !(c.kind === 'article' ? okArticle : okNews))}
                        className={c.publish === m ? 'is-on' : undefined}
                        title={m !== 'draft' && (!canPublish || !(c.kind === 'article' ? okArticle : okNews))
                          ? 'Your seat files drafts only and cannot publish or schedule this line.'
                          : m === 'draft'
                            ? 'Draft. The piece is saved on the desk only and no reader sees it.'
                            : m === 'now'
                              ? 'Publish now. The piece goes live on its Opinion or News page the moment it saves.'
                              : 'Schedule. Holds the piece until the Nepal Time set below.'}
                        onClick={() => up('publish', m)}
                      >
                        {m === 'draft' ? 'Draft' : m === 'now' ? 'Publish now' : 'Schedule'}
                      </button>
                    ))}
                  </div>
                  {c.publish === 'later' && (
                    <div className="grid-2" style={{ marginTop: 8 }}>
                      <div className="field">
                        <label className="label" htmlFor="cWhen">
                          Date and time (Nepal Time, NPT)
                        </label>
                        <input className="input" id="cWhen" type="datetime-local" value={c.when} onChange={(e) => up('when', e.target.value)} />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="cZone">
                          Clock zone
                        </label>
                        <input className="input" id="cZone" value="Nepal Time (NPT, UTC+5:45)" readOnly />
                      </div>
                    </div>
                  )}
                  <p className="hint">
                    {c.publish === 'draft'
                      ? 'Visible on the desk only.'
                      : c.publish === 'now'
                        ? 'Live on its Opinion or News page as soon as it saves.'
                        : 'The desk clock is Nepal time and the stored moment is absolute, so a scheduled piece lands on the same second in Kathmandu and abroad.'}
                  </p>
                </div>
              </div>

              {/* right card: the text */}
              <div className="block desk-card desk-card--text">
                <div className="textbar">
                  <label className="label" htmlFor="cLang">
                    Written in
                  </label>
                  <select className="select" id="cLang" value={c.lang} onChange={(e) => up('lang', e.target.value)}>
                    <option value="en">English</option>
                    <option value="ne">Nepali</option>
                    <option value="hi">Hindi</option>
                    <option value="zh">Chinese</option>
                    <option value="es">Spanish</option>
                    <option value="ru">Russian</option>
                    <option value="fr">French</option>
                  </select>
                  <span className="hint">
                    {words} words · {c.minsOverride ? `${c.minsOverride} min read, held` : `about ${readMin} min read`}
                  </span>
                </div>
                <p className="hint">
                  Written in the original language. Use Translations below to generate the other six languages once and save
                  them, then review, edit, approve and publish each one. Readers only see a translation marked Published;
                  other languages show the original text until its translation is live.
                </p>

                <div className="field">
                  <span className="label">The other half of this piece</span>
                  {c.pair ? (
                    <div className="cat-row">
                      <button
                        type="button"
                        className="cat-chip is-on"
                        title="Click to tear the pair apart"
                        onClick={() => {
                          up('pair', null);
                          setPairHits([]);
                          setPairQ('');
                        }}
                      >
                        {c.pair.title} [{c.pair.lang}]
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        className="input"
                        placeholder="Search the library for the piece in the other language"
                        value={pairQ}
                        onChange={(e) => searchPair(e.target.value)}
                      />
                      <div className="cat-row" style={{ marginTop: 8 }}>
                        {pairHits.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            className="cat-chip"
                            title="Ties this piece to the one in the other language, so a reader's language picker opens the right words."
                            onClick={() => {
                              up('pair', h);
                              setPairHits([]);
                              setPairQ('');
                            }}
                          >
                            {h.title} [{h.lang}]
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <p className="hint">
                    Tie the two halves together and the reader&apos;s language picker opens the other edition instead
                    of leaving them on words in the wrong tongue. Click the mark to tear the pair apart.
                  </p>
                </div>
                {/* keyed by the piece so switching drafts reseeds the field; typing never re-renders it */}
                <RichEditor key={`rt-${editing ?? 'new'}-${composerReset}`} html={c.body} onHtml={(v) => up('body', v)} />

                <div className="preview-exact" id="preview">
                  <p className="label">Live template preview (the exact public page, before publishing)</p>
                  <ReadPage piece={previewPiece} preview />
                </div>

                {composerNote && <p className="hint">{composerNote}</p>}

                <div className="field" style={{ marginTop: 16 }}>
                  <label className="label" htmlFor="cReviewTo">Review goes to</label>
                  <select className="input" id="cReviewTo" value={c.reviewTo} onChange={(e) => up('reviewTo', e.target.value)}>
                    <option value="line">{lineReviewLabel}</option>
                    {reviewers.map((r) => (
                      <option key={r.username} value={r.username}>{r.label}</option>
                    ))}
                    {c.reviewTo !== 'line' && !reviewers.some((r) => r.username === c.reviewTo) && (
                      <option value={c.reviewTo}>{c.reviewTo}</option>
                    )}
                  </select>
                  <p className="hint">Super admin, Opinion editor, News editor and Reporter seats can send for review on their line. Pick the group or one named editor. A named choice rings their bell and opens this piece on click; Super admin also sees every filing for oversight.</p>
                </div>

                <div className="actions desk-actions">
                  <ConfirmButton
                    className="btn btn--ghost"
                    question="Save this piece as a draft?"
                    detail="It is written to the desk and stays open here with all its text and pictures. No reader sees it."
                    title="Save draft. Keeps the piece on the desk and keeps it open in this editor."
                    onConfirm={() => submitComposer('draft')}
                  >
                    Save draft
                  </ConfirmButton>
                  <button
                    className="btn btn--ghost"
                    type="button"
                    title="Scrolls to the preview rendered on the exact public article or news template. No save needed."
                    onClick={() => document.getElementById('preview')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    Preview
                  </button>
                  <ConfirmButton
                    className="btn btn--ghost"
                    question={`Send this piece for review to ${reviewTargetLabel}?`}
                    detail="Saves the latest text and photo first, then rings the bell of the chosen reviewer. It stays off the public site until a publishing editor approves it."
                    title={!c.title.trim()
                      ? 'Add a headline first so the reviewer has a title to open.'
                      : reviewing
                        ? `Already in review with ${reviewTargetLabel}.`
                        : `Submit for review to ${reviewTargetLabel}. Saves unsaved text first.`}
                    disabled={reviewing || !c.title.trim()}
                    onConfirm={submitForReview}
                  >
                    {reviewing ? 'In review' : 'Submit for review'}
                  </ConfirmButton>
                  {editing != null && reviewing && (
                    <>
                      <ConfirmButton
                        className="btn btn--ghost"
                        question="Approve this piece?"
                        detail="It is cleared for publishing, but it stays unpublished until someone presses publish."
                        title={!canPublish
                          ? 'Only a publishing editor can approve a review.'
                          : !canApproveThis
                            ? `This is a ${c.kind === 'news' ? 'News' : 'Opinion'} piece; your seat clears the other line. Send it to ${lineReviewLabel}.`
                            : 'Approve. Clears the piece for publishing without publishing it.'}
                        disabled={!canApproveThis}
                        onConfirm={() => approvePiece(false)}
                      >
                        Approve
                      </ConfirmButton>
                      <ConfirmButton
                        className="btn btn--ghost"
                        question="Approve and publish this piece?"
                        detail="It goes live on the site the moment the desk saves it."
                        title={!canPublish
                          ? 'Only a publishing editor can publish from review.'
                          : !canApproveThis
                            ? `This is a ${c.kind === 'news' ? 'News' : 'Opinion'} piece; your seat publishes the other line. Send it to ${lineReviewLabel}.`
                            : 'Approve & publish. Clears the piece and puts it live in one move.'}
                        disabled={!canApproveThis}
                        onConfirm={() => approvePiece(true)}
                      >
                        Approve & publish
                      </ConfirmButton>
                    </>
                  )}
                  {c.publish !== 'draft' && (
                    <ConfirmButton
                      className="btn btn--go"
                      disabled={goLive || !c.title.trim() || !(c.kind === 'article' ? okArticle : okNews)}
                      question={c.publish === 'later' ? 'Schedule this piece?' : 'Publish this piece now?'}
                      detail={c.publish === 'later'
                        ? 'It waits on the clock and lands on the site at the moment set above, Nepal time.'
                        : 'It goes live on the site the moment this saves.'}
                      title={!c.title.trim()
                        ? 'Add a headline before publishing or scheduling.'
                        : goLive
                          ? 'Reporters file for review; editors and Super admin publish.'
                          : c.publish === 'later'
                            ? 'Schedule it. Holds the piece until its moment on the clock.'
                            : 'Publish. Puts the piece live on the site.'}
                      onConfirm={() => submitComposer(c.publish)}
                    >
                      {c.publish === 'later' ? 'Schedule it' : 'Publish'}
                    </ConfirmButton>
                  )}
                </div>

                <TranslationsPanel pieceId={editing} sourceLang={c.lang} />

                <div className="desk-notes">
                  <h3>Editor notes</h3>
                  <p className="hint">The desk talking to itself. A reader never sees a word of this.</p>
                  {notes.length === 0 && <p className="hint">No notes on this piece yet.</p>}
                  {notes.map((n) => (
                    <div key={n.id} className="desk-note">
                      <div className="desk-note-top">
                        <strong>{n.actor}</strong>
                        <span className="hint">{(n.at || '').slice(0, 16).replace('T', ' ')}</span>
                        <ConfirmButton
                          className="btn btn--ghost btn--sm"
                          question="Tear up this note?"
                          detail="It is removed from the piece for every seat. There is no undo."
                          title="Tear up. Removes this note from the piece."
                          onConfirm={() => dropNote(n)}
                        >
                          Tear up
                        </ConfirmButton>
                      </div>
                      <p>{n.body}</p>
                    </div>
                  ))}
                  <div className="actions">
                    <input
                      className="input"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="A word for the next seat on this piece"
                    />
                    <ConfirmButton
                      className="btn btn--ghost btn--sm"
                      disabled={!noteDraft.trim() || editing == null}
                      question="Add this note to the piece?"
                      detail="Every seat that opens the piece sees it. A reader never does."
                      title={editing == null
                        ? 'Save the piece first; a note needs a piece.'
                        : 'Add note. Files the words above on this piece.'}
                      onConfirm={addNote}
                    >
                      Add note
                    </ConfirmButton>
                  </div>
                </div>
              </div>
            </div>
              </>
            )}
          </section>

          {/* library */}
          <section className="pane tabpane" id="pane-library" hidden={tab !== 'library'}>
            {visited.indexOf('library') !== -1 && (
              <>
            <LibraryPane
              seated={auth === 'in'}
              role={role}
              onEdit={editPiece}
              pool={mode}
              onPoolChange={(v) => setMode(v as 'all' | 'news' | 'article')}
              refreshKey={libTick}
              onHistory={(p) => {
                histRequested.current = true;
                void loadHistory(p.id, p.title, 1);
                goTab('history');
              }}
              openState={libOpenState?.state}
              openStateTick={libOpenState?.tick || 0}
            />
              </>
            )}
          </section>

          {/* schedule */}
          <section className="pane tabpane" id="pane-scheduled" hidden={tab !== 'scheduled'}>
            {visited.indexOf('scheduled') !== -1 && (
              <>
            <h2>Scheduled</h2>
            <div className="note">
              Everything waiting on the clock, newest first. Nothing here is live yet, and an editor who created a row
              can move it back to draft.
            </div>
            {queueSrc === 'mock' && <p className="hint">{DEMO_PANE_NOTE}</p>}
            <table className="table table--stack">
              <thead>
                <tr>
                  <th>Piece</th>
                  <th>Line</th>
                  <th>Publishes</th>
                  <th>Set by</th>
                  <th className="ta-r">Now</th>
                </tr>
              </thead>
              <tbody>
                {queueSrc === 'idle' && auth === 'in' && <SkeletonRows cols={5} rows={5} />}
                {(queueSrc !== 'idle' || auth !== 'in') && queueRows.map((row) => (
                  <tr key={row.id}>
                    <td data-label="Piece">
                      <button
                        className="li-btn lib-title"
                        type="button"
                        title="Opens this scheduled piece in the editor instead of a public page that is not live yet."
                        onClick={() => { if (row.id > 0) void openById(row.id); }}
                      >
                        {row.title}
                      </button>
                      {row.sponsored && <span className="chip chip--sponsored">Sponsored</span>}
                    </td>
                    <td data-label="Line">
                      {row.line1} <span className="dot">.</span> {row.line2}
                    </td>
                    <td data-label="Publishes">{row.when}</td>
                    <td data-label="Set by">{row.setBy}</td>
                    <td className="ta-r" data-label="Now">
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question="Move this piece back to draft?"
                        detail="It comes off the clock and stops being due to publish. The text is kept."
                        title="Move to draft. Takes the piece off the clock."
                        disabled={!canPublish}
                        onConfirm={() => unschedule(row)}
                      >
                        Move to draft
                      </ConfirmButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {queueSrc === 'api' && (
              <Pager
                page={queuePage}
                total={queueTotal}
                size={QUEUE_PAGE_SIZE}
                onPage={(p) => void loadQueue(false, p, draftPage)}
                unit="scheduled"
              />
            )}

            {draftRows.length > 0 && (
              <div className="block">
                <h3>Drafts on the desk</h3>
                <table className="table table--stack">
                  <thead>
                    <tr>
                      <th>Piece</th>
                      <th>Line</th>
                      <th>Set by</th>
                      <th className="ta-r">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draftRows.map((row) => (
                      <tr key={row.id}>
                        <td data-label="Piece">
                          <button
                            className="li-btn lib-title"
                            type="button"
                            title="Opens this draft in the editor with its saved text and picture."
                            onClick={() => { if (row.id > 0) void openById(row.id); }}
                          >
                            {row.title}
                          </button>
                          {row.sponsored && <span className="chip chip--sponsored">Sponsored</span>}
                        </td>
                        <td data-label="Line">
                          {row.line1} <span className="dot">.</span> {row.line2}
                        </td>
                        <td data-label="Set by">{row.setBy}</td>
                        <td className="ta-r" data-label="Action">
                          <button
                            className="btn btn--ghost btn--sm"
                            type="button"
                            style={{ marginRight: 8 }}
                            title="Opens this draft in the editor with all its saved words and pictures."
                            onClick={() => { if (row.id > 0) void openById(row.id); }}
                          >
                            Open in editor
                          </button>
                          <ConfirmButton
                            className="btn btn--ghost btn--sm"
                            question="Publish this piece now?"
                            detail="It goes live on the site the moment this saves, instead of waiting on its clock."
                            title="Publish now. Puts this scheduled piece live straight away."
                            disabled={!canPublish}
                            onConfirm={() => publishDraft(row)}
                          >
                            Publish now
                          </ConfirmButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pager
                  page={draftPage}
                  total={draftTotal}
                  size={QUEUE_PAGE_SIZE}
                  onPage={(p) => void loadQueue(false, queuePage, p)}
                  unit="drafts"
                />
              </div>
            )}
              </>
            )}
          </section>

          {/* history */}
          <section className="pane tabpane" id="pane-history" hidden={tab !== 'history'}>
            {visited.indexOf('history') !== -1 && (
              <>
            <h2>History and undo</h2>
            <div className="note">
              The published version stays addressable. Restoring an earlier version does not delete the newer one, and
              the reader sees a dated correction line rather than silence.
            </div>
            {history.src === 'mock' && <p className="hint">{DEMO_PANE_NOTE}</p>}

            <div className="block">
              <h3>{history.piece}</h3>
              <table className="table table--stack">
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>What changed</th>
                    <th>When</th>
                    <th>By</th>
                    <th className="ta-r">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {history.src === 'idle' && auth === 'in' && <SkeletonRows cols={5} rows={5} />}
                  {(history.src !== 'idle' || auth !== 'in') && history.rows.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Version">
                        {row.label} {row.live && <span className="chip chip--on">Live</span>}
                      </td>
                      <td data-label="Change">{row.change}</td>
                      <td data-label="When">{row.when}</td>
                      <td data-label="By">{row.by}</td>
                      <td className="ta-r" data-label="Action">
                        {row.live || restored.indexOf(row.id) !== -1 ? (
                          <span className="hint">{row.live ? 'Current text' : 'Restored'}</span>
                        ) : (
                          <ConfirmButton
                            className="btn btn--ghost btn--sm"
                            question={`Restore ${row.label}?`}
                            detail="The piece reads as this version again. The newer text is kept as its own version, not deleted."
                            title="Restore. Makes this version the text the reader sees."
                            onConfirm={() => revert(row)}
                          >
                            Restore
                          </ConfirmButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {history.src === 'api' && (
                <Pager
                  page={history.page}
                  total={history.total}
                  size={HISTORY_PAGE_SIZE}
                  onPage={(p) => {
                    if (history.id != null) void loadHistory(history.id, history.piece, p);
                  }}
                  unit="versions"
                />
              )}
            </div>

            <div className="block">
              <h3>Pulled from the river, not deleted</h3>
              <table className="table table--stack">
                <thead>
                  <tr>
                    <th>Piece</th>
                    <th>Address kept</th>
                    <th className="ta-r">Desk</th>
                  </tr>
                </thead>
                <tbody>
                  {pulledRows.map((p) => (
                    <tr key={p.id}>
                      <td data-label="Piece">{p.title}</td>
                      <td data-label="Address kept"><code>{p.slug}</code></td>
                      <td className="ta-r" data-label="Desk">
                        <button className="btn btn--ghost btn--sm" type="button" title="Opens this unpublished piece in the composer." onClick={() => void openById(p.id)}>
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                  {pulledRows.length === 0 && (
                    <tr>
                      <td colSpan={3}>
                        <p className="hint">No unpublished pieces in the latest fifty.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p className="hint">
                An unpublished piece leaves public feeds and the sitemap but keeps its address and full version history.
                Pieces are never hard-deleted; there is no purge button.
              </p>
            </div>
              </>
            )}
          </section>

          {/* sections */}
          <section className="pane tabpane" id="pane-sections" hidden={tab !== 'sections'}>
            {visited.indexOf('sections') !== -1 && (
              <>
            <SectionsPane seated={auth === 'in'} role={role} />
              </>
            )}
          </section>

          {/* front page */}
          <section className="pane tabpane" id="pane-homepage" hidden={tab !== 'homepage'}>
            {visited.indexOf('homepage') !== -1 && (
              <>
            <HomepagePane seated={auth === 'in'} />
              </>
            )}
          </section>

          {/* topics, bylines, menu */}
          <section className="pane tabpane" id="pane-taxonomy" hidden={tab !== 'taxonomy'}>
            {visited.indexOf('taxonomy') !== -1 && (
              <>
            <TaxonomyPane seated={auth === 'in'} owner={role === 'owner'} />
              </>
            )}
          </section>

          {/* seats */}
          <section className="pane tabpane" id="pane-editors" hidden={tab !== 'editors'}>
            {visited.indexOf('editors') !== -1 && (
              <>
            <h2>Seats</h2>
            <div className={`note${reqClass('editors')}`} data-requires="editors">
              A Super admin creates or removes any seat. An Administrator creates and manages Opinion editor,
              News editor and Reporter seats. Three to five news editors is the plan, so no single absence stops the news line.
            </div>
            {seatsSrc === 'mock' && <p className="hint">{DEMO_PANE_NOTE}</p>}

            {/* The roster is the ported access desk; the mock table below it stays
                for the offline showcase, where there is no roster to read. */}
            {auth === 'in' ? (
              <AccessPane seated />
            ) : (
            <div className={`block${reqClass('editors')}`} data-requires="editors">
              <table className="table table--stack" id="seatTable">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Seat</th>
                    <th>Status</th>
                    <th className="ta-r">Action</th>
                  </tr>
                </thead>
                <tbody id="seatBody">
                  {seats.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Name">{row.name}</td>
                      <td data-label="Seat">{row.seat}</td>
                      <td data-label="Status">
                        <span className={`chip${row.status === 'Active' ? ' chip--on' : ''}`}>{row.status}</span>
                      </td>
                      <td className="ta-r" data-label="Action">
                        {row.removable ? (
                          <ConfirmButton
                            className="btn btn--ghost btn--sm"
                            question={`Remove ${row.name} from the roster?`}
                            detail="The seat loses the desk. Their pieces stay in the library."
                            title="Remove. Takes this seat off the roster."
                            onConfirm={() => removeSeat(row)}
                          >
                            Remove
                          </ConfirmButton>
                        ) : (
                          <span className="hint">Cannot be removed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint" id="seatCount" style={{ marginTop: 6 }}>
                {seats.length} seats on this publication
              </p>

              <h3 style={{ marginTop: 22 }}>Add a seat</h3>
              <div className="grid-2">
                <div className="field">
                  <label className="label" htmlFor="seatName">
                    Name
                  </label>
                  <input
                    className="input"
                    id="seatName"
                    value={seatName}
                    onChange={(e) => setSeatName(e.target.value)}
                    placeholder="Name, then the address they sign in with"
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="seatRole">
                    Seat
                  </label>
                  <select className="select" id="seatRole" value={seatRole} onChange={(e) => setSeatRole(e.target.value)}>
                    {SEAT_ROLES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label className="label" htmlFor="seatEmail">
                    Email they sign in with
                  </label>
                  {/* The seats screen renders its own fields: a password input alive on
                      every screen is what makes the browser read the desk as a sign-in
                      form and offer to save words the seat never typed (2). */}
                  {tab === 'editors' && (
                    <input
                      className="input"
                      id="seatEmail"
                      type="email"
                      name="seatEmail"
                      autoComplete="off"
                      value={seatEmail}
                      onChange={(e) => setSeatEmail(e.target.value)}
                      placeholder="The address the invite goes to"
                    />
                  )}
                </div>
                <div className="field">
                  <label className="label" htmlFor="seatPass">
                    Initial password
                  </label>
                  {tab === 'editors' && (
                    <input
                      className="input"
                      id="seatPass"
                      type="password"
                      name="seatPass"
                      /* new-password, not off: the browser keeps its own saved words out of
                         this field and stops reading the page as a sign-in form (2). */
                      autoComplete="new-password"
                      value={seatPass}
                      onChange={(e) => setSeatPass(e.target.value)}
                      placeholder="Changed at the first sign-in"
                    />
                  )}
                </div>
              </div>
              <p className="hint">
                Staff sign in on the separate staff door with their authenticator, never as readers. Seats start at 3 to 5
                News Editors if you like, and a Super admin can create as many as needed (8.4).
              </p>
              <div className="actions">
                <ConfirmButton
                  className="btn"
                  id="addSeat"
                  question="Create this seat?"
                  detail="The seat is added to the roster and the desk offers its sign-in door."
                  title="Create the seat. Adds the name and seat above to the roster."
                  onConfirm={addSeat}
                >
                  Create the seat
                </ConfirmButton>
              </div>
            </div>
            )}

            <div className="block">
              <h3>What each seat may do</h3>
              <ul className="list">
                <li>
                  <span>Super admin</span>
                  <span>Both lines, every desk, seats, ad slots, alerts</span>
                </li>
                <li>
                  <span>Administrator</span>
                  <span>Dashboard, Opinion editor, News editor and Reporter seats, and Activity. Does not publish</span>
                </li>
                <li>
                  <span>Opinion editor</span>
                  <span>Articles, the label of a piece, what is featured on the Opinion page, alerts</span>
                </li>
                <li>
                  <span>News editor</span>
                  <span>News items, their tags, sub-sections and their schedule. Cannot publish an article</span>
                </li>
                <li>
                  <span>Reporter</span>
                  <span>Files drafts for review only. Cannot publish, feature or schedule</span>
                </li>
              </ul>
              <p className="hint" style={{ marginTop: 10 }}>
                Switch the preview at the top of this page to see the desks a news editor cannot open go grey.
              </p>
            </div>
              </>
            )}
          </section>

          {/* ads */}
          <section className="pane tabpane" id="pane-ads" hidden={tab !== 'ads'}>
            {visited.indexOf('ads') !== -1 && (
              <>
            <h2>Ad slots</h2>
            <div className="note">
              Three positions, and the third one is only used by pages that have a column. A slot that is closed simply
              disappears instead of leaving a grey box.
            </div>
            {adsSrc === 'mock' && <p className="hint">{DEMO_PANE_NOTE}</p>}

            {ads.map((slot) => (
              <div className="slot" key={slot.n}>
                <div className="slot-head">
                  <input
                    className="switch"
                    type="checkbox"
                    data-adswitch={slot.n}
                    checked={slot.live}
                    onChange={(e) => void switchSlot(slot.n, e.target.checked)}
                  />
                  <strong>
                    Slot {slot.n}. {slot.n === 1 ? 'Under the lead' : slot.n === 2 ? 'Inside the piece' : 'The side column'}
                  </strong>
                  <span className="hint">
                    {slot.n === 1
                      ? 'Home page band, above the story list'
                      : slot.n === 2
                        ? 'Inside article bodies, at most twice per article, never above the headline'
                        : 'The side column on every page. One side slot runs everywhere so no page passes three ads.'}
                  </span>
                </div>
                <div className="field">
                  <label className="label">Fill it with</label>
                  <select
                    className="select"
                    data-slot
                    style={{ maxWidth: 240 }}
                    value={slot.fill}
                    onChange={(e) => void fillSlot(slot.n, e.target.value as AdSlotState['fill'])}
                  >
                    <option value="banner">Our own banner</option>
                    <option value="adsense">AdSense code</option>
                    <option value="off">Closed on this section</option>
                  </select>
                  <p className="hint">The switch and this choice change immediately; picture, link and code go live with Save ad settings.</p>
                </div>
                {slot.fill === 'adsense' && (
                  <div className="field slot-adsense">
                    <label className="label">AdSense unit code</label>
                    <textarea
                      className="textarea"
                      placeholder="Paste the whole unit, script included"
                      value={slot.code}
                      onChange={(e) => setAds((rows) => rows.map((s) => (s.n === slot.n ? { ...s, code: e.target.value } : s)))}
                    />
                    <p className="hint">Works once your AdSense account is approved and the publisher ID belongs to this domain.</p>
                  </div>
                )}
                {slot.fill === 'banner' && (
                  <div className="field slot-banner">
                    <label className="label">Banner image</label>
                    {slot.img && (
                      <div style={{ marginBottom: 8 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imgSrc(slot.img) || slot.img} alt={slot.alt || ''} style={{ maxWidth: 320, maxHeight: 180, display: 'block', border: '1px solid var(--line)' }} />
                      </div>
                    )}
                    <input className="input" type="file" accept="image/*" onChange={(e) => void uploadBanner(slot.n, e.target.files?.[0])} />
                    <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                      <input
                        className="input"
                        placeholder="Alt text describing the picture"
                        value={slot.alt}
                        onChange={(e) => setAds((rows) => rows.map((s) => (s.n === slot.n ? { ...s, alt: e.target.value } : s)))}
                      />
                      <input
                        className="input"
                        placeholder="Click-through address, https://..."
                        value={slot.url}
                        onChange={(e) => setAds((rows) => rows.map((s) => (s.n === slot.n ? { ...s, url: e.target.value } : s)))}
                      />
                      <input
                        className="input"
                        placeholder="Advertiser or brand name (optional)"
                        value={slot.brand}
                        onChange={(e) => setAds((rows) => rows.map((s) => (s.n === slot.n ? { ...s, brand: e.target.value } : s)))}
                      />
                      <input
                        className="input"
                        placeholder="Short headline on the banner (optional)"
                        value={slot.head}
                        onChange={(e) => setAds((rows) => rows.map((s) => (s.n === slot.n ? { ...s, head: e.target.value } : s)))}
                      />
                      <input
                        className="input"
                        placeholder="Button label, e.g. Visit site (optional)"
                        value={slot.cta}
                        onChange={(e) => setAds((rows) => rows.map((s) => (s.n === slot.n ? { ...s, cta: e.target.value } : s)))}
                      />
                    </div>
                    <p className="hint">
                      An uploaded banner replaces the old picture on every page where this slot runs. A reader page shows at most three ads in total.
                    </p>
                  </div>
                )}
              </div>
            ))}

            <div className="block">
              <h3>Sponsorship of a piece</h3>
              <div className="switch-row">
                <input className="switch" type="checkbox" defaultChecked />
                <div>
                  <strong>Mark paid pieces in the letter too</strong>
                  <br />
                  <span className="hint">The Sponsored chip rides into the email, not only onto the page.</span>
                </div>
              </div>
              <div className="actions" style={{ marginTop: 14 }}>
                <ConfirmButton
                  className="btn"
                  id="saveAds"
                  question="Save these ad settings?"
                  detail="What each slot carries, on every page the slot sits, changes to what is set above."
                  title="Save ad settings. Writes what each ad slot carries across the site."
                  onConfirm={saveAds}
                >
                  Save ad settings
                </ConfirmButton>
              </div>
            </div>
              </>
            )}
          </section>

          {/* alerts */}
          <section className="pane tabpane" id="pane-alerts" hidden={tab !== 'alerts'}>
            {visited.indexOf('alerts') !== -1 && (
              <>
            <h2>Alerts</h2>
            <div className="desk-split">
              <div className="block">
                <div className="field">
                  <span className="label">Automatic alert mode (7.6)</span>
                  <label className="choice">
                    <input
                      type="radio"
                      name="pushwho"
                      value="breaking"
                      checked={pushWho === 'breaking'}
                      onChange={() => setPushWho('breaking')}
                    />
                    <span>
                      <strong>Breaking only</strong>
                      <br />
                      <span className="hint">Only pieces carrying the breaking tag ring browsers.</span>
                    </span>
                  </label>
                  <label className="choice">
                    <input
                      type="radio"
                      name="pushwho"
                      value="opinion"
                      checked={pushWho === 'opinion'}
                      onChange={() => setPushWho('opinion')}
                    />
                    <span>
                      <strong>Breaking and the day&apos;s lead opinion</strong>
                      <br />
                      <span className="hint">Breaking pieces plus the piece sitting in the Opinion lead slot.</span>
                    </span>
                  </label>
                  <div className="field" style={{ marginTop: 12 }}>
                    <label className="label" htmlFor="alertsMaxInput">Most push alerts a day (1 to 3)</label>
                    <input
                      className="input"
                      id="alertsMaxInput"
                      type="number"
                      min={1}
                      max={3}
                      style={{ maxWidth: 120 }}
                      value={alertsMax}
                      onChange={(e) => setAlertsMax(Math.max(1, Math.min(3, Number(e.target.value) || 1)))}
                    />
                    <p className="hint">Never above three in a Nepal Time day. The cap covers both automatic and manual alerts.</p>
                  </div>
                  <div className="actions">
                    <ConfirmButton
                      className="btn"
                      id="saveAlertMode"
                      question="Save these alert mode settings?"
                      detail="Automatic triggers and manual sends both follow this mode and daily cap."
                      title="Saves the breaking-only or breaking-plus-lead-opinion mode and the daily cap."
                      disabled={role !== 'owner' && role !== 'opinion'}
                      onConfirm={saveAlertSettings}
                    >
                      Save alert settings
                    </ConfirmButton>
                  </div>
                </div>

                <hr />

                <div className="field">
                  <span className="label">Manual alert</span>
                  <p className="hint">Only for breaking news or the day&apos;s lead opinion, linking straight to the piece (7.2).</p>
                  <div className="seg" style={{ marginTop: 8 }}>
                    <button type="button" className={manualKind === 'breaking' ? 'is-on' : undefined} onClick={() => setManualKind('breaking')}>
                      Breaking
                    </button>
                    <button
                      type="button"
                      className={manualKind === 'lead_opinion' ? 'is-on' : undefined}
                      disabled={pushWho === 'breaking'}
                      title={pushWho === 'breaking' ? 'Desk alerts are set to breaking only. Switch mode above first.' : 'Send as lead opinion.'}
                      onClick={() => setManualKind('lead_opinion')}
                    >
                      Lead opinion
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label className="label" htmlFor="pTitle">
                    Alert headline
                  </label>
                  <input className="input" id="pTitle" value={pushTitle} onChange={(e) => setPushTitle(e.target.value)} placeholder="Headline as it rings on a phone" />
                </div>
                <div className="field">
                  <label className="label" htmlFor="pBody">
                    One line (optional)
                  </label>
                  <input className="input" id="pBody" value={pushBody} onChange={(e) => setPushBody(e.target.value)} placeholder="A short line under the headline" />
                </div>
                <div className="field">
                  <label className="label" htmlFor="pLink">
                    Direct link to the piece
                  </label>
                  <input className="input" id="pLink" value={pushLink} onChange={(e) => setPushLink(e.target.value)} placeholder="/news/the-piece-address or https://www.news-24.today/..." />
                  <p className="hint">Must be an address on this site, never /admin or the home page.</p>
                </div>
                {alertsSrc === 'mock' && <p className="hint">{DEMO_PANE_NOTE}</p>}
                <div className="actions">
                  <ConfirmButton
                    className="btn btn--accent"
                    id="sendPush"
                    question="Send this alert now?"
                    detail="It goes straight to subscribed browsers and opens the piece address above, subject to the daily cap."
                    title="Sends this alert to subscribed browsers now without changing the saved alert mode."
                    disabled={role !== 'owner' && role !== 'opinion'}
                    onConfirm={queueAlert}
                  >
                    Send the alert
                  </ConfirmButton>
                </div>
              </div>

              <div>
                <AlertQueue seated={auth === 'in'} tick={alertTick} />
                <div className="block" style={{ marginTop: 18 }}>
                  <h3>Rules we keep</h3>
                  <p className="hint">
                    At most three alerts in a Nepal Time day, breaking or lead opinion only, each opening the piece directly.
                    Breaking is a tag that can sit on an article or a news item. Readers subscribe and unsubscribe in the browser;
                    an iPhone needs the Home Screen install and two iOS permission prompts.
                  </p>
                </div>
              </div>
            </div>

            <div className="block">
              <h3>How a published piece reaches a subscriber</h3>
              <ul className="list">
                <li>
                  <span className="lt">Publishing is the trigger</span>
                  <span>
                    The letter fires the moment a piece moves from not live to live: Publish, Approve and publish, or a
                    bulk publish. There is no second list an editor signs a piece on to.
                  </span>
                </li>
                <li>
                  <span className="lt">A scheduled piece fires at its Nepal Time</span>
                  <span>
                    The clock checks Nepal Time on reader requests and once a minute in open desk tabs. For exact-minute
                    firing even with zero traffic, ping /api/clock/ once a minute from an external scheduler (6.2, 9.1).
                  </span>
                </li>
                <li>
                  <span className="lt">Subject ticks match the piece subject</span>
                  <span>
                    A confirmed reader gets the piece only when a ticked subject matches the piece&apos;s own subject label
                    (for example Economics on an Opinion piece). Sub-sections organise the reading page.
                  </span>
                </li>
                <li>
                  <span className="lt">One-click confirmation, no account</span>
                  <span>
                    A new address ticks at least one subject and clicks a confirmation link once, with no password and no
                    account. Every letter carries a one-click unsubscribe link that changes nothing else.
                  </span>
                </li>
                <li>
                  <span className="lt">Once per piece, ever</span>
                  <span>
                    Each piece and address pair is recorded once on the server. Unpublishing and publishing again, editing,
                    or reverting to an earlier version never sends the same piece a second time to the same address.
                  </span>
                </li>
                <li>
                  <span className="lt">Switched off per piece</span>
                  <span>
                    Turn off &quot;Include in the article letter&quot; and the piece enters no letter, published now or
                    later, and switching it off mid-send stops remaining queued sends for that piece.
                  </span>
                </li>
                <li>
                  <span className="lt">What the letter carries</span>
                  <span>
                    Headline, summary line, subject label, photo, Nepal-time timestamp, a short preview link, and a Sponsored
                    mark when the piece is paid. Staff addresses never appear as reply-to.
                  </span>
                </li>
              </ul>
              <p className="hint" style={{ marginTop: 10 }}>
                Delivery runs on the server through Resend over HTTPS. On Render, set EMAIL_BACKEND to
                apps.common.email.EmailBackend with RESEND_API_KEY and a DEFAULT_FROM_EMAIL on a domain verified in Resend;
                with the default console backend, letters are written to the service log and no inbox receives them. Queued
                recipient rows are stored per piece so a restart resumes the unsent remainder without re-emailing anyone.
                The Readers desk lists the latest 10 sends with matched, sent and failed counts.
              </p>
            </div>
              </>
            )}
          </section>

          {/* readers */}
          <section className="pane tabpane" id="pane-readers" hidden={tab !== 'readers'}>
            {visited.indexOf('readers') !== -1 && (
              <>
            <ReadersPane seated={auth === 'in'} />
              </>
            )}
          </section>

          {/* inbox */}
          <section className="pane tabpane" id="pane-inbox" hidden={tab !== 'inbox'}>
            {visited.indexOf('inbox') !== -1 && (
              <>
            <InboxPane seated={auth === 'in'} />
              </>
            )}
          </section>

          {/* activity */}
          <section className="pane tabpane" id="pane-activity" hidden={tab !== 'activity'}>
            {visited.indexOf('activity') !== -1 && (
              <>
            <AuditPane seated={auth === 'in'} />
              </>
            )}
          </section>
          </>
        </main>
      </div>
    </div>
  );
}
