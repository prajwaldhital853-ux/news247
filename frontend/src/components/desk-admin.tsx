'use client';

import React, { useEffect, useRef, useState } from 'react';
import { deskApi, PairRow, PUBLISHING_ROLES } from '@/lib/config';
import { useEdition } from './Edition';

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
  views: number;
  img: string;
  alt?: string;
  credit?: string;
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
  when?: string;
  body?: string;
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
}

interface Reader {
  id: number;
  email: string;
  subjects: string[];
  confirmed: boolean;
  at: string;
}

/* ------------------------------------------------------------------ plumbing */

async function get<T>(token: string, path: string): Promise<T | null> {
  try {
    const res = await deskApi(token, path);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function send(token: string, path: string, method: string, body?: unknown): Promise<boolean> {
  try {
    const res = await deskApi(token, path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return res.ok;
  } catch {
    return false;
  }
}

function Offline() {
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
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ------------------------------------------------------------------ today */

export function TodayPane({
  token,
  onOpen,
  onEdit,
}: {
  token: string | null;
  onOpen: (tab: string) => void;
  onEdit: (p: DeskPiece) => void;
}) {
  const { toast } = useEdition();
  const [lib, setLib] = useState<{ counts: Record<string, number>; items: DeskPiece[] } | null>(null);
  const [readers, setReaders] = useState<{ total: number; confirmed: number } | null>(null);
  const [inbox, setInbox] = useState<{ open: number } | null>(null);
  const [log, setLog] = useState<Act[]>([]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    (async () => {
      const [l, r, m, a] = await Promise.all([
        get<{ counts: Record<string, number>; items: DeskPiece[] }>(token, '/api/desk/library/?state=all&sort=fresh'),
        get<{ total: number; confirmed: number }>(token, '/api/desk/readers/'),
        get<{ open: number }>(token, '/api/desk/inbox/'),
        get<{ items: Act[] }>(token, '/api/desk/activity/'),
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
  }, [token]);

  if (!token) return <Offline />;

  /* The list rows carry no text, so opening one asks the desk for the whole piece. */
  const open = async (p: DeskPiece) => {
    const full = await get<DeskPiece>(token, `/api/desk/pieces/${p.id}/`);
    if (full) onEdit(full);
    else toast('The desk API would not hand that piece over.');
  };

  const counts = lib?.counts || {};
  const tiles: [string, number, string][] = [
    ['Live in the river', counts.live || 0, 'library'],
    ['Drafts', counts.draft || 0, 'scheduled'],
    ['On the clock', counts.scheduled || 0, 'scheduled'],
    ['Breaking now', counts.breaking || 0, 'alerts'],
    ['Letter readers', readers?.total || 0, 'readers'],
    ['Mail waiting', inbox?.open || 0, 'inbox'],
  ];

  return (
    <>
      <h2>Where the site stands</h2>
      <div className="desk-stats">
        {tiles.map(([label, n, go]) => (
          <button className="stat" key={label} type="button" onClick={() => onOpen(go)}>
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
                <button className="li-btn" type="button" onClick={() => void open(p)}>
                  {p.title}
                </button>
                <span className="hint">
                  {p.published ? 'live' : p.scheduled_at ? 'scheduled' : 'draft'} · {p.kind === 'news' ? 'News' : 'Opinion'}
                </span>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => onOpen('library')}>
              Open the library
            </button>
            <button className="btn" type="button" onClick={() => onOpen('new')}>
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
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => onOpen('activity')}>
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
  token,
  role,
  onEdit,
  pool,
  onPoolChange,
}: {
  token: string | null;
  role: string;
  onEdit: (p: DeskPiece) => void;
  pool: string;
  onPoolChange: (v: string) => void;
}) {
  const { toast } = useEdition();
  const [state, setState] = useState('all');
  const [sort, setSort] = useState('new');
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

  useEffect(() => {
    if (!token) return;
    let alive = true;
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
      token,
      `/api/desk/library/?${params.toString()}`
    ).then((d) => {
      if (alive) setData(d);
    });
    return () => {
      alive = false;
    };
  }, [token, state, sort, pool, q, page, span, anchor, tick]);

  if (!token) return <Offline />;

  const open = async (p: DeskPiece) => {
    const full = await get<DeskPiece>(token, `/api/desk/pieces/${p.id}/`);
    if (!full) {
      toast('The desk API would not hand that piece over.');
      return;
    }
    onEdit(full);
  };

  const flip = async (p: DeskPiece) => {
    const ok = await send(token, `/api/desk/pieces/${p.id}/publish/`, 'POST', {
      action: p.published ? 'unpublish' : 'publish',
    });
    toast(ok ? (p.published ? 'Pulled back. The river no longer carries it.' : 'Published. It is on the river now.') : 'The desk API refused that.');
    if (ok) setData((d) => (d ? { ...d, items: d.items.map((r) => (r.id === p.id ? { ...r, published: !p.published } : r)) } : d));
  };

  const ring = async (p: DeskPiece) => {
    const marks = p.tags || [];
    const next = marks.indexOf('breaking') === -1 ? marks.concat('breaking') : marks.filter((t) => t !== 'breaking');
    const ok = await send(token, `/api/desk/pieces/${p.id}/`, 'PATCH', { tags: next });
    toast(ok ? (next.length > marks.length ? 'Rung as breaking. It leads the river and the wire.' : 'The breaking mark is off it.') : 'The desk API refused that.');
    if (ok) setData((d) => (d ? { ...d, items: d.items.map((r) => (r.id === p.id ? { ...r, tags: next } : r)) } : d));
  };

  const feature = async (p: DeskPiece) => {
    const ok = await send(token, `/api/desk/pieces/${p.id}/`, 'PATCH', { featured: !p.featured });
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
    const ok = await send(token, `/api/desk/pieces/${p.id}/`, 'DELETE');
    toast(ok ? 'In the trash. It keeps its address and its history until it is purged.' : 'Only an owner may pull a piece off the floor.');
    if (ok) setTick((t) => t + 1);
  };

  const restore = async (p: DeskPiece) => {
    const ok = await send(token, `/api/desk/pieces/${p.id}/restore/`, 'POST');
    toast(ok ? 'Back on the desk, unpublished exactly as it went in.' : 'The desk API refused that.');
    if (ok) setTick((t) => t + 1);
  };

  const purge = async (p: DeskPiece) => {
    const ok = await send(token, `/api/desk/pieces/${p.id}/?purge=1`, 'DELETE');
    toast(ok ? 'Erased for good. The address is free again.' : 'The desk API refused that.');
    if (ok) setTick((t) => t + 1);
  };

  const togglePick = (id: number) =>
    setPicked((list) => (list.indexOf(id) === -1 ? list.concat(id) : list.filter((x) => x !== id)));

  const bulk = async (action: string) => {
    const ok = await send(token, '/api/desk/pieces/bulk/', 'POST', { action, ids: picked });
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

  return (
    <>
      <h2>The library</h2>
      <p className="sub">Every piece the desk has filed, live or not. Opening one writes over it rather than beside it.</p>

      <div className="lib-strip">
        <span className="strip-when">
          {anchor.toLocaleString('en-GB', { month: 'long' })} {anchor.getFullYear()}
          {range && <em> {range.from} → {range.to}</em>}
        </span>
        <button
          type="button"
          className="strip-arrow"
          aria-label="Earlier month"
          onClick={() => setAnchor((d) => new Date(d.getFullYear(), d.getMonth() - 1, Math.min(d.getDate(), 28)))}
        >
          ‹
        </button>
        <div className="strip-days">
          {Array.from({ length: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate() }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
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
        <button
          type="button"
          className="strip-arrow"
          aria-label="Later month"
          onClick={() => setAnchor((d) => new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), 28)))}
        >
          ›
        </button>
        <div className="strip-spans">
          {SPANS.map(([k, label]) => (
            <button
              key={k}
              type="button"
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
            <button
              key={k}
              type="button"
              className={`tag${state === k ? ' is-on' : ''}`}
              onClick={() => {
                setState(k);
                setPage(1);
              }}
            >
              {label}
              <em>{data?.counts?.[k] ?? 0}</em>
            </button>
          ))}
        </div>
        <div className="lib-tools">
          <input
            className="input"
            placeholder="Headline, dek, author or address"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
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
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => bulk('publish')}>
              Publish
            </button>
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => bulk('unpublish')}>
              Pull
            </button>
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => bulk('feature')}>
              Feature
            </button>
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => bulk('unfeature')}>
              Unfeature
            </button>
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => bulk('archive')}>
              Archive
            </button>
            {role === 'owner' && (
              <>
                <button
                  className="btn btn--ghost btn--sm"
                  type="button"
                  onClick={() => bulk(state === 'trash' ? 'restore' : 'trash')}
                >
                  {state === 'trash' ? 'Restore' : 'Trash'}
                </button>
                {state === 'trash' && (
                  <button className="btn btn--ghost btn--sm" type="button" onClick={() => bulk('purge')}>
                    Purge
                  </button>
                )}
              </>
            )}
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => setPicked([])}>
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
          {rows.map((p) => (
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
                <button className="li-btn lib-title" type="button" onClick={() => void open(p)}>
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
              </td>
              <td className="ta-r">
                <div className="lib-acts">
                  {standing(p) === 'trash' ? (
                    <>
                      <button className="btn btn--ghost btn--sm" type="button" disabled={role !== 'owner'} onClick={() => restore(p)}>
                        Restore
                      </button>
                      <button className="btn btn--ghost btn--sm" type="button" disabled={role !== 'owner'} onClick={() => purge(p)}>
                        Purge
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="btn btn--ghost btn--sm" type="button" onClick={() => open(p)}>
                        Open
                      </button>
                      <button className="btn btn--ghost btn--sm" type="button" onClick={() => ring(p)}>
                        {(p.tags || []).indexOf('breaking') === -1 ? 'Ring' : 'Unring'}
                      </button>
                      <button
                        className="btn btn--ghost btn--sm"
                        type="button"
                        disabled={!canFeature}
                        title={canFeature ? undefined : 'An editor decides what leads the list.'}
                        onClick={() => feature(p)}
                      >
                        {p.featured ? 'Unfeature' : 'Feature'}
                      </button>
                      <button
                        className="btn btn--ghost btn--sm"
                        type="button"
                        disabled={!canFeature}
                        title={canFeature ? undefined : 'Reporters file; an editor publishes.'}
                        onClick={() => flip(p)}
                      >
                        {p.published ? 'Pull' : 'Publish'}
                      </button>
                      <button
                        className="btn btn--ghost btn--sm"
                        type="button"
                        disabled={role !== 'owner'}
                        title={role !== 'owner' ? 'Only an owner may pull a piece off the floor.' : undefined}
                        onClick={() => drop(p)}
                      >
                        Trash
                      </button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7}>
                <p className="hint">Nothing on the floor matches that.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="actions">
        <button className="btn btn--ghost btn--sm" type="button" disabled={page === 1} onClick={() => setPage((n) => n - 1)}>
          Newer page
        </button>
        <span className="hint">
          {data?.total || 0} pieces · page {page}
        </span>
        <button
          className="btn btn--ghost btn--sm"
          type="button"
          disabled={!data?.hasMore}
          onClick={() => setPage((n) => n + 1)}
        >
          Older page
        </button>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ sections */

export function SectionsPane({ token }: { token: string | null }) {
  const { toast } = useEdition();
  const [rows, setRows] = useState<Door[]>([]);
  const [draft, setDraft] = useState({ key: '', label: '', label_ne: '', group: 'beat' });

  const load = async () => {
    const d = await get<{ sections: Door[] }>(token || '', '/api/desk/sections/');
    if (d) setRows(d.sections);
  };

  useEffect(() => {
    if (token) void load();
  }, [token]);

  if (!token) return <Offline />;

  const patch = async (row: Door, body: Record<string, unknown>) => {
    const ok = await send(token, `/api/desk/sections/${row.id}/`, 'PATCH', body);
    if (!ok) toast('The desk API refused that. The index is unchanged.');
    else void load();
  };

  const add = async () => {
    if (!draft.label.trim() || !draft.key.trim()) {
      toast('A door needs a label and a key before it can open.');
      return;
    }
    const ok = await send(token, '/api/desk/sections/', 'POST', draft);
    toast(ok ? `${draft.label} is on the index.` : 'That key is already on the index.');
    if (ok) {
      setDraft({ key: '', label: '', label_ne: '', group: draft.group });
      void load();
    }
  };

  const drop = async (row: Door) => {
    const ok = await send(token, `/api/desk/sections/${row.id}/`, 'DELETE');
    toast(ok ? `${row.label} is off the index.` : 'The desk API refused that.');
    if (ok) void load();
  };

  return (
    <>
      <h2>The index</h2>
      <p className="sub">
        The chips above the river, the doors in the drawer and the ticks in the letter all read this one list. A key is
        the filter the river already understands: a standing mode, <code>cat:Politics</code> for a beat,{' '}
        <code>sub:Cricket</code> for a news sub-section.
      </p>

      <table className="table">
        <thead>
          <tr>
            <th>Door</th>
            <th>Nepali</th>
            <th>Key</th>
            <th>Kind</th>
            <th>Order</th>
            <th>In the river</th>
            <th>A letter subject</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.label}</td>
              <td>{r.label_ne || 'Not set'}</td>
              <td>
                <code>{r.key}</code>
              </td>
              <td>{r.group}</td>
              <td>
                <input
                  className="input input--narrow"
                  type="number"
                  value={r.order}
                  onChange={(e) => void patch(r, { order: Number(e.target.value) })}
                />
              </td>
              <td>
                <input className="switch" type="checkbox" checked={r.on} onChange={(e) => void patch(r, { on: e.target.checked })} />
              </td>
              <td>
                <input
                  className="switch"
                  type="checkbox"
                  checked={r.in_letter}
                  onChange={(e) => void patch(r, { in_letter: e.target.checked })}
                />
              </td>
              <td className="ta-r">
                <button className="btn btn--ghost btn--sm" type="button" onClick={() => drop(r)}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="block">
        <h3>Open a new door</h3>
        <div className="grid-2">
          <div className="field">
            <label className="label" htmlFor="dLabel">
              Label
            </label>
            <input className="input" id="dLabel" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
          </div>
          <div className="field">
            <label className="label" htmlFor="dNe">
              Nepali label
            </label>
            <input className="input" id="dNe" value={draft.label_ne} onChange={(e) => setDraft({ ...draft, label_ne: e.target.value })} />
          </div>
          <div className="field">
            <label className="label" htmlFor="dKey">
              Key
            </label>
            <input
              className="input"
              id="dKey"
              placeholder="cat:Technology"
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
              <option value="sub">Sub-section</option>
            </select>
          </div>
        </div>
        <div className="actions">
          <button className="btn" type="button" onClick={add}>
            Add it to the index
          </button>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ readers */

export function ReadersPane({ token }: { token: string | null }) {
  const { toast } = useEdition();
  const [data, setData] = useState<{ total: number; confirmed: number; bySubject: Record<string, number>; recent: Reader[] } | null>(
    null
  );

  useEffect(() => {
    if (!token) return;
    let alive = true;
    get<{ total: number; confirmed: number; bySubject: Record<string, number>; recent: Reader[] }>(token, '/api/desk/readers/').then(
      (d) => {
        if (alive) setData(d);
      }
    );
    return () => {
      alive = false;
    };
  }, [token]);

  if (!token) return <Offline />;

  const drop = async (r: Reader) => {
    const ok = await send(token, `/api/desk/readers/${r.id}/`, 'DELETE');
    toast(ok ? `${r.email} is off the list.` : 'The desk API refused that.');
    if (ok) setData((d) => (d ? { ...d, recent: d.recent.filter((x) => x.id !== r.id), total: d.total - 1 } : d));
  };

  const confirm = async (r: Reader) => {
    const ok = await send(token, `/api/desk/readers/${r.id}/`, 'PATCH', { confirmed: !r.confirmed });
    if (ok) setData((d) => (d ? { ...d, recent: d.recent.map((x) => (x.id === r.id ? { ...x, confirmed: !r.confirmed } : x)) } : d));
  };

  const marks = Object.entries(data?.bySubject || {}).sort((a, b) => b[1] - a[1]);
  const top = marks.length ? marks[0][1] : 1;

  return (
    <>
      <h2>Letter readers</h2>
      <p className="sub">An address and its ticks, nothing else. A reader leaves from the link at the foot of any letter.</p>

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

      <table className="table">
        <thead>
          <tr>
            <th>Address</th>
            <th>Ticks</th>
            <th>Joined</th>
            <th>Standing</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {(data?.recent || []).map((r) => (
            <tr key={r.id}>
              <td>{r.email}</td>
              <td>{r.subjects.length ? r.subjects.join(', ') : 'Everything'}</td>
              <td>{when(r.at)}</td>
              <td>
                <span className={`chip chip--${r.confirmed ? 'live' : 'draft'}`}>{r.confirmed ? 'Confirmed' : 'Unconfirmed'}</span>
              </td>
              <td className="ta-r">
                <div className="lib-acts">
                  <button className="btn btn--ghost btn--sm" type="button" onClick={() => confirm(r)}>
                    {r.confirmed ? 'Mark unconfirmed' : 'Confirm'}
                  </button>
                  <button className="btn btn--ghost btn--sm" type="button" onClick={() => drop(r)}>
                    Remove
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {(data?.recent || []).length === 0 && (
            <tr>
              <td colSpan={5}>
                <p className="hint">Nobody has signed up yet. The letter form sits at the foot of every reader page.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

/* ------------------------------------------------------------------ inbox */

export function InboxPane({ token }: { token: string | null }) {
  const { toast } = useEdition();
  const [data, setData] = useState<{ open: number; total: number; items: Mail[] } | null>(null);
  const [onlyOpen, setOnlyOpen] = useState(false);

  const load = async () => {
    const d = await get<{ open: number; total: number; items: Mail[] }>(token || '', `/api/desk/inbox/${onlyOpen ? '?state=open' : ''}`);
    if (d) setData(d);
  };

  useEffect(() => {
    if (token) void load();
  }, [token, onlyOpen]);

  if (!token) return <Offline />;

  const close = async (m: Mail) => {
    const ok = await send(token, `/api/desk/inbox/${m.id}/`, 'PATCH', { handled: !m.handled });
    toast(ok ? (m.handled ? 'Reopened.' : 'Closed. The letter stays on file.') : 'The desk API refused that.');
    if (ok) void load();
  };

  return (
    <>
      <h2>Corrections, credits and complaints</h2>
      <p className="sub">
        {data ? `${data.open} of ${data.total} letters still want an answer. A rightsholder is answered before the next edition.` : 'Reading the mail.'}
      </p>

      <div className="lib-chips">
        <button type="button" className={`tag${!onlyOpen ? ' is-on' : ''}`} onClick={() => setOnlyOpen(false)}>
          Everything
        </button>
        <button type="button" className={`tag${onlyOpen ? ' is-on' : ''}`} onClick={() => setOnlyOpen(true)}>
          Still open
        </button>
      </div>

      {(data?.items || []).length === 0 && <p className="hint">Nothing has come in.</p>}

      <div className="mail">
        {(data?.items || []).map((m) => (
          <article className={`letter${m.handled ? ' is-done' : ''}`} key={m.id}>
            <header>
              <h3>{m.subject}</h3>
              <p className="hint">
                {m.name} · {m.email} · {when(m.at)}
              </p>
            </header>
            <p>{m.message}</p>
            <div className="actions">
              <button className="btn btn--ghost btn--sm" type="button" onClick={() => close(m)}>
                {m.handled ? 'Reopen' : 'Mark answered'}
              </button>
              <a className="btn btn--ghost btn--sm" href={`mailto:${m.email}`}>
                Answer by mail
              </a>
            </div>
          </article>
        ))}
      </div>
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
  at: string;
}

export function AlertQueue({ token, tick }: { token: string | null; tick: number }) {
  const { toast } = useEdition();
  const [rows, setRows] = useState<Queued[]>([]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    get<{ queued: Queued[] }>(token, '/api/desk/alerts/').then((d) => {
      if (alive) setRows(d?.queued || []);
    });
    return () => {
      alive = false;
    };
  }, [token, tick]);

  const drop = async (row: Queued) => {
    const ok = await send(token || '', `/api/desk/alerts/queue/${row.id}/`, 'DELETE');
    toast(ok ? 'Taken off the queue.' : 'The desk API refused that.');
    if (ok) setRows((list) => list.filter((r) => r.id !== row.id));
  };

  return (
    <div className="block">
      <h3>Waiting to go out</h3>
      {rows.length === 0 ? (
        <p className="hint">Nothing is queued. A queued alert is held here until the transport sends it.</p>
      ) : (
        <ul className="list">
          {rows.map((a) => (
            <li key={a.id}>
              <span>
                <strong>{a.title}</strong>
                {a.body ? `: ${a.body}` : ''}
              </span>
              <span className="hint">
                {a.kind} · {when(a.at)} · opens {a.url || 'the home page'}
              </span>
              <button className="btn btn--ghost btn--sm" type="button" onClick={() => drop(a)}>
                Drop
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ activity */

export function ActivityPane({ token }: { token: string | null }) {
  const [rows, setRows] = useState<Act[]>([]);
  const seen = useRef(false);

  useEffect(() => {
    if (!token || seen.current) return;
    seen.current = true;
    get<{ items: Act[] }>(token, '/api/desk/activity/').then((d) => setRows(d?.items || []));
  }, [token]);

  if (!token) return <Offline />;

  return (
    <>
      <h2>Who did what</h2>
      <p className="sub">Every publish, pull, seat change and index edit, with the hand that did it (8.10).</p>
      <table className="table">
        <thead>
          <tr>
            <th>When</th>
            <th>Seat</th>
            <th>Act</th>
            <th>Target</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{when(r.at)}</td>
              <td>{r.actor}</td>
              <td>{r.action.replace(/_/g, ' ')}</td>
              <td>{r.target}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={4}>
                <p className="hint">The log is empty: nothing has been published from the desk yet.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
