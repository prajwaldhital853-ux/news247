'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { deskApi, PairRow, PUBLISHING_ROLES } from '@/lib/config';
import { useEdition } from './Edition';
import { ConfirmButton } from './desk-ask';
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
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
}: {
  seated: boolean;
  role: string;
  onEdit: (p: DeskPiece) => void;
  pool: string;
  onPoolChange: (v: string) => void;
  refreshKey?: number;
}) {
  const { toast } = useEdition();
  const [state, setState] = useState('all');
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
    toast(ok ? 'In the trash. It keeps its address and its history until it is purged.' : 'Only an owner may pull a piece off the floor.');
    if (ok) setTick((t) => t + 1);
  };

  const restore = async (p: DeskPiece) => {
    const ok = await send(`/api/desk/pieces/${p.id}/restore/`, 'POST');
    toast(ok ? 'Back on the desk, unpublished exactly as it went in.' : 'The desk API refused that.');
    if (ok) setTick((t) => t + 1);
  };

  const purge = async (p: DeskPiece) => {
    const ok = await send(`/api/desk/pieces/${p.id}/?purge=1`, 'DELETE');
    toast(ok ? 'Erased for good. The address is free again.' : 'The desk API refused that.');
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
              <em>{data?.counts?.[k] ?? 0}</em>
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
              onConfirm={() => bulk('publish')}
            >
              Publish
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Pull every picked piece back off the river?"
              detail="They stay filed but stop being live."
              title="Pulls every picked piece back off the river so none of them stay live."
              onConfirm={() => bulk('unpublish')}
            >
              Pull
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Feature every picked piece?"
              detail="Each one leads its list until the desk says otherwise."
              title="Features every picked piece so each one leads its list."
              onConfirm={() => bulk('feature')}
            >
              Feature
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Take the featured mark off every picked piece?"
              detail="They go back to the list's own order."
              title="Takes the featured mark off every picked piece."
              onConfirm={() => bulk('unfeature')}
            >
              Unfeature
            </ConfirmButton>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              question="Move every picked piece to the archive shelf?"
              title="Moves every picked piece onto the archive shelf."
              onConfirm={() => bulk('archive')}
            >
              Archive
            </ConfirmButton>
            {role === 'owner' && (
              <>
                <ConfirmButton
                  className="btn btn--ghost btn--sm"
                  question={state === 'trash' ? 'Bring every picked piece back from the trash?' : 'Move every picked piece to the trash?'}
                  detail={state === 'trash' ? 'They return to the desk unpublished.' : 'They keep their address and their history until they are purged.'}
                  title={state === 'trash' ? 'Brings every picked piece back from the trash, unpublished. Only an owner may do this.' : 'Moves every picked piece to the trash. Only an owner may do this.'}
                  onConfirm={() => bulk(state === 'trash' ? 'restore' : 'trash')}
                >
                  {state === 'trash' ? 'Restore' : 'Trash'}
                </ConfirmButton>
                {state === 'trash' && (
                  <ConfirmButton
                    className="btn btn--ghost btn--sm"
                    question="Erase every picked piece for good?"
                    detail="This cannot be undone, and their addresses are free again."
                    title="Erases every picked piece for good. Only an owner may do this."
                    onConfirm={() => bulk('purge')}
                  >
                    Purge
                  </ConfirmButton>
                )}
              </>
            )}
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
              </td>
              <td className="ta-r">
                <div className="lib-acts">
                  {standing(p) === 'trash' ? (
                    <>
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
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question="Erase this piece for good?"
                        detail="The address is free again, and this cannot be undone."
                        title="Erases this piece for good. Only an owner may do this."
                        disabled={role !== 'owner'}
                        onConfirm={() => purge(p)}
                      >
                        Purge
                      </ConfirmButton>
                    </>
                  ) : (
                    <>
                      <button className="btn btn--ghost btn--sm" type="button" title="Opens this piece in the editor so you can read it or change it." onClick={() => open(p)}>
                        Open
                      </button>
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question={(p.tags || []).indexOf('breaking') === -1 ? 'Ring this piece as breaking?' : 'Take the breaking mark off this piece?'}
                        detail={(p.tags || []).indexOf('breaking') === -1 ? 'It leads the river and the wire until the mark comes off.' : 'It keeps its own place in the river.'}
                        title={(p.tags || []).indexOf('breaking') === -1 ? 'Rings this piece as breaking so it leads the river and the wire.' : 'Takes the breaking mark off this piece.'}
                        onConfirm={() => ring(p)}
                      >
                        {(p.tags || []).indexOf('breaking') === -1 ? 'Ring' : 'Unring'}
                      </ConfirmButton>
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question={p.featured ? 'Take this piece off the top of its list?' : 'Feature this piece at the top of its list?'}
                        detail={p.featured ? 'The list keeps its own order.' : 'It leads its list until the desk says otherwise.'}
                        title={p.featured ? 'Takes this piece off the top of its list. An editor decides what leads the list.' : 'Puts this piece at the top of its list. An editor decides what leads the list.'}
                        disabled={!canFeature}
                        onConfirm={() => feature(p)}
                      >
                        {p.featured ? 'Unfeature' : 'Feature'}
                      </ConfirmButton>
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question={p.published ? 'Pull this piece back off the river?' : 'Publish this piece to the reader site?'}
                        detail={p.published ? 'It stays filed but stops being live.' : 'It goes on the river straight away.'}
                        title={p.published ? 'Pulls this piece back off the river so it is no longer live. Reporters file; an editor publishes.' : 'Publishes this piece to the reader site straight away. Reporters file; an editor publishes.'}
                        disabled={!canFeature}
                        onConfirm={() => flip(p)}
                      >
                        {p.published ? 'Pull' : 'Publish'}
                      </ConfirmButton>
                      <ConfirmButton
                        className="btn btn--ghost btn--sm"
                        question="Move this piece to the trash?"
                        detail="It keeps its address and its history until it is purged."
                        title="Moves this piece to the trash. Only an owner may pull a piece off the floor."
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
          {rows.length === 0 && (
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
  const [rows, setRows] = useState<Door[]>([]);
  const [draft, setDraft] = useState({ key: '', label: '', label_ne: '', group: role === 'owner' ? 'beat' : 'sub' });
  const isOwner = role === 'owner';
  const canSub = ['owner', 'editor', 'news'].indexOf(role) !== -1;
  const visible = isOwner ? rows : rows.filter((r) => r.group === 'sub');

  const load = async () => {
    const d = await get<{ sections: Door[] }>('/api/desk/sections/');
    if (d) setRows(d.sections);
  };

  useEffect(() => {
    if (seated) void load();
  }, [seated]);

  if (!seated) return <Offline />;

  const patch = async (row: Door, body: Record<string, unknown>) => {
    const ok = await send(`/api/desk/sections/${row.id}/`, 'PATCH', body);
    if (!ok) toast('The desk API refused that. The index is unchanged.');
    else void load();
  };

  const add = async () => {
    const sub = !isOwner || draft.group === 'sub';
    if (!draft.label.trim() || (!sub && !draft.key.trim())) {
      toast('A door needs a label and a key before it can open.');
      return;
    }
    const body = sub
      ? { label: draft.label.trim(), label_ne: draft.label_ne.trim(), group: 'sub', in_letter: false }
      : draft;
    const ok = await send('/api/desk/sections/', 'POST', body);
    toast(ok ? `${draft.label.trim()} is open.` : 'That name is already on the index, or your role cannot open it.');
    if (ok) {
      setDraft({ key: '', label: '', label_ne: '', group: sub ? 'sub' : draft.group });
      void load();
    }
  };

  const drop = async (row: Door) => {
    const ok = await send(`/api/desk/sections/${row.id}/`, 'DELETE');
    toast(ok ? `${row.label} is off the index.` : 'The desk API refused that.');
    if (ok) void load();
  };

  return (
    <>
      <h2>{isOwner ? 'The index' : 'News sub-sections'}</h2>
      <p className="sub">
        {isOwner
          ? 'The chips above the river, the doors in the drawer and the ticks in the letter all read this one list. A key is the filter the river already understands: a standing mode, cat:Politics for a beat, sub:Cricket for a news sub-section.'
          : canSub
            ? 'Sub-sections sit inside News on the reader site. Sports is always there; anything you open here joins it and disappears only when you switch it off or remove it.'
            : 'These are the sub-sections inside News. Only the owner, desk editors and news editors open or remove them.'}
      </p>

      <table className="table">
        <thead>
          <tr>
            <th>Door</th>
            <th>Nepali</th>
            <th>Key</th>
            {isOwner && <th>Kind</th>}
            <th>Order</th>
            <th>In the river</th>
            {isOwner && <th>A letter subject</th>}
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((r) => {
            const editable = isOwner || (canSub && r.group === 'sub');
            return (
              <tr key={r.id}>
                <td>{r.label}</td>
                <td>{r.label_ne || 'Not set'}</td>
                <td>
                  <code>{r.key}</code>
                </td>
                {isOwner && <td>{r.group}</td>}
                <td>
                  {editable ? (
                    <input
                      className="input input--narrow"
                      type="number"
                      value={r.order}
                      onChange={(e) => void patch(r, { order: Number(e.target.value) })}
                    />
                  ) : (
                    r.order
                  )}
                </td>
                <td>
                  <input
                    className="switch"
                    type="checkbox"
                    disabled={!editable}
                    checked={r.on}
                    onChange={(e) => void patch(r, { on: e.target.checked })}
                  />
                </td>
                {isOwner && (
                  <td>
                    <input
                      className="switch"
                      type="checkbox"
                      disabled={r.group === 'sub'}
                      title={r.group === 'sub' ? 'A sub-section sits inside News; letter ticks stay the subject beats.' : 'Offer this beat in the letter.'}
                      checked={r.in_letter && r.group !== 'sub'}
                      onChange={(e) => void patch(r, { in_letter: e.target.checked })}
                    />
                  </td>
                )}
                <td className="ta-r">
                  {editable && (
                    <ConfirmButton
                      className="btn btn--ghost btn--sm"
                      question={r.group === 'sub' ? 'Remove this sub-section from News?' : 'Remove this door from the index?'}
                      detail={r.group === 'sub' ? 'Pieces already filed under it stay published on the News front page.' : 'The chips, the drawer and the letter stop offering it.'}
                      title={r.group === 'sub' ? 'Removes this sub-section from inside News.' : 'Removes this door from the index everywhere it appears.'}
                      onConfirm={() => drop(r)}
                    >
                      Remove
                    </ConfirmButton>
                  )}
                </td>
              </tr>
            );
          })}
          {visible.length === 0 && (
            <tr>
              <td colSpan={isOwner ? 8 : 6}>
                <p className="hint">No sub-sections are open yet. Sports opens by default once the section table is seeded.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {(isOwner || canSub) && (
        <div className="block">
          <h3>{isOwner && draft.group !== 'sub' ? 'Open a new door' : 'Open a sub-section inside News'}</h3>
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
                    placeholder={draft.group === 'sub' ? 'Filled from the label automatically' : 'cat:Technology'}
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
              </>
            )}
          </div>
          <div className="actions">
            <ConfirmButton
              className="btn"
              question={!isOwner || draft.group === 'sub' ? 'Open this sub-section inside News?' : 'Add this door to the index?'}
              detail={!isOwner || draft.group === 'sub' ? 'Readers and every editor see it in the News sub-section row straight away.' : 'It appears in the chips, the drawer and the letter.'}
              title={!isOwner || draft.group === 'sub' ? 'Adds a sub-section inside News for every reader.' : 'Adds a new door to the index from the label and key above.'}
              onConfirm={add}
            >
              {isOwner && draft.group !== 'sub' ? 'Add it to the index' : 'Open the sub-section'}
            </ConfirmButton>
          </div>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ readers */

type DeliveryRow = { id: number; title: string; subject: string; matched: number; sent: number; failed: number; at: string };

export function ReadersPane({ seated }: { seated: boolean }) {
  const { toast } = useEdition();
  const [data, setData] = useState<{
    total: number; confirmed: number; bySubject: Record<string, number>; recent: Reader[]; deliveries?: DeliveryRow[];
  } | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!seated) return;
    let alive = true;
    get<{ total: number; confirmed: number; bySubject: Record<string, number>; recent: Reader[]; deliveries?: DeliveryRow[] }>(
      `/api/desk/readers/?page=${page}&size=20`
    ).then((d) => {
      if (alive && d) setData(d);
    });
    return () => {
      alive = false;
    };
  }, [seated, page]);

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
            {(data?.deliveries || []).length === 0 && (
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
            <th>Joined</th>
            <th>Standing</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {(data?.recent || []).map((r) => (
            <tr key={r.id}>
              <td>{r.email}</td>
              <td>{r.subjects.length ? r.subjects.join(', ') : 'None (receives nothing)'}</td>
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
              <td colSpan={5}>
                <p className="hint">Nobody has signed up yet. The letter form sits at the foot of every reader page.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <Pager page={page} total={data?.total || 0} size={20} onPage={setPage} unit="readers" />
    </>
  );
}

/* ------------------------------------------------------------------ inbox */

export function InboxPane({ seated }: { seated: boolean }) {
  const { toast } = useEdition();
  const [data, setData] = useState<{ open: number; total: number; filtered: number; items: Mail[] } | null>(null);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [page, setPage] = useState(1);

  const load = useCallback(async (p: number, openOnly: boolean) => {
    const qs = new URLSearchParams({ page: String(p), size: '20' });
    if (openOnly) qs.set('state', 'open');
    const d = await get<{ open: number; total: number; filtered?: number; items: Mail[] }>(`/api/desk/inbox/?${qs.toString()}`);
    if (d) setData({ ...d, filtered: typeof d.filtered === 'number' ? d.filtered : d.total });
  }, []);

  useEffect(() => {
    if (seated) void load(page, onlyOpen);
  }, [seated, page, onlyOpen, load]);

  if (!seated) return <Offline />;

  const close = async (m: Mail) => {
    const ok = await send(`/api/desk/inbox/${m.id}/`, 'PATCH', { handled: !m.handled });
    toast(ok ? (m.handled ? 'Reopened.' : 'Closed. The letter stays on file.') : 'The desk API refused that.');
    if (ok) {
      if (onlyOpen && m.handled && page > 1 && data && data.items.length <= 1) setPage(page - 1);
      else void load(page, onlyOpen);
    }
  };

  return (
    <>
      <h2>Corrections, credits and complaints</h2>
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
              <ConfirmButton
                className="btn btn--ghost btn--sm"
                question={m.handled ? 'Reopen this letter?' : 'Mark this letter as answered?'}
                detail={m.handled ? 'It waits on the desk again.' : 'It stays on file but stops counting as open.'}
                title={m.handled ? 'Reopens this letter so it waits on the desk again.' : 'Marks this letter as answered. It stays on file.'}
                onConfirm={() => close(m)}
              >
                {m.handled ? 'Reopen' : 'Mark answered'}
              </ConfirmButton>
              <a className="btn btn--ghost btn--sm" href={`mailto:${m.email}`}>
                Answer by mail
              </a>
            </div>
          </article>
        ))}
      </div>
      <Pager page={page} total={onlyOpen ? (data?.filtered || 0) : (data?.total || 0)} size={20} onPage={setPage} unit="letters" />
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
              <ConfirmButton
                className="btn btn--ghost btn--sm"
                question="Take this alert off the queue?"
                detail="It will not go out to anyone."
                title="Takes this alert off the queue before the transport sends it."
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
