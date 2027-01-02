'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { deskApi, PairRow, PUBLISHING_ROLES } from '@/lib/config';
import { useEdition } from './Edition';
import { ConfirmButton, DeskSkeleton, SkeletonRows } from './desk-ask';
import { Pager } from './Pager';

/* Every pane the desk owns beyond the prototype's six. Each one reads and writes the
   Django API directly, so a control here is a control on the site: nothing is stored in
   the browser and nothing is a picture of a feature. */

export interface DeskPiece {
  id: number;
  kind: string;
  slug: string;
  title: string;
  dek?: string;
  label: string;
  subject: string;
  section: string;
  tags: string[];
  sponsored: boolean;
  author: string;
  author_photo?: string;
  review_to?: string;
  submitted_by?: string;
  views: number;
  img: string;
  alt?: string;
  credit?: string;
  clickable?: boolean;
  font_family?: string;
  font_size?: string;
  title_ne?: string;
  dek_ne?: string;
  title_card?: string;
  kicker?: string;
  place?: string;
  lang?: string;
  translation_of?: number | null;
  pair?: PairRow[];
  mins?: number;
  mins_locked?: boolean;
  ads_every?: number;
  no_ads?: boolean;
  correction?: string;
  expires_at?: string | null;
  featured?: boolean;
  trending?: boolean;
  archived?: boolean;
  deleted_at?: string | null;
  status?: string;
  submitted_at?: string | null;
  locked_by?: string;
  rank?: number;
  published: boolean;
  in_letter?: boolean;
  scheduled_at?: string;
  scheduled_input?: string;
  when?: string;
  body?: string;
  headline_size?: string;
  headline_weight?: string;
  body_size?: string;
  no_push?: boolean;
  translate_on_publish?: boolean;
  writer_signoff?: boolean;
  fb_on?: boolean;
  fb_caption?: string;
  fb?: { status: string; url: string; error: string } | null;
}

interface Door {
  id: number;
  key: string;
  label: string;
  label_ne: string;
  group: string;
  order: number;
  on: boolean;
  in_letter: boolean;
  ads_on?: boolean;
  alerts_on?: boolean;
  auto_translate?: boolean;
}

interface Act {
  id: number;
  actor: string;
  action: string;
  target: string;
  at: string;
}

interface Mail {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  handled: boolean;
  at: string;
  kind?: string;
  argument?: string;
  evidence?: string;
  bio?: string;
  original_signoff?: boolean;
  writer_final_signoff?: boolean;
}

interface Reader {
  id: number;
  email: string;
  subjects: string[];
  lang?: string;
  confirmed: boolean;
  at: string;
}

/* ------------------------------------------------------------------ plumbing */

async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await deskApi(path);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function send(path: string, method: string, body?: unknown): Promise<boolean> {
  try {
    const res = await deskApi(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return res.ok;
  } catch {
    return false;
  }
}

export function Offline() {
  return (
    <div className="note" role="status">
      The desk API is unreachable, so this desk has no rows to show. Every control here writes to the site, so none of
      them are demonstrated with sample data.
    </div>
  );
}

function when(iso: string): string {
  if (!iso) return 'Not set';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kathmandu',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${pick('day')} ${pick('month')} ${pick('year')}, ${pick('hour')}:${pick('minute')} NPT`;
}

/* ------------------------------------------------------------------ today */

export function TodayPane({
  seated,
  onOpen,
  onEdit,
  tick = 0,
}: {
  seated: boolean;
  onOpen: (tab: string) => void;
  onEdit: (p: DeskPiece) => void;
  tick?: number;
}) {
  const { toast } = useEdition();
  const [lib, setLib] = useState<{ counts: Record<string, number>; items: DeskPiece[] } | null>(null);
  const [readers, setReaders] = useState<{ total: number; confirmed: number } | null>(null);
  const [inbox, setInbox] = useState<{ open: number } | null>(null);
  const [log, setLog] = useState<Act[]>([]);

  useEffect(() => {
    if (!seated) return;
    let alive = true;
    (async () => {
      const [l, r, m, a] = await Promise.all([
        get<{ counts: Record<string, number>; items: DeskPiece[] }>('/api/desk/library/?state=all&sort=fresh'),
        get<{ total: number; confirmed: number }>('/api/desk/readers/'),
        get<{ open: number }>('/api/desk/inbox/'),
        get<{ items: Act[] }>('/api/desk/activity/?page=1&size=6'),
      ]);
      if (!alive) return;
      setLib(l);
      setReaders(r);
      setInbox(m);
      setLog(a?.items || []);
    })();
    return () => {
      alive = false;
    };
  }, [seated, tick]);

  if (!seated) return <Offline />;

  if (!lib) {
    return (
      <>
        <h2>Where the site stands</h2>
        <DeskSkeleton stats={6} rows={6} label="Loading the desk summary" />
      </>
    );
  }

  /* The list rows carry no text, so opening one asks the desk for the whole piece. */
  const open = async (p: DeskPiece) => {
    const full = await get<DeskPiece>(`/api/desk/pieces/${p.id}/`);
    if (full) onEdit(full);
    else toast('The desk API would not hand that piece over.');
  };

  const counts = lib?.counts || {};
  const tiles: [string, number, string, string][] = [
    ['Live in the river', counts.live || 0, 'library', 'Opens the library so you can look through every piece on the river.'],
    ['Drafts', counts.draft || 0, 'scheduled', 'Opens the drafts list so you can look through what is not live yet.'],
    ['On the clock', counts.scheduled || 0, 'scheduled', 'Opens the scheduled list so you can see what fires and when.'],
    ['Breaking now', counts.breaking || 0, 'alerts', 'Opens the alerts pane so you can see what is breaking now.'],
    ['Letter readers', readers?.total || 0, 'readers', 'Opens the readers list so you can see who takes the letter.'],
    ['Mail waiting', inbox?.open || 0, 'inbox', 'Opens the inbox so you can read the letters waiting on the desk.'],
  ];

  return (
    <>
      <h2>Where the site stands</h2>
      <div className="desk-stats">
        {tiles.map(([label, n, go, note]) => (
          <button className="stat" key={label} type="button" title={note} onClick={() => onOpen(go)}>
            <b>{n.toLocaleString()}</b>
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="desk-split">
        <div className="block">
          <h3>Last touched</h3>
          <ul className="list">
            {(lib?.items || []).slice(0, 6).map((p) => (
              <li key={p.id}>
                <button className="li-btn" type="button" title="Opens this piece in the editor so you can read it or change it." onClick={() => void open(p)}>
                  {p.title}
                </button>
                <span className="hint">
                  {p.published ? 'live' : p.scheduled_at ? 'scheduled' : 'draft'} · {p.kind === 'news' ? 'News' : 'Opinion'}
                </span>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button className="btn btn--ghost btn--sm" type="button" title="Opens the library so you can look through every piece the desk has filed." onClick={() => onOpen('library')}>
              Open the library
            </button>
            <button className="btn" type="button" title="Opens the blank form so you can file a new piece." onClick={() => onOpen('new')}>
              File a piece
            </button>
          </div>
        </div>

        <div className="block">
          <h3>Fresh off the desk</h3>
          {log.length === 0 ? (
            <p className="hint">Nothing has been logged yet.</p>
          ) : (
            <ul className="list">
              {log.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <span>
                    {r.action.replace(/_/g, ' ')}: {r.target}
                  </span>
                  <span className="hint">
                    {r.actor} · {when(r.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="actions">
            <button className="btn btn--ghost btn--sm" type="button" title="Opens the activity log so you can read everything the desk has done." onClick={() => onOpen('activity')}>
              Read the whole log
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ library */

const STATES: [string, string][] = [
  ['all', 'Everything'],
  ['live', 'Live'],
  ['draft', 'Drafts'],
  ['scheduled', 'Scheduled'],
  ['pending', 'In review'],
  ['archived', 'Archived'],
  ['featured', 'Featured'],
  ['breaking', 'Breaking'],
  ['archive', 'Archive shelf'],
  ['sponsored', 'Paid'],
  ['trash', 'Trash'],
];

const SORTS: [string, string][] = [
  ['new', 'Newest published'],
  ['fresh', 'Last edited'],
  ['views', 'Most read'],
  ['rank', 'Place in the river'],
  ['title', 'Headline A–Z'],
];

/* The strip: All clears the clock, Day holds one date, Week the seven days ending on
   the anchor, Month and Year their whole calendar. The desk reads the piece's own
   clock, so a scheduled piece answers to the day it fires. */
type Span = 'all' | 'day' | 'week' | 'month' | 'year';

function spanRange(span: Span, anchor: Date): { from: string; to: string } | null {
  if (span === 'all') return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (span === 'day') return { from: iso(anchor), to: iso(anchor) };
  if (span === 'week') {
    const end = new Date(anchor);
    const start = new Date(anchor);
    start.setDate(start.getDate() - 6);
    return { from: iso(start), to: iso(end) };
  }
  if (span === 'month') {
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    return { from: iso(first), to: iso(last) };
  }
  return { from: `${anchor.getFullYear()}-01-01`, to: `${anchor.getFullYear()}-12-31` };
}

const SPANS: [Span, string][] = [['all', 'All'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']];

export function LibraryPane({
  seated,
  role,
  onEdit,
  pool,
  onPoolChange,
  refreshKey = 0,
  onHistory,
  openState,
  openStateTick = 0,
}: {
  seated: boolean;
  role: string;
  onEdit: (p: DeskPiece) => void;
  pool: string;
  onPoolChange: (v: string) => void;
  refreshKey?: number;
  onHistory?: (p: DeskPiece) => void;
  openState?: string;
  openStateTick?: number;
}) {
  const { toast } = useEdition();
  const [state, setState] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!openState) return;
    setState(openState);
    setPage(1);
  }, [openState, openStateTick]);
  const [sort, setSort] = useState('new');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: DeskPiece[]; counts: Record<string, number>; total: number; hasMore: boolean } | null>(null);
  const [span, setSpan] = useState<Span>('all');
  const [anchor, setAnchor] = useState(() => new Date());
  /* Rows picked for one hand across many; a bulk write bumps the tick and the list
     asks again. */
  const [picked, setPicked] = useState<number[]>([]);
  const [tick, setTick] = useState(0);

  const range = spanRange(span, anchor);

  /* Typing in the search box does not fire a request per keystroke. */
  useEffect(() => {
    const t = setTimeout(() => {
      setQ((prev) => (prev === qInput.trim() ? prev : qInput.trim()));
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [qInput]);

  useEffect(() => {
    if (!seated) return;
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams({
      state,
      sort,
      pool,
      q,
      page: String(page),
    });
    if (range) {
      params.set('from', range.from);
      params.set('to', range.to);
    }
    get<{ items: DeskPiece[]; counts: Record<string, number>; total: number; hasMore: boolean }>(
      `/api/desk/library/?${params.toString()}`
    ).then((d) => {
      if (!alive) return;
      setData(d);
      setLoading(false);
      if (d && page > 1 && d.items.length === 0 && (d.total || 0) > 0) setPage(1);
    });
    return () => {
      alive = false;
    };
  }, [seated, state, sort, pool, q, page, span, anchor, tick, refreshKey]);

  if (!seated) return <Offline />;

  const open = async (p: DeskPiece) => {
    const full = await get<DeskPiece>(`/api/desk/pieces/${p.id}/`);
    if (!full) {
      toast('The desk API would not hand that piece over.');
      return;
    }
    onEdit(full);
  };

  const flip = async (p: DeskPiece) => {
    const ok = await send(`/api/desk/pieces/${p.id}/publish/`, 'POST', {
      action: p.published ? 'unpublish' : 'publish',
    });
    toast(ok ? (p.published ? 'Pulled back. The river no longer carries it.' : 'Published. It is on the river now.') : 'The desk API refused that.');
    if (ok) setData((d) => (d ? { ...d, items: d.items.map((r) => (r.id === p.id ? { ...r, published: !p.published } : r)) } : d));
  };

  const ring = async (p: DeskPiece) => {
    const marks = p.tags || [];
    const next = marks.indexOf('breaking') === -1 ? marks.concat('breaking') : marks.filter((t) => t !== 'breaking');
    const ok = await send(`/api/desk/pieces/${p.id}/`, 'PATCH', { tags: next });
    toast(ok ? (next.length > marks.length ? 'Rung as breaking. It leads the river and the wire.' : 'The breaking mark is off it.') : 'The desk API refused that.');
    if (ok) setData((d) => (d ? { ...d, items: d.items.map((r) => (r.id === p.id ? { ...r, tags: next } : r)) } : d));
  };

  const feature = async (p: DeskPiece) => {
    const ok = await send(`/api/desk/pieces/${p.id}/`, 'PATCH', { featured: !p.featured });
    toast(
      ok
        ? p.featured
          ? 'Taken off the top. The list keeps its own order.'
          : 'Featured. It leads its list until the desk says otherwise.'
        : 'The desk API refused that.'
    );
    if (ok)
      setData((d) =>
        d ? { ...d, items: d.items.map((r) => (r.id === p.id ? { ...r, featured: !p.featured } : r)) } : d
      );
  };

  const drop = async (p: DeskPiece) => {
    const ok = await send(`/api/desk/pieces/${p.id}/`, 'DELETE');
    toast(ok ? 'Pulled from public lists. It keeps its address and its full history.' : 'Only an owner may pull a piece off the floor.');
    if (ok) setTick((t) => t + 1);
  };

  const restore = async (p: DeskPiece) => {
    const ok = await send(`/api/desk/pieces/${p.id}/restore/`, 'POST');
    toast(ok ? 'Back on the desk, unpublished exactly as it went in.' : 'The desk API refused that.');
    if (ok) setTick((t) => t + 1);
  };

  const togglePick = (id: number) =>
    setPicked((list) => (list.indexOf(id) === -1 ? list.concat(id) : list.filter((x) => x !== id)));

  const bulk = async (action: string) => {
    const ok = await send('/api/desk/pieces/bulk/', 'POST', { action, ids: picked });
    toast(ok ? `${picked.length} pieces handled.` : 'The desk API refused that batch.');
    if (ok) {
      setPicked([]);
      setTick((t) => t + 1);
    }
  };

  const rows = data?.items || [];
  const standing = (p: DeskPiece) => p.status || (p.published ? 'published' : p.scheduled_at ? 'scheduled' : 'draft');
  /* The standing calls, publish and feature, are an editor's (5). */
  const canFeature = PUBLISHING_ROLES.indexOf(role) !== -1;
  const canTouchRow = (p: DeskPiece) =>
    canFeature && (role === 'owner' || role === 'editor' || (role === 'opinion' && p.kind === 'article') || (role === 'news' && p.kind === 'news'));

  return (
    <>
      <h2>The library</h2>
      <p className="sub">Every piece the desk has filed, live or not. Opening one writes over it rather than beside it.</p>

      <div className="lib-strip">
        <span className="strip-when">
          {anchor.toLocaleString('en-GB', { month: 'long' })} {anchor.getFullYear()}
          {range && <em> {range.from} → {range.to}</em>}
        </span>
        <button type="button" className="strip-arrow" aria-label="Earlier month" title="Moves the date strip back a month so you can pick a day from it."
          onClick={() => setAnchor((d) => new Date(d.getFullYear(), d.getMonth() - 1, Math.min(d.getDate(), 28)))}
        >
          ‹
        </button>
        <div className="strip-days">
          {Array.from({ length: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate() }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" title="Shows the pieces from this day alone."
              className={span !== 'all' && span !== 'year' && anchor.getDate() === n ? 'is-on' : undefined}
              onClick={() => {
                setAnchor((d) => new Date(d.getFullYear(), d.getMonth(), n));
                setSpan('day');
                setPage(1);
              }}
            >
              {n}
            </button>
          ))}
        </div>
        <button type="button" className="strip-arrow" aria-label="Later month" title="Moves the date strip forward a month so you can pick a day from it."
          onClick={() => setAnchor((d) => new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), 28)))}
        >
          ›
        </button>
        <div className="strip-spans">
          {SPANS.map(([k, label]) => (
            <button key={k} type="button" title="Shows the pieces from this span of the calendar."
              className={span === k ? 'is-on' : undefined}
              onClick={() => {
                setSpan(k);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="lib-bar">
        <div className="lib-chips">
          {STATES.map(([k, label]) => (
            <button key={k} type="button" title="Shows the pieces in this standing and hides the rest."
              className={`tag${state === k ? ' is-on' : ''}`}
              onClick={() => {
                setState(k);
                setPage(1);
              }}
            >
              {label}
              {data && <em>{data.counts?.[k] ?? 0}</em>}
            </button>
          ))}
        </div>
        <div className="lib-tools">
          <input
            className="input"
            placeholder="Headline, dek, author or address"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />
          <select
            className="select"
            value={pool}
            onChange={(e) => {
              onPoolChange(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">Both lines</option>
            <option value="article">Opinion</option>
            <option value="news">News</option>
          </select>
          <select
            className="select"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            {SORTS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {picked.length > 0 && (
        <div className="lib-bar">
          <span className="hint">{picked.length} picked</span>
          <div className="lib-tools">
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Publish every picked piece?"
              detail="They go on the reader site straight away."
              title="Publishes every picked piece to the reader site straight away."
              disabled={!canFeature}
              onConfirm={() => bulk('publish')}
            >
              Publish
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Pull every picked piece back off the river?"
              detail="They stay filed but stop being live."
              title="Pulls every picked piece back off the river so none of them stay live."
              disabled={!canFeature}
              onConfirm={() => bulk('unpublish')}
            >
              Pull
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Feature every picked piece?"
              detail="Each one sits above the others on its list until switched off."
              title="Features every picked piece so each one leads its list."
              disabled={!canFeature}
              onConfirm={() => bulk('feature')}
            >
              Feature
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Take the featured mark off every picked piece?"
              detail="They go back to the list's own order."
              title="Takes the featured mark off every picked piece."
              disabled={!canFeature}
              onConfirm={() => bulk('unfeature')}
            >
              Unfeature
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Move every picked piece to the archive shelf?"
              title="Moves every picked piece onto the archive shelf."
              disabled={!canFeature}
              onConfirm={() => bulk('archive')}
            >
              Archive
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question={state === 'trash' ? 'Bring every picked piece back from the trash?' : 'Move every picked piece to the trash?'}
              detail={state === 'trash' ? 'They return to the desk unpublished.' : 'They leave public lists and keep their address and history.'}
              title={state === 'trash' ? 'Brings every picked piece back from the trash, unpublished. Only an owner may do this.' : 'Soft-pulls every picked piece. Only an owner may do this.'}
              disabled={role !== 'owner'}
              onConfirm={() => bulk(state === 'trash' ? 'restore' : 'trash')}
            >
              {state === 'trash' ? 'Restore' : 'Trash'}
            </ConfirmButton>
            <button className="btn btn--ghost btn--sm" type="button" title="Clears the picked rows so nothing is selected." onClick={() => setPicked([])}>
              Clear
            </button>
          </div>
        </div>
      )}

      <table className="table">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                aria-label="Pick every row on this page"
                checked={rows.length > 0 && picked.length === rows.length}
                onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.id) : [])}
              />
            </th>
            <th>Piece</th>
            <th>Line</th>
            <th>Beat</th>
            <th>Reads</th>
            <th>Standing</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {loading && <SkeletonRows cols={7} rows={7} />}
          {!loading && rows.map((p) => (
            <tr key={p.id}>
              <td>
                <input
                  type="checkbox"
                  aria-label={`Pick ${p.title}`}
                  checked={picked.indexOf(p.id) !== -1}
                  onChange={() => togglePick(p.id)}
                />
              </td>
              <td>
                <button className="li-btn lib-title" type="button" title="Opens this piece in the editor so you can read it or change it." onClick={() => void open(p)}>
                  {p.title}
                </button>
                <span className="hint">{p.slug}</span>
              </td>
              <td>{p.kind === 'news' ? 'News' : 'Opinion'}</td>
              <td>{p.section || p.subject}</td>
              <td>{(p.views || 0).toLocaleString()}</td>
              <td>
                <span className={`chip chip--${standing(p) === 'published' ? 'live' : standing(p) === 'scheduled' || standing(p) === 'pending' ? 'clock' : 'draft'}`}>
                  {standing(p) === 'published'
                    ? 'Live'
                    : standing(p) === 'scheduled'
                      ? `At ${when(p.scheduled_at || '')}`
                      : standing(p) === 'pending'
                        ? 'In review'
                        : standing(p) === 'archived'
                          ? 'Archived'
                          : standing(p) === 'trash'
                            ? 'In the trash'
                            : 'Draft'}
                </span>
                {p.featured && <span className="chip">Featured</span>}
                {p.trending && <span className="chip">Trending</span>}
                {(p.tags || []).indexOf('breaking') !== -1 && <span className="chip">Breaking</span>}
                {p.sponsored && <span className="chip">Paid</span>}
                {p.fb_on && <span className="chip" title={p.fb?.error || ''}>FB {p.fb?.status === 'sent' ? 'posted' : p.fb?.status === 'failed' ? 'failed' : p.fb?.status === 'queued' ? 'sending' : 'on'}</span>}
                {standing(p) === 'pending' && (
                  <span className="hint" style={{ display: 'block' }}>
                    To: {p.review_to && p.review_to !== 'line'
                      ? p.review_to
                      : p.kind === 'news' ? 'Super admin + News editors' : 'Super admin + Opinion editors'}
                    {p.submitted_by ? ` (filed by ${p.submitted_by})` : ''}
                  </span>
                )}
              </td>
              <td className="ta-r">
                <div className="lib-acts">
                  <button className="btn btn--ghost btn--sm" type="button" title="Opens the saved versions of this piece so you can restore an earlier one without losing newer versions." onClick={() => (onHistory ? onHistory(p) : void open(p))}>
                    History
                  </button>
                  {standing(p) === 'trash' ? (
                    <ConfirmButton
                      className="btn btn--ghost btn--sm"
                      question="Bring this piece back from the trash?"
                      detail="It returns to the desk unpublished, exactly as it went in."
                      title="Brings this piece back from the trash, unpublished. Only an owner may do this."
                      disabled={role !== 'owner'}
                      onConfirm={() => restore(p)}
                    >
                      Restore
                    </ConfirmButton>
                  ) : (
                    <>
                      <button className="btn btn--ghost btn--sm" type="button" title="Opens this piece in the editor so you can read it or change it." onClick={() => open(p)}>
                        Open
                      </button>
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question={(p.tags || []).indexOf('breaking') === -1 ? 'Mark this piece with the breaking tag?' : 'Take the breaking tag off this piece?'}
                        detail={(p.tags || []).indexOf('breaking') === -1 ? 'It can send a push alert if the alert desk allows it.' : 'It keeps its own place in the river.'}
                        title="Switches the breaking tag on or off for this piece."
                        disabled={!canTouchRow(p)}
                        onConfirm={() => ring(p)}
                      >
                        {(p.tags || []).indexOf('breaking') === -1 ? 'Tag breaking' : 'Untag breaking'}
                      </ConfirmButton>
                      <label
                        className="lib-switch"
                        title={canTouchRow(p) ? 'Keeps this piece above all others on Opinion and at the top of its own subject list until switched off.' : 'Your seat cannot feature this piece.'}
                      >
                        <input
                          type="checkbox"
                          className="switch"
                          checked={!!p.featured}
                          disabled={!canTouchRow(p)}
                          onChange={() => void feature(p)}
                        />
                        Feature at the top
                      </label>
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question={p.published ? 'Pull this piece back off the river?' : 'Publish this piece to the reader site?'}
                        detail={p.published ? 'It leaves public feeds but keeps its address and history.' : 'It goes on the river straight away.'}
                        title={p.published ? 'Soft-pulls this piece so it is no longer live.' : 'Publishes this piece to the reader site straight away.'}
                        disabled={!canTouchRow(p)}
                        onConfirm={() => flip(p)}
                      >
                        {p.published ? 'Pull' : 'Publish'}
                      </ConfirmButton>
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question="Move this piece to the trash?"
                        detail="It leaves public feeds and keeps its address and its history."
                        title="Soft-pulls this piece into the trash. Only an owner may do this."
                        disabled={role !== 'owner'}
                        onConfirm={() => drop(p)}
                      >
                        Trash
                      </ConfirmButton>
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {!loading && rows.length === 0 && (
            <tr>
              <td colSpan={7}>
                <p className="hint">Nothing on the floor matches that.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <Pager page={page} total={data?.total || 0} size={20} onPage={setPage} unit="pieces" />
    </>
  );
}

/* ------------------------------------------------------------------ sections */

export function SectionsPane({ seated, role = 'owner' }: { seated: boolean; role?: string }) {
  const { toast } = useEdition();
  const isSubGroup = (g: string) => g === 'sub' || g === 'osub';
  const roomName = (g: string) => (g === 'osub' ? 'Opinion' : 'News');
  const defaultGroup = role === 'owner' ? 'beat' : role === 'opinion' ? 'osub' : 'sub';
  const mayTend = (g: string) => {
    if (role === 'owner') return true;
    if (g === 'osub') return role === 'editor' || role === 'opinion';
    if (g === 'sub') return role === 'editor' || role === 'news';
    return false;
  };
  const [rows, setRows] = useState<Door[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState({ key: '', label: '', label_ne: '', group: defaultGroup });
  const isOwner = role === 'owner';
  const canSub = ['owner', 'editor', 'news', 'opinion'].indexOf(role) !== -1;
  const visible = rows;

  useEffect(() => {
    setDraft((d) => (role === 'owner' ? d : { ...d, group: role === 'opinion' ? 'osub' : 'sub' }));
  }, [role]);

  const load = async () => {
    const d = await get<{ sections: Door[] }>('/api/desk/sections/');
    if (d) setRows(d.sections);
    setLoaded(true);
  };

  useEffect(() => {
    if (seated) void load();
  }, [seated]);

  if (!seated) return <Offline />;

  const patch = async (row: Door, body: Record<string, unknown>) => {
    const prev = row as unknown as Record<string, unknown>;
    const revert: Record<string, unknown> = {};
    Object.keys(body).forEach((k) => {
      revert[k] = prev[k];
    });
    setRows((list) => list.map((r) => (r.id === row.id ? { ...r, ...body } : r)));
    try {
      const res = await deskApi(`/api/desk/sections/${row.id}/`, { method: 'PATCH', body: JSON.stringify(body) });
      if (!res.ok) {
        const d: { detail?: string } = await res.json().catch(() => ({}));
        setRows((list) => list.map((r) => (r.id === row.id ? { ...r, ...revert } : r)));
        toast(d.detail || 'The desk API refused that. The switch was put back.');
        return;
      }
      const updated = (await res.json()) as Partial<Door>;
      setRows((list) => list.map((r) => (r.id === row.id ? { ...r, ...updated } : r)));
    } catch {
      setRows((list) => list.map((r) => (r.id === row.id ? { ...r, ...revert } : r)));
      toast('The desk API could not be reached. The switch was put back.');
    }
  };

  const add = async () => {
    const sub = !isOwner || isSubGroup(draft.group);
    const targetGroup = sub ? (isOwner ? draft.group : defaultGroup) : draft.group;
    if (!draft.label.trim() || (!sub && !draft.key.trim())) {
      toast('A door needs a label and a key before it can open.');
      return;
    }
    const body = sub
      ? { label: draft.label.trim(), label_ne: draft.label_ne.trim(), group: targetGroup, in_letter: false }
      : draft;
    const ok = await send('/api/desk/sections/', 'POST', body);
    toast(ok ? `${draft.label.trim()} is open.` : 'That name is already on the index, or your role cannot open it.');
    if (ok) {
      setDraft({ key: '', label: '', label_ne: '', group: targetGroup });
      void load();
    }
  };

  const drop = async (row: Door) => {
    const ok = await send(`/api/desk/sections/${row.id}/`, 'DELETE');
    toast(ok ? `${row.label} is off the index.` : 'The desk API refused that.');
    if (ok) void load();
  };

  const subTarget = isSubGroup(draft.group) ? draft.group : defaultGroup;
  const subTargetRoom = roomName(subTarget);
  const subDetail = subTarget === 'sub'
    ? 'It appears under News once a published news piece carries it.'
    : 'It appears on the Opinions sub-section row straight away.';

  return (
    <>
      <h2>{isOwner ? 'The index' : defaultGroup === 'osub' ? 'Opinion sub-sections' : 'News sub-sections'}</h2>
      <p className="sub">
        {isOwner
          ? 'Beats and standing modes feed the river doors and the letter ticks. News sub-sections sit inside News (sub:Cricket) and Opinion sub-sections sit inside Opinions (osub:Energy). Letter ticks stay the subject beats.'
          : role === 'editor'
            ? 'Sub-sections inside News and Opinion sub-sections inside Opinions sit here. Switch one off to hide it on the reader site, or remove it from its list.'
            : defaultGroup === 'osub'
              ? 'Sub-sections inside Opinions sit here. Doors your seat cannot change are greyed out rather than hidden. Other doors appear on the index so you can see where yours sits.'
              : 'Create a sub-section by name here; it shows under News once a published news item uses it. Sports is always there. Doors your seat cannot change are greyed out rather than hidden.'}
      </p>

      <table className="table table--stack door-table">
        <thead>
          <tr>
            <th>Door</th>
            <th>Order</th>
            <th>Where it shows</th>
            <th>Section options</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {!loaded && <SkeletonRows cols={5} rows={7} />}
          {loaded && visible.map((r) => {
            const editable = mayTend(r.group);
            const room = roomName(r.group);
            const kindLabel = r.group === 'mode'
              ? 'Standing door'
              : r.group === 'beat'
                ? 'Beat'
                : r.group === 'sub'
                  ? 'News sub-section'
                  : r.group === 'osub'
                    ? 'Opinion sub-section'
                    : r.group;
            return (
              <tr key={r.id}>
                <td data-label="Door">
                  <div className="door-name">
                    <strong>{r.label}</strong>
                    <span className="door-meta">
                      <span>{r.label_ne || 'No Nepali label'}</span>
                      <code>{r.key}</code>
                      <span>{kindLabel}</span>
                    </span>
                  </div>
                </td>
                <td data-label="Order">
                  <input
                    className="input input--narrow"
                    type="number"
                    aria-label={`Order of ${r.label}`}
                    disabled={!editable}
                    value={r.order}
                    onChange={(e) => void patch(r, { order: Number(e.target.value) })}
                  />
                </td>
                <td data-label="Where it shows">
                  <div className="door-switches">
                    <label className="door-switch" title={editable ? `Switches ${r.label} on or off for readers.` : `Your seat cannot switch ${r.label} in or out of the river; only an owner or that line's editor can.`}>
                      <input
                        className="switch"
                        type="checkbox"
                        aria-label={`Show ${r.label} in the river`}
                        disabled={!editable}
                        checked={r.on}
                        onChange={(e) => void patch(r, { on: e.target.checked })}
                      />
                      <span>In the river</span>
                    </label>
                    <label className="door-switch" title={isSubGroup(r.group) ? 'A sub-section sits inside its section page; letter ticks stay the subject beats.' : !isOwner ? 'Only the Super admin switches a beat in or out of the letter.' : 'Offer this beat in the letter.'}>
                      <input
                        className="switch"
                        type="checkbox"
                        aria-label={`Offer ${r.label} in the letter`}
                        disabled={!isOwner || isSubGroup(r.group)}
                        checked={r.in_letter && !isSubGroup(r.group)}
                        onChange={(e) => void patch(r, { in_letter: e.target.checked })}
                      />
                      <span>In the letter</span>
                    </label>
                  </div>
                </td>
                <td data-label="Section options">
                  <div className="door-switches">
                    <label className="door-switch" title={isOwner ? 'Allow ad slots on pieces in this section.' : 'Only the Super admin changes ad switches.'}>
                      <input type="checkbox" className="switch" aria-label={`Ads in ${r.label}`} disabled={!isOwner} checked={r.ads_on !== false} onChange={(e) => void patch(r, { ads_on: e.target.checked })} />
                      <span>Ads</span>
                    </label>
                    <label className="door-switch" title={editable ? 'Allow automatic push alerts for pieces in this section.' : `Your seat cannot change push alerts for ${r.label}.`}>
                      <input type="checkbox" className="switch" aria-label={`Push alerts for ${r.label}`} disabled={!editable} checked={r.alerts_on !== false} onChange={(e) => void patch(r, { alerts_on: e.target.checked })} />
                      <span>Push alerts</span>
                    </label>
                    <label className="door-switch" title={editable ? 'Translate pieces published in this section automatically.' : `Your seat cannot change auto-translate for ${r.label}.`}>
                      <input type="checkbox" className="switch" aria-label={`Auto-translate ${r.label}`} disabled={!editable} checked={r.auto_translate !== false} onChange={(e) => void patch(r, { auto_translate: e.target.checked })} />
                      <span>Auto-translate</span>
                    </label>
                  </div>
                </td>
                <td className="ta-r" data-label="Desk">
                  {r.group === 'mode' ? (
                    <span className="door-builtin" title="A standing door of the site. Switch it off above instead of deleting it.">Built in</span>
                  ) : (
                    <ConfirmButton
                      className="btn btn--ghost btn--sm"
                      question={isSubGroup(r.group) ? `Remove this sub-section from ${room}?` : 'Remove this door from the index?'}
                      detail={isSubGroup(r.group) ? `Pieces already filed under it stay published on the ${room} front page.` : 'The chips, the drawer and the letter stop offering it.'}
                      title={isSubGroup(r.group) ? `Removes this sub-section from inside ${room}.` : 'Removes this door from the index everywhere it appears.'}
                      disabled={!editable}
                      onConfirm={() => drop(r)}
                    >
                      Remove
                    </ConfirmButton>
                  )}
                </td>
              </tr>
            );
          })}
          {loaded && visible.length === 0 && (
            <tr>
              <td colSpan={5}>
                <p className="hint">No sub-sections are open yet in this list. Add one below.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {(isOwner || canSub) && (
        <div className="block">
          <h3>{!isOwner || isSubGroup(draft.group) ? `Open a sub-section inside ${roomName(subTarget)}` : 'Open a new door'}</h3>
          <div className="grid-2">
            <div className="field">
              <label className="label" htmlFor="dLabel">
                Label
              </label>
              <input className="input" id="dLabel" maxLength={40} value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
            </div>
            <div className="field">
              <label className="label" htmlFor="dNe">
                Nepali label
              </label>
              <input className="input" id="dNe" maxLength={40} value={draft.label_ne} onChange={(e) => setDraft({ ...draft, label_ne: e.target.value })} />
            </div>
            {isOwner && (
              <>
                <div className="field">
                  <label className="label" htmlFor="dKey">
                    Key
                  </label>
                  <input
                    className="input"
                    id="dKey"
                    placeholder={isSubGroup(draft.group) ? 'Filled from the label automatically' : 'cat:Technology'}
                    value={draft.key}
                    onChange={(e) => setDraft({ ...draft, key: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="dGroup">
                    Kind
                  </label>
                  <select className="select" id="dGroup" value={draft.group} onChange={(e) => setDraft({ ...draft, group: e.target.value })}>
                    <option value="mode">Desk mode</option>
                    <option value="beat">Beat</option>
                    <option value="sub">News sub-section</option>
                    <option value="osub">Opinion sub-section</option>
                  </select>
                </div>
              </>
            )}
          </div>
          <div className="actions">
            <ConfirmButton
              className="btn"
              question={!isOwner || isSubGroup(draft.group) ? `Open this sub-section inside ${subTargetRoom}?` : 'Add this door to the index?'}
              detail={!isOwner || isSubGroup(draft.group) ? subDetail : 'It appears in the doors and the letter.'}
              title={!isOwner || isSubGroup(draft.group) ? `Adds a sub-section inside ${subTargetRoom}.` : 'Adds a new door to the index from the label and key above.'}
              onConfirm={add}
            >
              {isOwner && !isSubGroup(draft.group) ? 'Add it to the index' : 'Open the sub-section'}
            </ConfirmButton>
          </div>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ readers */

type DeliveryRow = { id: number; title: string; subject: string; matched: number; sent: number; failed: number; at: string };
type HeldGroup = { deliveryId: number; title: string; lang: string; count: number };
type LogRow = { email: string; event: string; detail: string; at: string };
type ReadersData = {
  total: number; confirmed: number;
  bySubject: Record<string, number>;
  byLang?: Record<string, number>;
  held?: HeldGroup[];
  recent: Reader[];
  deliveries?: DeliveryRow[];
  log?: LogRow[];
};

const LANG_NAMES: Record<string, string> = {
  en: 'English', ne: 'Nepali', hi: 'Hindi', zh: 'Chinese', es: 'Spanish', fr: 'French', ru: 'Russian',
};

export function ReadersPane({ seated }: { seated: boolean }) {
  const { toast } = useEdition();
  const [data, setData] = useState<ReadersData | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!seated) return;
    let alive = true;
    get<ReadersData>(`/api/desk/readers/?page=${page}&size=20`).then((d) => {
      if (alive && d) setData(d);
    });
    return () => {
      alive = false;
    };
  }, [seated, page]);

  const reload = () => {
    get<ReadersData>(`/api/desk/readers/?page=${page}&size=20`).then((d) => {
      if (d) setData(d);
    });
  };

  if (!seated) return <Offline />;

  const drop = async (r: Reader) => {
    const ok = await send(`/api/desk/readers/${r.id}/`, 'DELETE');
    toast(ok ? `${r.email} is off the list.` : 'The desk API refused that.');
    if (ok) {
      setData((d) =>
        d
          ? {
              ...d,
              recent: d.recent.filter((x) => x.id !== r.id),
              total: Math.max(0, d.total - 1),
              confirmed: Math.max(0, d.confirmed - (r.confirmed ? 1 : 0)),
            }
          : d
      );
      if (page > 1 && data && data.recent.length <= 1) setPage(page - 1);
    }
  };

  const confirm = async (r: Reader) => {
    const ok = await send(`/api/desk/readers/${r.id}/`, 'PATCH', { confirmed: !r.confirmed });
    if (ok) setData((d) => (d ? { ...d, recent: d.recent.map((x) => (x.id === r.id ? { ...x, confirmed: !r.confirmed } : x)) } : d));
  };

  const marks = Object.entries(data?.bySubject || {}).sort((a, b) => b[1] - a[1]);
  const top = marks.length ? marks[0][1] : 1;
  const langs = Object.entries(data?.byLang || {}).sort((a, b) => b[1] - a[1]);
  const langTop = langs.length ? langs[0][1] : 1;

  const resolve = async (deliveryId: number, lang: string, action: 'send_original' | 'skip') => {
    const ok = await send('/api/desk/readers/held/', 'POST', { delivery_id: deliveryId, lang, action });
    toast(ok
      ? (action === 'skip' ? 'That group is skipped and will not get this letter.' : 'The English original is going out to that group.')
      : 'The desk API refused that. Super admin or editor seats only.');
    if (ok) reload();
  };

  return (
    <>
      <h2>Letter readers</h2>
      <p className="sub">An address and its ticks, nothing else. A reader leaves from the link at the foot of any letter.</p>

      {!data && <DeskSkeleton stats={2} rows={7} label="Loading letter readers" />}

      {data && (
      <div className="desk-stats">
        <div className="stat stat--plain">
          <b>{(data?.total || 0).toLocaleString()}</b>
          <span>On the list</span>
        </div>
        <div className="stat stat--plain">
          <b>{(data?.confirmed || 0).toLocaleString()}</b>
          <span>Confirmed</span>
        </div>
      </div>
      )}

      {marks.length > 0 && (
        <div className="block">
          <h3>What they asked for</h3>
          <ul className="bars">
            {marks.map(([mark, n]) => (
              <li key={mark}>
                <span>{mark}</span>
                <i style={{ width: `${Math.max(3, Math.round((n / top) * 100))}%` }} />
                <b>{n.toLocaleString()}</b>
              </li>
            ))}
          </ul>
        </div>
      )}

      {langs.length > 0 && (
        <div className="block">
          <h3>Reader languages</h3>
          <ul className="bars">
            {langs.map(([code, n]) => (
              <li key={code}>
                <span>{LANG_NAMES[code] || code}</span>
                <i style={{ width: `${Math.max(3, Math.round((n / langTop) * 100))}%` }} />
                <b>{n.toLocaleString()}</b>
              </li>
            ))}
          </ul>
          <p className="hint" style={{ marginTop: 8 }}>
            Each reader picks one language in the letter box. Their letter goes out in that language only when a desk-approved translation of the piece exists; otherwise it waits below for your call.
          </p>
        </div>
      )}

      {(data?.held || []).length > 0 && (
        <div className="block">
          <h3>Held for your call</h3>
          <p className="hint" style={{ marginBottom: 8 }}>
            These readers picked a language with no approved translation of the piece. Nothing was sent. Send them the English original, or skip the group. Your decision, once per group.
          </p>
          <table className="table">
            <thead>
              <tr>
                <th>Piece</th>
                <th>Language</th>
                <th>Readers held</th>
                <th className="ta-r">Decision</th>
              </tr>
            </thead>
            <tbody>
              {data!.held!.map((h) => (
                <tr key={`${h.deliveryId}:${h.lang}`}>
                  <td>{h.title}</td>
                  <td>{LANG_NAMES[h.lang] || h.lang}</td>
                  <td>{h.count.toLocaleString()}</td>
                  <td className="ta-r">
                    <div className="lib-acts">
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question="Send the English original to this group?"
                        detail="They receive the piece in English this once; their language choice stays on file."
                        title="Sends the English original to this held group now."
                        onConfirm={() => resolve(h.deliveryId, h.lang, 'send_original')}
                      >
                        Send original
                      </ConfirmButton>
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question="Skip this group for this piece?"
                        detail="They get nothing for this piece and stay on the list."
                        title="Skips this held group for this piece."
                        onConfirm={() => resolve(h.deliveryId, h.lang, 'skip')}
                      >
                        Skip
                      </ConfirmButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="block">
        <h3>Recent letter sends</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Headline</th>
              <th>Subject</th>
              <th>Matching readers</th>
              <th>Sent</th>
              <th>Failed</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {(data?.deliveries || []).map((d) => (
              <tr key={d.id}>
                <td>{d.title}</td>
                <td>{d.subject || '-'}</td>
                <td>{d.matched.toLocaleString()}</td>
                <td>{d.sent.toLocaleString()}</td>
                <td>{d.failed ? d.failed.toLocaleString() : '0'}</td>
                <td>{when(d.at)}</td>
              </tr>
            ))}
            {data && (data.deliveries || []).length === 0 && (
              <tr>
                <td colSpan={6}>
                  <p className="hint">No letter has been triggered by a publish yet.</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="hint" style={{ marginTop: 8 }}>
          A piece writes one row here the first time it goes live. Only confirmed readers whose ticks match its subject receive it; with no mail provider set on Render, letters are logged in the service log instead of delivered.
        </p>
      </div>

      <table className="table">
        <thead>
          <tr>
            <th>Address</th>
            <th>Ticks</th>
            <th>Language</th>
            <th>Joined</th>
            <th>Standing</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {!data && <SkeletonRows cols={6} rows={5} />}
          {data && (data.recent || []).map((r) => (
            <tr key={r.id}>
              <td>{r.email}</td>
              <td>{r.subjects.length ? r.subjects.join(', ') : 'None (receives nothing)'}</td>
              <td>{LANG_NAMES[r.lang || 'en'] || r.lang || 'English'}</td>
              <td>{when(r.at)}</td>
              <td>
                <span className={`chip chip--${r.confirmed ? 'live' : 'draft'}`}>{r.confirmed ? 'Confirmed' : 'Unconfirmed'}</span>
              </td>
              <td className="ta-r">
                <div className="lib-acts">
                  <ConfirmButton
                    className="btn btn--ghost btn--sm"
                    question={r.confirmed ? 'Mark this reader as unconfirmed?' : 'Confirm this reader on the list?'}
                    detail={r.confirmed ? 'They stay on the list but count as unconfirmed.' : 'The desk counts the address as checked.'}
                    title={r.confirmed ? 'Marks this reader as unconfirmed.' : 'Marks this reader as confirmed.'}
                    onConfirm={() => confirm(r)}
                  >
                    {r.confirmed ? 'Mark unconfirmed' : 'Confirm'}
                  </ConfirmButton>
                  <ConfirmButton
                    className="btn btn--ghost btn--sm"
                    question="Remove this reader from the list?"
                    detail="They stop getting the letter."
                    title="Removes this reader from the letter list."
                    onConfirm={() => drop(r)}
                  >
                    Remove
                  </ConfirmButton>
                </div>
              </td>
            </tr>
          ))}
          {(data?.recent || []).length === 0 && (
            <tr>
              <td colSpan={6}>
                <p className="hint">Nobody has signed up yet. The letter form sits at the foot of every reader page.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {(data?.log || []).length > 0 && (
        <div className="block">
          <h3>Subscriber records</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Address</th>
                <th>What happened</th>
                <th>Detail</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {data!.log!.map((row, i) => (
                <tr key={`${row.email}:${row.at}:${i}`}>
                  <td>{row.email}</td>
                  <td>{row.event}</td>
                  <td>{row.detail || '-'}</td>
                  <td>{when(row.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint" style={{ marginTop: 8 }}>
            Sign-ups, confirmations, preference changes and unsubscribes stay on record here even after an address leaves the list.
          </p>
        </div>
      )}

      <Pager page={page} total={data?.total || 0} size={20} onPage={setPage} unit="readers" />
    </>
  );
}

/* ------------------------------------------------------------------ inbox */

export function InboxPane({ seated }: { seated: boolean }) {
  const { toast } = useEdition();
  const [data, setData] = useState<{ open: number; total: number; filtered: number; items: Mail[] } | null>(null);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [pitchOnly, setPitchOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pieceIds, setPieceIds] = useState<Record<number, string>>({});

  const load = useCallback(async (p: number, openOnly: boolean, pitches: boolean) => {
    const qs = new URLSearchParams({ page: String(p), size: '20' });
    if (openOnly) qs.set('state', 'open');
    if (pitches) qs.set('kind', 'pitch');
    const d = await get<{ open: number; total: number; filtered?: number; items: Mail[] }>(`/api/desk/inbox/?${qs.toString()}`);
    if (d) setData({ ...d, filtered: typeof d.filtered === 'number' ? d.filtered : d.total });
  }, []);

  useEffect(() => {
    if (seated) void load(page, onlyOpen, pitchOnly);
  }, [seated, page, onlyOpen, pitchOnly, load]);

  if (!seated) return <Offline />;

  const close = async (m: Mail) => {
    const ok = await send(`/api/desk/inbox/${m.id}/`, 'PATCH', { handled: !m.handled });
    toast(ok ? (m.handled ? 'Reopened.' : 'Closed. The letter stays on file.') : 'The desk API refused that.');
    if (ok) {
      if (onlyOpen && !m.handled && page > 1 && data && data.items.length <= 1) setPage(page - 1);
      else void load(page, onlyOpen, pitchOnly);
    }
  };

  const signoff = async (m: Mail) => {
    const next = !m.writer_final_signoff;
    const pid = Number(pieceIds[m.id] || 0);
    const body: Record<string, unknown> = { writer_final_signoff: next };
    if (pid > 0) body.piece_id = pid;
    const ok = await send(`/api/desk/inbox/${m.id}/`, 'PATCH', body);
    toast(
      ok
        ? next
          ? 'Final text marked signed off by the writer.'
          : 'Final text sign-off withdrawn.'
        : 'The desk API refused that.'
    );
    if (ok) void load(page, onlyOpen, pitchOnly);
  };

  return (
    <>
      <h2>Corrections, credits, complaints and writer pitches</h2>
      <p className="sub">
        {data ? `${data.open} of ${data.total} letters still want an answer. A rightsholder is answered before the next edition.` : 'Reading the mail.'}
      </p>

      <div className="lib-chips">
        <button type="button" className={`tag${!onlyOpen ? ' is-on' : ''}`} title="Shows every letter, handled or not." onClick={() => { setOnlyOpen(false); setPage(1); }}>
          Everything
        </button>
        <button type="button" className={`tag${onlyOpen ? ' is-on' : ''}`} title="Shows only the letters still waiting on an answer." onClick={() => { setOnlyOpen(true); setPage(1); }}>
          Still open
        </button>
        <button
          type="button"
          className={`tag${pitchOnly ? ' is-on' : ''}`}
          title="Shows only structured writer pitches (argument, evidence and bio)."
          onClick={() => { setPitchOnly(!pitchOnly); setPage(1); }}
        >
          Writer pitches
        </button>
      </div>

      {!data ? <DeskSkeleton rows={6} label="Loading letters" /> : (data.items || []).length === 0 ? <p className="hint">Nothing has come in.</p> : null}

      <div className="mail">
        {(data?.items || []).map((m) => (
          <article className={`letter${m.handled ? ' is-done' : ''}`} key={m.id}>
            <header>
              <h3>{m.subject}</h3>
              <p className="hint">
                {m.name} · {m.email} · {when(m.at)} {m.kind === 'pitch' ? '· Writer pitch' : ''}
              </p>
            </header>
            {m.kind === 'pitch' ? (
              <div>
                <p><strong>Argument</strong></p>
                <p className="pre-wrap">{m.argument || m.message}</p>
                <p><strong>Evidence</strong></p>
                <p className="pre-wrap">{m.evidence || 'Not given'}</p>
                <p><strong>Bio</strong></p>
                <p>{m.bio || 'Not given'}</p>
                <p className="hint">
                  Originality and accuracy confirmed at submission: {m.original_signoff ? 'yes' : 'no'} · Desk answers within five working days. Nothing publishes before the writer signs off the final text.
                </p>
                <div className="lib-acts">
                  <label className="lib-switch" title="Records the writer's approval of the final text before publication. Enter a piece ID to sync it onto a guest piece.">
                    <input type="checkbox" className="switch" checked={!!m.writer_final_signoff} onChange={() => void signoff(m)} />
                    Writer signed off final text
                  </label>
                  <input
                    className="input input--narrow"
                    type="number"
                    min={1}
                    placeholder="Piece ID (optional)"
                    aria-label="Piece ID to sync writer sign-off"
                    title="Optional: ID of the guest piece whose writer sign-off switch should follow this pitch."
                    value={pieceIds[m.id] || ''}
                    onChange={(e) => setPieceIds((prev) => ({ ...prev, [m.id]: e.target.value }))}
                  />
                </div>
              </div>
            ) : (
              <p className="pre-wrap">{m.message}</p>
            )}
            <div className="actions">
              <ConfirmButton
                className="btn btn--ghost btn--sm"
                question={m.handled ? 'Reopen this letter?' : 'Mark this letter as answered?'}
                detail={m.handled ? 'It waits on the desk again.' : 'It stays on file but stops counting as open.'}
                title={m.handled ? 'Reopens this letter so it waits on the desk again.' : 'Marks this letter as answered. It stays on file.'}
                onConfirm={() => close(m)}
              >
                {m.handled ? 'Reopen' : 'Mark answered'}
              </ConfirmButton>
              <a className="btn btn--ghost btn--sm" href={`mailto:${m.email}`} title={`Opens your mail app addressed to ${m.name}. Staff addresses are never used as reader reply-to addresses.`}>
                Answer by mail
              </a>
            </div>
          </article>
        ))}
      </div>
      <Pager page={page} total={onlyOpen || pitchOnly ? (data?.filtered || 0) : (data?.total || 0)} size={20} onPage={setPage} unit="letters" />
    </>
  );
}

/* ------------------------------------------------------------------ alerts */

interface Queued {
  id: number;
  title: string;
  body: string;
  url: string;
  kind: string;
  sent?: boolean;
  sent_to?: number;
  actor?: string;
  at: string;
}

export function AlertQueue({ seated, tick }: { seated: boolean; tick: number }) {
  const { toast } = useEdition();
  const [rows, setRows] = useState<Queued[]>([]);

  useEffect(() => {
    if (!seated) return;
    let alive = true;
    get<{ queued: Queued[] }>('/api/desk/alerts/').then((d) => {
      if (alive) setRows(d?.queued || []);
    });
    return () => {
      alive = false;
    };
  }, [seated, tick]);

  const drop = async (row: Queued) => {
    const ok = await send(`/api/desk/alerts/queue/${row.id}/`, 'DELETE');
    toast(ok ? 'Taken off the queue.' : 'An alert that already went out to browsers cannot be unsent.');
    if (ok) setRows((list) => list.filter((r) => r.id !== row.id));
  };

  return (
    <div className="block">
      <h3>Recent push alerts</h3>
      {rows.length === 0 ? (
        <p className="hint">No alerts have been filed yet. Publishing a breaking-tagged piece or the day&apos;s lead opinion files one automatically, up to three a day.</p>
      ) : (
        <ul className="list">
          {rows.map((a) => (
            <li key={a.id}>
              <span>
                <strong>{a.title}</strong>
                {a.body ? `: ${a.body}` : ''}
              </span>
              <span className="hint">
                {a.kind === 'lead_opinion' ? 'Lead opinion' : a.kind} · {when(a.at)} · opens {a.url || 'the home page'} ·{' '}
                {a.sent ? `Sent to ${a.sent_to || 0} browsers` : 'Waiting on transport'}
                {a.actor ? ` · by ${a.actor}` : ''}
              </span>
              <ConfirmButton
                className="btn btn--ghost btn--sm"
                question="Take this alert off the queue?"
                detail={a.sent ? 'This alert has already gone out to browsers and cannot be unsent.' : 'It will not go out to anyone.'}
                title={a.sent ? 'Already sent to browsers; a sent notification cannot be recalled.' : 'Takes this alert off the queue before the transport sends it.'}
                disabled={!!a.sent}
                onConfirm={() => drop(a)}
              >
                Drop
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ activity */

/* The log itself is the console's table, read by the audit screen in `desk-audit.tsx`:
   one ledger, one screen, so a seat change and a pulled headline sit in the same list. */
