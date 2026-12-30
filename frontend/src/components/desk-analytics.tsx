'use client';

import React, { useEffect, useState } from 'react';
import { deskApi } from '@/lib/config';
import { useEdition } from './Edition';
import { DeskSkeleton } from './desk-ask';

/* The owner's dashboard (round G). Every chart reads the /api/desk/analytics/ report,
   which is computed off the live tables at request time. Nothing here is sampled,
   cached or invented, so a chart is only as true as the database behind it. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface DayRow {
  day: string;
  published: number;
  readers: number;
  mail: number;
  reads: number;
}
interface KindRow {
  kind: string;
  n: number;
  reads: number;
}
interface SubjectRow {
  subject: string;
  n: number;
  reads: number;
}
interface TopRow {
  title: string;
  kind: string;
  subject: string;
  slug: string;
  views: number;
}
interface WeekRow {
  published: number;
  drafts: number;
  readers: number;
  mail: number;
  reads: number;
}
interface ActRow {
  actor: string;
  action: string;
  target: string;
  at: string;
}
interface LabelRow {
  label: string;
  n: number;
  reads?: number;
}
interface ReviewRow {
  id: number;
  title: string;
  author: string;
  kind: string;
  at: string;
}
interface AnalyticsData {
  totals: {
    live: number;
    drafts: number;
    scheduled: number;
    pending: number;
    reads: number;
    todayReads: number;
    monthReads: number;
    trash: number;
    readers: number;
    confirmed: number;
    mailOpen: number;
    breaking: number;
    alerts: number;
  };
  byDay: DayRow[];
  week: { this: WeekRow; last: WeekRow };
  byKind: KindRow[];
  bySubject: SubjectRow[];
  bySource: LabelRow[];
  byDevice: LabelRow[];
  byAuthor: LabelRow[];
  reviews: ReviewRow[];
  topPieces: TopRow[];
  recent: ActRow[];
}

async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await deskApi(path);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fmtWhen(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return iso;
  const [, , mo, d, h = '00', mi = '00'] = m;
  return `${Number(d)} ${MONTHS[Number(mo) - 1]}, ${h}:${mi}`;
}

function dayLabel(day: string): string {
  const [, m, d] = day.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
}

/* ------------------------------------------------------------------ pieces */

function CountUp({ value }: { value: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduceMotion()) {
      setN(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const dur = 900;
    const tickFn = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tickFn);
    };
    raf = requestAnimationFrame(tickFn);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <b className="kpi-num">{n.toLocaleString()}</b>;
}

/* Bars and donuts start empty and fill after mount, so the shape of the number is
   something the eye catches rather than a static rule. */
function useRise() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOn(true), 60);
    return () => clearTimeout(t);
  }, []);
  return on;
}

function Flow({ days }: { days: DayRow[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 210;
  const L = 36;
  const R = 8;
  const T = 14;
  const B = 26;
  const iw = W - L - R;
  const ih = H - T - B;
  const max = Math.max(1, ...days.map((d) => Math.max(d.published, d.readers, d.reads)));
  const step = iw / (days.length - 1);
  const x = (i: number) => L + i * step;
  const y = (v: number) => T + ih * (1 - v / max);
  const pts = (key: 'published' | 'readers' | 'reads') =>
    days.map((d, i) => `${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' L ');
  const areaPath = `M ${x(0)},${(T + ih).toFixed(1)} L ${pts('published')} L ${x(days.length - 1)},${(T + ih).toFixed(1)} Z`;
  const hv = hover != null ? days[hover] : null;
  const move = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    setHover(Math.max(0, Math.min(days.length - 1, Math.round((px - L) / step))));
  };
  return (
    <div className="flow">
      <p className="flow-readout" role="status">
        {hv ? (
          <>
            <b>{dayLabel(hv.day)}</b>: {hv.reads.toLocaleString()} reads · {hv.published} published ·{' '}
            {hv.readers} new readers · {hv.mail} letters in
          </>
        ) : (
          'Run the pointer across the chart for any day.'
        )}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="flow-svg"
        onMouseMove={move}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label="Reads, pieces published and new letter readers over the last 30 days"
      >
        {[0, Math.round(max / 2), max].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="flow-grid" />
            <text x={L - 6} y={y(t) + 3.5} className="flow-tick" textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        {days.map((d, i) =>
          i % 6 === 0 || i === days.length - 1 ? (
            <text
              key={d.day}
              x={x(i)}
              y={H - 6}
              className="flow-tick"
              textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}
            >
              {dayLabel(d.day)}
            </text>
          ) : null
        )}
        <path d={areaPath} className="flow-area" />
        <path d={`M ${pts('published')}`} className="flow-line flow-line--pub" pathLength={1} />
        <path d={`M ${pts('readers')}`} className="flow-line flow-line--readers" pathLength={1} />
        <path d={`M ${pts('reads')}`} className="flow-line flow-line--reads" pathLength={1} />
        {hv && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={T + ih} className="flow-guide" />
            <circle cx={x(hover)} cy={y(hv.published)} r="3.5" className="flow-dot flow-dot--pub" />
            <circle cx={x(hover)} cy={y(hv.readers)} r="3.5" className="flow-dot flow-dot--readers" />
            <circle cx={x(hover)} cy={y(hv.reads)} r="3.5" className="flow-dot flow-dot--reads" />
          </g>
        )}
      </svg>
      <p className="flow-legend">
        <span className="lg lg--pub">
          <i /> Pieces published
        </span>
        <span className="lg lg--reads">
          <i /> Reads
        </span>
        <span className="lg lg--readers">
          <i /> New letter readers
        </span>
      </p>
    </div>
  );
}

function TopPieces({ items }: { items: TopRow[] }) {
  const on = useRise();
  const max = Math.max(1, ...items.map((i) => i.views));
  if (items.length === 0) return <p className="hint">No reads counted yet. The first read lands the first bar here.</p>;
  return (
    <ol className="dash-bars">
      {items.map((p, i) => (
        <li key={p.slug}>
          <span className="dash-rank">{i + 1}</span>
          <span className="dash-bar-body">
            <span className="dash-bar-title">
              {p.title} <em>{p.kind === 'news' ? 'News' : 'Opinion'} · {p.subject}</em>
            </span>
            <span className="dash-bar-track">
              <span
                className="dash-bar-fill"
                style={{ width: on ? `${Math.max(2, (p.views / max) * 100)}%` : '0%', transitionDelay: `${i * 70}ms` }}
              />
            </span>
          </span>
          <span className="dash-bar-val">{p.views.toLocaleString()}</span>
        </li>
      ))}
    </ol>
  );
}

function Donut({ parts }: { parts: { label: string; n: number; cls: string }[] }) {
  const on = useRise();
  const total = parts.reduce((s, p) => s + p.n, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="dash-donut">
      <svg viewBox="0 0 140 140" className="donut" role="img" aria-label="Pieces filed by publication line">
        <circle cx="70" cy="70" r={R} className="donut-track" />
        {parts.map((p) => {
          const frac = p.n / Math.max(1, total);
          const len = on ? frac * C : 0;
          const off = C / 4 - acc * C;
          acc += frac;
          return (
            <circle
              key={p.label}
              cx="70"
              cy="70"
              r={R}
              className={`donut-seg ${p.cls}`}
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={off}
            />
          );
        })}
        <text x="70" y="67" className="donut-num" textAnchor="middle">
          {total.toLocaleString()}
        </text>
        <text x="70" y="83" className="donut-cap" textAnchor="middle">
          pieces filed
        </text>
      </svg>
      <ul className="donut-legend">
        {parts.map((p) => (
          <li key={p.label}>
            <i className={`sw ${p.cls}`} aria-hidden="true" />
            <b>{p.label}</b>
            <span>
              {p.n} filed · {Math.round((p.n / Math.max(1, total)) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Subjects({ items }: { items: SubjectRow[] }) {
  const on = useRise();
  const total = Math.max(1, items.reduce((s, i) => s + i.n, 0));
  return (
    <ul className="dash-subjects">
      {items.map((s, i) => (
        <li key={s.subject}>
          <span className="dash-sub-name">{s.subject}</span>
          <span className="dash-bar-track">
            <span
              className="dash-bar-fill dash-bar-fill--navy"
              style={{ width: on ? `${Math.max(2, (s.n / total) * 100)}%` : '0%', transitionDelay: `${i * 60}ms` }}
            />
          </span>
          <span className="dash-sub-val">
            {s.n} · {s.reads.toLocaleString()} reads
          </span>
        </li>
      ))}
    </ul>
  );
}

function Delta({ a, b }: { a: number; b: number }) {
  if (a === b) return <span className="delta delta--flat">level</span>;
  const up = a > b;
  const pct = b === 0 ? null : Math.round((Math.abs(a - b) / b) * 100);
  return (
    <span className={`delta ${up ? 'delta--up' : 'delta--down'}`}>
      {up ? '▲' : '▼'} {pct === null ? 'new' : `${pct}%`}
    </span>
  );
}

const WEEK_ROWS: [keyof WeekRow, string][] = [
  ['published', 'Pieces published'],
  ['drafts', 'Drafts filed'],
  ['readers', 'New letter readers'],
  ['mail', 'Letters in'],
  ['reads', "Reads on the week's pieces"],
];

function WeekTable({ w }: { w: { this: WeekRow; last: WeekRow } }) {
  return (
    <table className="table dash-week-table">
      <thead>
        <tr>
          <th>Metric</th>
          <th>This week</th>
          <th>Last week</th>
          <th className="ta-r">Change</th>
        </tr>
      </thead>
      <tbody>
        {WEEK_ROWS.map(([k, label]) => (
          <tr key={k}>
            <td data-label="Metric">{label}</td>
            <td data-label="This week">{w.this[k].toLocaleString()}</td>
            <td data-label="Last week">{w.last[k].toLocaleString()}</td>
            <td className="ta-r" data-label="Change">
              <Delta a={w.this[k]} b={w.last[k]} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ACTIONS: Record<string, string> = {
  publish: 'published',
  unpublish: 'pulled from the river',
  piece_create: 'filed',
  piece_edit: 'edited',
  piece_delete: 'deleted',
  section_create: 'opened the section',
  section_change: 'changed the section',
  section_delete: 'closed the section',
  seat_create: 'created a seat for',
  seat_delete: 'removed the seat of',
  seat_change: 'changed the seat of',
  reader_remove: 'removed the reader',
  reader_change: 'changed the reader',
};

function Recent({ rows }: { rows: ActRow[] }) {
  return (
    <ul className="dash-recent-list">
      {rows.map((r, i) => (
        <li key={i}>
          <b>{r.actor}</b> <span>{ACTIONS[r.action] || r.action.replace(/_/g, ' ')}</span>{' '}
          <span className="dash-target">{r.target}</span>
          <span className="dash-when">{fmtWhen(r.at)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ reports */

/* Where the reads came from, named (14). The same bar rail the top pieces use, so a
   source and a piece read as one kind of number. */
function Rank({ items, empty }: { items: LabelRow[]; empty: string }) {
  const on = useRise();
  const max = Math.max(1, ...items.map((i) => i.n));
  if (items.length === 0) return <p className="hint">{empty}</p>;
  return (
    <ol className="dash-bars">
      {items.map((r, i) => (
        <li key={r.label}>
          <span className="dash-rank">{i + 1}</span>
          <span className="dash-bar-body">
            <span className="dash-bar-title">{r.label}</span>
            <span className="dash-bar-track">
              <span
                className="dash-bar-fill"
                style={{ width: on ? `${Math.max(2, (r.n / max) * 100)}%` : '0%', transitionDelay: `${i * 70}ms` }}
              />
            </span>
          </span>
          <span className="dash-bar-val">{r.n.toLocaleString()}</span>
        </li>
      ))}
    </ol>
  );
}

/* Whose byline carries reads (14): pieces filed, reads gathered, the average between. */
function Authors({ items }: { items: LabelRow[] }) {
  if (items.length === 0) return <p className="hint">No bylines on the file yet.</p>;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Byline</th>
          <th className="ta-r">Pieces</th>
          <th className="ta-r">Reads</th>
          <th className="ta-r">Per piece</th>
        </tr>
      </thead>
      <tbody>
        {items.map((a) => (
          <tr key={a.label}>
            <td>{a.label}</td>
            <td className="ta-r">{a.n}</td>
            <td className="ta-r">{(a.reads || 0).toLocaleString()}</td>
            <td className="ta-r">{a.n ? Math.round((a.reads || 0) / a.n).toLocaleString() : 0}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* The work an editor owes (1): filed for review, oldest word first. */
function Reviews({ rows, onOpen }: { rows: ReviewRow[]; onOpen: (id: number) => void }) {
  if (rows.length === 0) return <p className="hint">Nothing is waiting on an editor&apos;s word.</p>;
  return (
    <ul className="dash-reviews">
      {rows.map((r) => (
        <li key={r.id}>
          <button type="button" className="li-btn" title="Opens this piece in the editor so an editor can read it and decide on it." onClick={() => onOpen(r.id)}>
            <span className="dash-bar-title">{r.title}</span>
            <span className="hint">
              {r.author} · {r.kind === 'news' ? 'News' : 'Opinion'} · filed {fmtWhen(r.at)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const REPORTS: [string, string][] = [
  ['pieces', 'Pieces'],
  ['traffic', 'Reads by day'],
  ['sources', 'Sources'],
  ['devices', 'Devices'],
  ['authors', 'Authors'],
  ['beats', 'Beats'],
];

/* A cookie cannot ride on a download link either, so the file is fetched through the
   signed-in origin and handed to the browser as a blob (14). */
async function downloadCsv(kind: string): Promise<boolean> {
  try {
    const res = await deskApi(`/api/analytics/report/${kind}.csv`);
    if (!res.ok) return false;
    const text = await res.text();
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `news247-${kind}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ pane */

export function DashboardPane({
  seated,
  onNew,
  onOpenPiece,
}: {
  seated: boolean;
  onNew?: () => void;
  onOpenPiece?: (id: number) => void;
}) {
  const { toast } = useEdition();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [miss, setMiss] = useState(false);
  const [tick, setTick] = useState(0);
  const [filing, setFiling] = useState('');

  useEffect(() => {
    if (!seated) return;
    let alive = true;
    setMiss(false);
    get<AnalyticsData>('/api/desk/analytics/').then((d) => {
      if (!alive) return;
      if (d) setData(d);
      else setMiss(true);
    });
    return () => {
      alive = false;
    };
  }, [seated, tick]);

  if (!seated || miss) {
    return (
      <div className="note" role="status">
        The dashboard reads the live tables through the desk API, and the API could not be reached. Nothing on this
        page is demonstrated with sample data; sign in and it fills from the site itself.
      </div>
    );
  }
  if (!data) {
    return (
      <div role="status">
        <DeskSkeleton stats={8} rows={5} label="Reading the tables" />
        <p className="hint">Reading the tables…</p>
      </div>
    );
  }

  const t = data.totals;
  const news = data.byKind.find((k) => k.kind === 'news');
  const article = data.byKind.find((k) => k.kind !== 'news');
  const kpis: [string, number, string][] = [
    ['Reads today', t.todayReads, `${t.monthReads.toLocaleString()} in 30 days`],
    ['Live pieces', t.live, 'on the river now'],
    ['In review', t.pending, 'filed, waiting on an editor'],
    ['Total reads', t.reads, 'every piece, live or not'],
    ['On the clock', t.scheduled, `${t.drafts} drafts beside them`],
    ['Letter readers', t.readers, `${t.confirmed} confirmed`],
    ['Open mail', t.mailOpen, 'waiting on the desk'],
    ['Breaking live', t.breaking, `${t.alerts} alerts queued · ${t.trash} in the trash`],
  ];

  const grab = async (kind: string) => {
    if (!seated) return;
    setFiling(kind);
    const ok = await downloadCsv(kind);
    setFiling('');
    toast(ok ? `news247-${kind}.csv is in your downloads.` : 'The desk API refused that report.');
  };

  return (
    <>
      <div className="dash-head">
        <div>
          <h2>The dashboard</h2>
          <p className="sub">
            Every number is read off the live tables the moment this page opens: the river&apos;s output, the reads,
            the letter and the mail, against each other.
          </p>
        </div>
        <div className="actions">
          <button className="btn btn--ghost btn--sm" type="button" title="Reads the live tables again so every number catches up with the site." onClick={() => setTick((n) => n + 1)}>
            Read again
          </button>
          {onNew && (
            <button className="btn btn--go btn--sm" type="button" title="Opens the blank form so you can file a new article." onClick={onNew}>
              New article
            </button>
          )}
        </div>
      </div>

      <div className="dash-grid">
        <div className="dash-kpis">
          {kpis.map(([label, value, note]) => (
            <div className="kpi" key={label}>
              <span className="kpi-label">{label}</span>
              <CountUp value={value} />
              <span className="kpi-note">{note}</span>
            </div>
          ))}
        </div>

        <div className="block dash-block span-4">
          <h3>The last 30 days</h3>
          <Flow days={data.byDay} />
        </div>

        <div className="block dash-block span-2">
          <h3>The two publication lines</h3>
          <Donut
            parts={[
              { label: 'News', n: news ? news.n : 0, cls: 'seg-news' },
              { label: 'Opinion', n: article ? article.n : 0, cls: 'seg-opinion' },
            ]}
          />
          <p className="hint">
            News carries {news ? news.reads.toLocaleString() : 0} reads, Opinion {article ? article.reads.toLocaleString() : 0}.
          </p>
        </div>

        <div className="block dash-block span-3">
          <h3>Most read pieces</h3>
          <TopPieces items={data.topPieces} />
        </div>

        <div className="block dash-block span-3">
          <h3>This week against last</h3>
          <WeekTable w={data.week} />
        </div>

        <div className="block dash-block span-2">
          <h3>Beats</h3>
          <Subjects items={data.bySubject} />
        </div>

        <div className="block dash-block span-4">
          <h3>On the desk just now</h3>
          <Recent rows={data.recent} />
        </div>

        <div className="block dash-block span-2">
          <h3>Traffic sources</h3>
          <Rank
            items={data.bySource}
            empty="No reads logged since the hit table went up. Sources fill as readers arrive."
          />
        </div>

        <div className="block dash-block span-2">
          <h3>Read on</h3>
          <Rank items={data.byDevice} empty="No device split logged yet." />
        </div>

        <div className="block dash-block span-2">
          <h3>Waiting on an editor</h3>
          <Reviews rows={data.reviews} onOpen={(id) => onOpenPiece && onOpenPiece(id)} />
        </div>

        <div className="block dash-block span-4">
          <h3>Author performance</h3>
          <Authors items={data.byAuthor} />
        </div>

        <div className="block dash-block span-2">
          <h3>Reports</h3>
          <p className="hint">The same tables as files. Traffic covers the last 30 days unless the desk asks otherwise.</p>
          <div className="dash-reports">
            {REPORTS.map(([kind, label]) => (
              <button key={kind} type="button" className="btn btn--ghost btn--sm" title={`Downloads the ${label.toLowerCase()} report as a CSV file.`}
                disabled={filing !== ''}
                onClick={() => void grab(kind)}
              >
                {filing === kind ? 'Writing…' : label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
