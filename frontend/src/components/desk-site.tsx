'use client';

import { useCallback, useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { Offline } from './desk-admin';
import { ConfirmButton } from './desk-ask';
import { api } from '@/lib/api';
import { deskUpload, imgSrc } from '@/lib/config';
import { useSession } from '@/lib/session';

/* ------------------------------------------------------------------ shapes */

interface HomeSettings {
  lead_mode: string;
  ticker_on: boolean;
  ticker_text: string;
  river_page: number;
  most_read_on: boolean;
  most_read_count: number;
  in_brief_on: boolean;
  in_brief_count: number;
  aside_on: boolean;
  aside_week: number;
  shelf_count: number;
  letter_days: number;
}

interface SlotPiece {
  id: number;
  title: string;
  slug: string;
  kind: string;
  author: string;
  published: boolean;
  tags: string[];
}

interface Slot {
  id: number;
  band: string;
  order: number;
  note: string;
  piece: SlotPiece;
}

interface Candidate {
  id: number;
  title: string;
  slug: string;
  kind: string;
  author: string;
  published_at: string | null;
  rank: number;
}

interface HomePayload {
  settings: HomeSettings;
  slots: Slot[];
  bands: { id: string; label: string }[];
  candidates: Candidate[];
}

interface TagRow {
  id: number | null;
  name: string;
  slug: string;
  on: boolean;
  merge_into: string;
  note: string;
  pieces: number;
}

interface TagsPayload {
  tags: TagRow[];
  unregistered: TagRow[];
}

interface Columnist {
  id: number;
  name: string;
  slug: string;
  role: string;
  bio: string;
  bio_ne: string;
  photo: string;
  credit: string;
  beats: string[];
  email: string;
  on: boolean;
  pieces: number;
}

interface MenuRow {
  id: number;
  label: string;
  label_ne: string;
  href: string;
  place: string;
  order: number;
  on: boolean;
}

interface MenuPayload {
  items: MenuRow[];
  places: { id: string; label: string }[];
  roles: { id: string; label: string }[];
  sections: { key: string; label: string }[];
}

/* The settings the desk types a number into, and the ranges the API answers back on. */
type NumKey = 'river_page' | 'most_read_count' | 'in_brief_count' | 'aside_week' | 'shelf_count' | 'letter_days';

const LEAD_RULES: [string, string, string][] = [
  ['rank', "The desk's own ranking", 'The top of the river leads. Nothing is chosen by hand.'],
  ['pinned', 'A piece the desk pins', 'The first pin in the lead slot opens the page, then the next.'],
  ['breaking', 'The newest breaking piece', 'Whatever carries the breaking mark stands at the top.'],
];

/* ------------------------------------------------------------- front page */

export function HomepagePane({ seated }: { seated: boolean }) {
  const { toast } = useEdition();
  const { noteGate } = useSession();
  const [settings, setSettings] = useState<HomeSettings | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [bands, setBands] = useState<{ id: string; label: string }[]>([]);
  const [pieces, setPieces] = useState<Candidate[]>([]);
  const [pin, setPin] = useState({ band: 'lead', piece: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!seated) return;
    try {
      const next = await api<HomePayload>('desk/homepage/');
      setSettings(next.settings);
      setSlots(next.slots);
      setBands(next.bands);
      setPieces(next.candidates);
      setBad(null);
    } catch (err) {
      if (!noteGate(err)) setBad((err as Error).message);
    }
  }, [noteGate, seated]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!seated) return <Offline />;
  if (!settings) {
    return (
      <>
        <h2>Front page</h2>
        <p className="sub">
          The arrangement the river reads on every request: what opens the page, which bands run and how deep, and what
          sits in each slot by the desk's choice rather than by rule.
        </p>
        {bad ? (
          <p className="note" role="status">{bad}</p>
        ) : (
          <div className="skeleton"><i /><i /><i /></div>
        )}
      </>
    );
  }

  const up = (patch: Partial<HomeSettings>) => setSettings({ ...settings, ...patch });
  const digits = (value: string, fallback: number) => (/^\d+$/.test(value) ? Number(value) : fallback);

  const save = async () => {
    setBusy(true);
    try {
      const next = await api<HomePayload>('desk/homepage/', { method: 'PUT', body: settings });
      setSettings(next.settings);
      setSlots(next.slots);
      toast('The front page is arranged as saved.');
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended. Sign in again to save.');
    } finally {
      setBusy(false);
    }
  };

  const addPin = async () => {
    if (!pin.piece) {
      toast('Pick the piece to pin first.');
      return;
    }
    const depth = slots.filter((s) => s.band === pin.band).length;
    try {
      const row = await api<Slot>('desk/homepage/slots/', {
        method: 'POST',
        body: { band: pin.band, piece: Number(pin.piece), order: (depth + 1) * 10, note: pin.note },
      });
      setSlots([...slots, row].sort((a, b) => a.band.localeCompare(b.band) || a.order - b.order));
      setPin({ ...pin, piece: '', note: '' });
      toast('Pinned. The page reads it on the next request.');
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  const dropPin = async (row: Slot) => {
    try {
      await api(`desk/homepage/slots/${row.id}/`, { method: 'DELETE' });
      setSlots(slots.filter((s) => s.id !== row.id));
      toast('Taken off the slot.');
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  const move = async (row: Slot, dir: -1 | 1) => {
    const line = slots.filter((s) => s.band === row.band).sort((a, b) => a.order - b.order);
    const at = line.findIndex((s) => s.id === row.id);
    const other = line[at + dir];
    if (!other) return;
    const swap = at === 0 ? [row, other] : [other, row];
    const orders = [swap[1].order, swap[0].order];
    try {
      const out = await Promise.all(
        swap.map((s, i) => api<Slot>(`desk/homepage/slots/${s.id}/`, { method: 'PATCH', body: { order: orders[i] } }))
      );
      setSlots(slots.map((s) => out.find((o) => o.id === s.id) || s));
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  const num = (name: NumKey, label: string, hint: string, low: number, high: number) => (
    <label className="home-num">
      <span>{label}</span>
      <input
        className="input"
        type="number"
        min={low}
        max={high}
        value={String(settings[name])}
        onChange={(e) => up({ [name]: digits(e.target.value, settings[name]) } as Partial<HomeSettings>)}
      />
      <em>{hint}</em>
    </label>
  );

  const hold = (name: keyof HomeSettings, label: string, hint: string) => (
    <label className="switch-row">
      <input className="switch" type="checkbox" checked={Boolean(settings[name])} onChange={(e) => up({ [name]: e.target.checked } as Partial<HomeSettings>)} />
      <span>
        <strong>{label}</strong>
        <br />
        <span className="hint">{hint}</span>
      </span>
    </label>
  );

  return (
    <>
      <h2>Front page</h2>
      <p className="sub">
        The arrangement the river reads on every request: what opens the page, which bands run and how deep, and what
        sits in each slot by the desk's choice rather than by rule. Nothing here edits a piece, and nothing needs a
        deploy.
      </p>

      {bad && (
        <p className="note" role="status">
          {bad}
        </p>
      )}

      <h3>What opens the page</h3>
      <div className="home-rules">
        {LEAD_RULES.map(([id, label, hint]) => (
          <button key={id} type="button" className={`home-rule${settings.lead_mode === id ? ' is-on' : ''}`} title="Sets what opens the front page; it goes live when the arrangement is saved." aria-pressed={settings.lead_mode === id} onClick={() => up({ lead_mode: id })}>
            <strong>{label}</strong>
            <em>{hint}</em>
          </button>
        ))}
      </div>

      <h3>Pinned slots</h3>
      <div className="home-pinbar">
        <select className="select" value={pin.band} onChange={(e) => setPin({ ...pin, band: e.target.value })} aria-label="Which slot">
          {bands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        <select className="select" value={pin.piece} onChange={(e) => setPin({ ...pin, piece: e.target.value })} aria-label="Which piece">
          <option value="">Choose a published piece</option>
          {pieces.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <input
          className="input"
          value={pin.note}
          maxLength={160}
          placeholder="Why it sits there"
          aria-label="Why this piece is pinned"
          onChange={(e) => setPin({ ...pin, note: e.target.value })}
        />
        <ConfirmButton
          question="Pin the chosen piece in this slot?"
          detail="The slot takes the piece and the reason you wrote, and the page reads it on the next request."
          className="btn btn--sm"
          title="Pins the chosen piece in the slot picked above, with the reason you wrote."
          onConfirm={() => addPin()}
        >
          Pin it
        </ConfirmButton>
      </div>

      {slots.length === 0 ? (
        <p className="note">Nothing is pinned. Every band runs on its own rule.</p>
      ) : (
        <table className="table table--stack" data-list="pins">
          <thead>
            <tr>
              <th>Slot</th>
              <th>Piece</th>
              <th>By</th>
              <th>Why</th>
              <th className="ta-r">Desk</th>
            </tr>
          </thead>
          <tbody>
            {slots.map((s) => (
              <tr key={s.id}>
                <td>{bands.find((b) => b.id === s.band)?.label || s.band}</td>
                <td>
                  <a href={`/article/${s.piece.slug}`} target="_blank" rel="noreferrer">
                    {s.piece.title}
                  </a>
                </td>
                <td>{s.piece.author}</td>
                <td>{s.note || 'No reason recorded.'}</td>
                <td className="ta-r">
                  <span className="desk-rowbtns">
                    <ConfirmButton
                      question="Move this pin one place up its band?"
                      detail="It trades places with the pin above it and the order is written at once."
                      className="btn btn--ghost btn--sm"
                      title="Move it up"
                      onConfirm={() => move(s, -1)}
                    >
                      Up
                    </ConfirmButton>
                    <ConfirmButton
                      question="Move this pin one place down its band?"
                      detail="It trades places with the pin below it and the order is written at once."
                      className="btn btn--ghost btn--sm"
                      title="Move it down"
                      onConfirm={() => move(s, 1)}
                    >
                      Down
                    </ConfirmButton>
                    <ConfirmButton
                      question="Take this pin off the slot?"
                      detail="The piece itself is untouched, only the pin goes."
                      className="btn btn--ghost btn--sm"
                      title="Takes this pin off the slot; the piece itself is kept."
                      onConfirm={() => dropPin(s)}
                    >
                      Take off
                    </ConfirmButton>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>The running line</h3>
      <div className="desk-flags">
        {hold('ticker_on', 'Ticker above the river', 'Off means the page opens straight on the lead, as it does today.')}
      </div>
      <input
        className="input"
        value={settings.ticker_text}
        maxLength={240}
        placeholder="One line the desk wants running across the top"
        aria-label="The ticker line"
        onChange={(e) => up({ ticker_text: e.target.value })}
      />

      <h3>Bands and the river</h3>
      <div className="desk-flags">
        {hold('most_read_on', 'Most read', 'Ranked off the read counter on the pieces themselves.')}
        {hold('in_brief_on', 'In brief', 'The short news list under the bands.')}
        {hold('aside_on', 'Side column', 'Opinion this week and the archive shelf.')}
      </div>
      <div className="home-nums">
        {num('most_read_count', 'Most read runs to', 'Entries in the band.', 1, 12)}
        {num('in_brief_count', 'In brief runs to', 'Entries in the band.', 1, 12)}
        {num('aside_week', 'Opinion this week', 'Entries in the side column.', 1, 12)}
        {num('shelf_count', 'Archive shelf', 'Entries in the side column.', 1, 12)}
        {num('river_page', 'River page', 'Pieces loaded before the next step.', 1, 40)}
        {num('letter_days', 'Letter window', 'Days a send reaches back.', 1, 90)}
      </div>

      <p className="home-save">
        <ConfirmButton
          question="Save the arrangement and write it to the live page?"
          detail="Every switch and number here goes live on the next request."
          className="btn"
          title="Saves the front-page arrangement you have made here."
          disabled={busy}
          onConfirm={() => save()}
        >
          {busy ? 'Saving' : 'Save the arrangement'}
        </ConfirmButton>
        <em>Every switch here writes to the live page.</em>
      </p>
    </>
  );
}

/* ---------------------------------------------------------------- taxonomy */

export function TaxonomyPane({ seated, owner }: { seated: boolean; owner: boolean }) {
  const [door, setDoor] = useState<'topics' | 'bylines' | 'menu'>('topics');
  if (!seated) return <Offline />;
  const doors: [typeof door, string, boolean?][] = [
    ['topics', 'Topics'],
    ['bylines', 'Bylines'],
    ['menu', 'Menu', !owner],
  ];
  return (
    <>
      <h2>Topics and bylines</h2>
      <p className="sub">
        The marks a piece can wear, the names that carry a page of their own, and the doors the reader sees in the menu.
        All three are what the site reads, so a change here is on the page rather than in a deploy.
      </p>
      <div className="audit-chips" role="group" aria-label="Which list to work on">
        {doors.map(([id, label, off]) => (
          <button
            key={id}
            type="button"
            disabled={!!off}
            className={`tag${door === id ? ' is-on' : ''}`}
            title={off ? 'Only an Owner or Super Admin edits the reader menu. Your role sees the door greyed out.' : `Opens the ${label} list below so you can work on it.`}
            aria-pressed={door === id}
            onClick={() => setDoor(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {door === 'topics' && <TagDesk />}
      {door === 'bylines' && <BylineDesk />}
      {door === 'menu' && owner && <MenuDesk />}
    </>
  );
}

function TagDesk() {
  const { toast } = useEdition();
  const { noteGate } = useSession();
  const [rows, setRows] = useState<TagRow[]>([]);
  const [loose, setLoose] = useState<TagRow[]>([]);
  const [fresh, setFresh] = useState('');
  const [bad, setBad] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api<TagsPayload>('desk/tags/');
      setRows(next.tags);
      setLoose(next.unregistered);
      setBad(null);
    } catch (err) {
      if (!noteGate(err)) setBad((err as Error).message);
    }
  }, [noteGate]);

  useEffect(() => {
    void load();
  }, [load]);

  const write = async (id: number | null, body: Record<string, unknown>, said: string) => {
    try {
      if (id === null) await api('desk/tags/', { method: 'POST', body });
      else await api(`desk/tags/${id}/`, { method: 'PATCH', body });
      await load();
      toast(said);
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  const add = async () => {
    if (!fresh.trim()) return;
    await write(null, { name: fresh.trim() }, `${fresh.trim()} is on the register.`);
    setFresh('');
  };

  const drop = async (row: TagRow) => {
    try {
      await api(`desk/tags/${row.id}/`, { method: 'DELETE' });
      setRows(rows.filter((o) => o.id !== row.id));
      toast(`${row.name} is off the register. Pieces keep the mark they were filed with.`);
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  return (
    <>
      {bad && (
        <p className="note" role="status">
          {bad}
        </p>
      )}
      {loose.length > 0 && (
        <p className="note">
          {loose.length} mark{loose.length === 1 ? '' : 's'} a published piece wears is not on the register:{' '}
          {loose.map((t) => t.name).join(', ')}. A misspelling stays a separate topic until it is folded in.
        </p>
      )}
      <table className="table table--stack" data-list="tags">
        <thead>
          <tr>
            <th>Topic</th>
            <th>Address</th>
            <th>Published pieces</th>
            <th>On the topic pages</th>
            <th>Folded into</th>
            <th>Note</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id}>
              <td>
                <input
                  className="input"
                  value={t.name}
                  maxLength={60}
                  aria-label={`Name of ${t.name}`}
                  onChange={(e) => setRows(rows.map((o) => (o.id === t.id ? { ...o, name: e.target.value } : o)))}
                  onBlur={(e) => e.target.value.trim() !== t.name && void write(t.id, { name: e.target.value }, `${e.target.value.trim()} is renamed, and every piece wearing it follows.`)}
                />
              </td>
              <td>
                <code>/{t.slug}</code>
              </td>
              <td>{t.pieces}</td>
              <td>
                <input className="switch" type="checkbox" checked={t.on} onChange={(e) => void write(t.id, { on: e.target.checked }, e.target.checked ? `${t.name} is back on the topic pages.` : `${t.name} is held back.`)} />
              </td>
              <td>
                <select className="select" value={t.merge_into} onChange={(e) => void write(t.id, { merge_into: e.target.value }, e.target.value ? `${t.name} now folds into ${e.target.value}.` : `${t.name} stands on its own again.`)}>
                  <option value="">Stands alone</option>
                  {rows.filter((o) => o.id !== t.id).map((o) => (
                    <option key={o.id} value={o.name}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input
                  className="input"
                  value={t.note}
                  maxLength={200}
                  placeholder="What this topic covers"
                  aria-label={`Note for ${t.name}`}
                  onBlur={(e) => e.target.value !== t.note && void write(t.id, { note: e.target.value }, 'Note saved.')}
                  onChange={(e) => setRows(rows.map((o) => (o.id === t.id ? { ...o, note: e.target.value } : o)))}
                />
              </td>
              <td className="ta-r">
                <span className="desk-rowbtns">
                  {t.merge_into && (
                    <ConfirmButton
                      question={`Let ${t.name} stand on its own again?`}
                      detail={`It stops folding into ${t.merge_into} and its own page leads again.`}
                      className="btn btn--ghost btn--sm"
                      title="Lets this topic stand on its own again instead of folding into another."
                      onConfirm={() => write(t.id, { merge_into: '' }, `${t.name} stands on its own again.`)}
                    >
                      Unfold
                    </ConfirmButton>
                  )}
                  <ConfirmButton
                    question={`Remove ${t.name} from the register?`}
                    detail="Pieces keep the mark they were filed with."
                    className="btn btn--ghost btn--sm"
                    title="Removes this topic from the register; the pieces wearing it keep the mark."
                    onConfirm={() => drop(t)}
                  >
                    Remove
                  </ConfirmButton>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="home-pinbar">
        <input
          className="input"
          value={fresh}
          maxLength={60}
          placeholder="A new topic, as it should print"
          aria-label="New topic name"
          onChange={(e) => setFresh(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
        <ConfirmButton
          question="Put the new topic on the register?"
          detail="It goes on the register under the name typed above."
          className="btn btn--sm"
          title="Registers the new topic typed above so pieces can wear it."
          onConfirm={() => add()}
        >
          Add a topic
        </ConfirmButton>
      </p>
    </>
  );
}

function BylineDesk() {
  const { toast } = useEdition();
  const { noteGate } = useSession();
  const [rows, setRows] = useState<Columnist[]>([]);
  const [roles, setRoles] = useState<{ id: string; label: string }[]>([]);
  const [open, setOpen] = useState<Columnist | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [fresh, setFresh] = useState('');
  const [bad, setBad] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api<{ columnists: Columnist[] }>('desk/columnists/');
      setRows(next.columnists);
      setBad(null);
    } catch (err) {
      if (!noteGate(err)) setBad((err as Error).message);
    }
  }, [noteGate]);

  useEffect(() => {
    void load();
    void api<MenuPayload>('desk/menu/')
      .then((d) => setRoles(d.roles))
      .catch(() => setRoles([]));
  }, [load]);

  const up = (patch: Partial<Columnist>) => open && setOpen({ ...open, ...patch });

  const save = async () => {
    if (!open) return;
    const body = {
      name: open.name, role: open.role, bio: open.bio, bio_ne: open.bio_ne, photo: open.photo,
      credit: open.credit, beats: open.beats, email: open.email, on: open.on,
    };
    try {
      const row = open.id
        ? await api<Columnist>(`desk/columnists/${open.id}/`, { method: 'PATCH', body })
        : await api<Columnist>('desk/columnists/', { method: 'POST', body });
      setRows((list) => (list.some((r) => r.id === row.id) ? list.map((r) => (r.id === row.id ? row : r)) : [...list, row]));
      setOpen(null);
      toast(`${row.name} is on the byline list.`);
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  const drop = async (row: Columnist) => {
    try {
      await api(`desk/columnists/${row.id}/`, { method: 'DELETE' });
      setRows(rows.filter((r) => r.id !== row.id));
      toast(`${row.name} is off the list. Their pieces keep the byline.`);
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  return (
    <>
      {bad && (
        <p className="note" role="status">
          {bad}
        </p>
      )}
      <table className="table table--stack" data-list="bylines">
        <thead>
          <tr>
            <th>Byline</th>
            <th>Address</th>
            <th>Kind</th>
            <th>Pieces run</th>
            <th>On the site</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td>
                <code>/author/{r.slug}</code>
              </td>
              <td>{roles.find((o) => o.id === r.role)?.label || r.role}</td>
              <td>{r.pieces}</td>
              <td>{r.on ? 'Open' : 'Held back'}</td>
              <td className="ta-r">
                <span className="desk-rowbtns">
                  <button type="button" className="btn btn--ghost btn--sm" title="Opens this byline so you can edit the name, kind, bio and picture." onClick={() => setOpen({ ...r })}>
                    Profile
                  </button>
                  <ConfirmButton
                    question={`Remove ${r.name} from the byline list?`}
                    detail="Their pieces keep the byline."
                    className="btn btn--ghost btn--sm"
                    title="Removes this byline from the list; the pieces already carrying it keep the name."
                    onConfirm={() => drop(r)}
                  >
                    Remove
                  </ConfirmButton>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="home-pinbar">
        <input
          className="input"
          value={fresh}
          maxLength={80}
          placeholder="A new byline, exactly as it prints on a piece"
          aria-label="New byline name"
          onChange={(e) => setFresh(e.target.value)}
        />
        <button type="button" className="btn btn--sm" title="Opens a profile for the new byline named above, ready to fill in and add."
          onClick={() => {
            if (!fresh.trim()) {
              toast('A byline needs the name first.');
              return;
            }
            setOpen({ id: 0, name: fresh.trim(), slug: '', role: 'staff', bio: '', bio_ne: '', photo: '', credit: '', beats: [], email: '', on: true, pieces: 0 });
            setFresh('');
          }}
        >
          Add a byline
        </button>
      </p>

      {open && (
        <div className="desk-card home-sheet">
          <h3>{open.id ? open.name : 'New byline'}</h3>
          <div className="home-nums">
            <label className="home-num">
              <span>Name</span>
              <input className="input" value={open.name} maxLength={80} onChange={(e) => up({ name: e.target.value })} />
              <em>It has to match the byline typed on the piece.</em>
            </label>
            <label className="home-num">
              <span>Kind</span>
              <select className="select" value={open.role} onChange={(e) => up({ role: e.target.value })}>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              <em>How the site introduces them.</em>
            </label>
            <label className="home-num">
              <span>Email</span>
              <input className="input" value={open.email} maxLength={120} onChange={(e) => up({ email: e.target.value })} />
              <em>Optional. Shown as the contact on their page.</em>
            </label>
            <label className="home-num">
              <span>Photo</span>
              {open.photo && imgSrc(open.photo) && (
                <span className="author-disc author-line--page" style={{ display: 'inline-flex', marginBottom: 6 }}>
                  <img src={imgSrc(open.photo) || ''} alt={open.name} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                </span>
              )}
              <input className="input" value={open.photo} maxLength={200} placeholder="/img/name.jpg" onChange={(e) => up({ photo: e.target.value })} />
              <input
                type="file"
                accept="image/*"
                disabled={photoBusy}
                aria-label="Upload an author photo"
                onChange={async (e) => {
                  const file = e.target.files && e.target.files[0];
                  e.target.value = '';
                  if (!file) return;
                  setPhotoBusy(true);
                  try {
                    const filed = await deskUpload(file);
                    up({ photo: filed.url });
                    toast('Photo uploaded. Save the profile to put it on the site.');
                  } catch (err) {
                    toast(err instanceof Error ? err.message : 'The photo could not be uploaded.');
                  } finally {
                    setPhotoBusy(false);
                  }
                }}
              />
              <em>{photoBusy ? 'Uploading the photo...' : 'Upload a photo or paste an address. It prints above the name on opinion cards and the reading page. Save the profile after choosing it.'}</em>
            </label>
            <label className="home-num">
              <span>Photo credit</span>
              <input className="input" value={open.credit} maxLength={200} onChange={(e) => up({ credit: e.target.value })} />
              <em>Printed under the picture.</em>
            </label>
            <label className="home-num">
              <span>Beats</span>
              <input
                className="input"
                value={open.beats.join(', ')}
                placeholder="Politics, Energy"
                onChange={(e) => up({ beats: e.target.value.split(',').map((b) => b.trim()).filter(Boolean).slice(0, 12) })}
              />
              <em>The topics their page leads with.</em>
            </label>
          </div>
          <label className="home-bio">
            <span>Bio</span>
            <textarea className="input" rows={3} value={open.bio} maxLength={2000} onChange={(e) => up({ bio: e.target.value })} />
          </label>
          <label className="home-bio">
            <span>Bio in Nepali</span>
            <textarea className="input" rows={2} value={open.bio_ne} maxLength={2000} onChange={(e) => up({ bio_ne: e.target.value })} />
          </label>
          <div className="desk-flags">
            <label className="switch-row">
              <input className="switch" type="checkbox" checked={open.on} onChange={(e) => up({ on: e.target.checked })} />
              <span>
                <strong>On the site</strong>
                <br />
                <span className="hint">Held back means the byline prints but links to nothing.</span>
              </span>
            </label>
          </div>
          <p className="home-save">
            <ConfirmButton
              question={open.id ? `Save the changes to ${open.name}'s profile?` : `Add ${open.name.trim() || 'this byline'} to the byline list?`}
              detail={open.id ? 'The name, kind, bio and picture seen here go to the site at once.' : 'It joins the byline list under the name typed above.'}
              className="btn"
              title={open.id ? 'Saves this byline profile to the site.' : 'Adds the new byline to the list.'}
              onConfirm={() => save()}
            >
              {open.id ? 'Save the profile' : 'Add the byline'}
            </ConfirmButton>
            <button type="button" className="btn btn--ghost" title="Closes this profile without saving anything." onClick={() => setOpen(null)}>
              Close
            </button>
          </p>
        </div>
      )}
    </>
  );
}

function MenuDesk() {
  const { toast } = useEdition();
  const { noteGate } = useSession();
  const [rows, setRows] = useState<MenuRow[]>([]);
  const [places, setPlaces] = useState<{ id: string; label: string }[]>([]);
  const [sections, setSections] = useState<{ key: string; label: string }[]>([]);
  const [draft, setDraft] = useState({ label: '', href: '', place: 'main' });
  const [bad, setBad] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api<MenuPayload>('desk/menu/');
      setRows(next.items);
      setPlaces(next.places);
      setSections(next.sections);
      setBad(null);
    } catch (err) {
      if (!noteGate(err)) setBad((err as Error).message);
    }
  }, [noteGate]);

  useEffect(() => {
    void load();
  }, [load]);

  const write = async (id: number, body: Record<string, unknown>, said: string) => {
    try {
      const row = await api<MenuRow>(`desk/menu/${id}/`, { method: 'PATCH', body });
      setRows(rows.map((r) => (r.id === id ? row : r)));
      toast(said);
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  const add = async () => {
    if (!draft.label.trim() || !draft.href.trim()) {
      toast('A menu door needs a label and an address before it can open.');
      return;
    }
    try {
      const row = await api<MenuRow>('desk/menu/', { method: 'POST', body: { ...draft, order: (rows.filter((r) => r.place === draft.place).length + 1) * 10 } });
      setRows([...rows, row]);
      setDraft({ label: '', href: '', place: draft.place });
      toast(`${row.label} is on the ${places.find((p) => p.id === row.place)?.label || row.place}.`);
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  const drop = async (row: MenuRow) => {
    try {
      await api(`desk/menu/${row.id}/`, { method: 'DELETE' });
      setRows(rows.filter((r) => r.id !== row.id));
      toast(`${row.label} is off the menu.`);
    } catch (err) {
      toast(!noteGate(err) ? (err as Error).message : 'Your session ended.');
    }
  };

  return (
    <>
      {bad && (
        <p className="note" role="status">
          {bad}
        </p>
      )}
      <table className="table table--stack" data-list="menu">
        <thead>
          <tr>
            <th>Label</th>
            <th>Nepali</th>
            <th>Address</th>
            <th>Where</th>
            <th>Order</th>
            <th>Shown</th>
            <th className="ta-r">Desk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.label}</td>
              <td>{r.label_ne || 'Not set'}</td>
              <td>
                <code>{r.href}</code>
              </td>
              <td>
                <select className="select" value={r.place} onChange={(e) => void write(r.id, { place: e.target.value }, `${r.label} moved to the ${e.target.value}.`)}>
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input
                  className="input home-order"
                  type="number"
                  min={1}
                  max={99}
                  value={r.order}
                  aria-label={`Order of ${r.label}`}
                  onBlur={(e) => Number(e.target.value) !== r.order && void write(r.id, { order: Number(e.target.value) }, 'The menu is re-ordered.')}
                  onChange={(e) => setRows(rows.map((o) => (o.id === r.id ? { ...o, order: Number(e.target.value) } : o)))}
                />
              </td>
              <td>
                <input className="switch" type="checkbox" checked={r.on} onChange={(e) => void write(r.id, { on: e.target.checked }, e.target.checked ? `${r.label} is back on the menu.` : `${r.label} is off the menu.`)} />
              </td>
              <td className="ta-r">
                <ConfirmButton
                  question={`Take ${r.label} off the menu?`}
                  detail="Only the menu door goes; nothing else is touched."
                  className="btn btn--ghost btn--sm"
                  title="Takes this door off the menu; the page it led to stays where it is."
                  onConfirm={() => drop(r)}
                >
                  Remove
                </ConfirmButton>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="home-pinbar">
        <input className="input" value={draft.label} maxLength={60} placeholder="Label" aria-label="New menu label" onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
        <input
          className="input"
          value={draft.href}
          maxLength={160}
          placeholder="/address"
          list="menu-sections"
          aria-label="New menu address"
          onChange={(e) => setDraft({ ...draft, href: e.target.value })}
        />
        <datalist id="menu-sections">
          <option value="/opinions" />
          <option value="/stories" />
          <option value="/archive" />
          <option value="/about" />
          <option value="/contact" />
          {sections.map((s) => (
            <option key={s.key} value={`/?filter=${encodeURIComponent(s.key)}`} label={s.label} />
          ))}
        </datalist>
        <select className="select" value={draft.place} onChange={(e) => setDraft({ ...draft, place: e.target.value })} aria-label="Where the door goes">
          {places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <ConfirmButton
          question="Add this door to the menu?"
          detail="It goes on the menu at the place picked above, at the end of its line."
          className="btn btn--sm"
          title="Adds the label and address typed above as a door on the menu."
          onConfirm={() => add()}
        >
          Add the door
        </ConfirmButton>
      </div>
    </>
  );
}
