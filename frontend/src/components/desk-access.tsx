'use client';

/* The roster, ported from the console this desk was built to match: who holds a
   seat, at which role, and which of the desk's screens that seat actually opens.
   Every verb here takes a door away from a person or hands one back, so nothing
   fires on the click that asks. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmButton } from './desk-ask';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ago } from '@/lib/time';
import { Catalogue, Role, Seat } from '@/lib/types';

type Band = { kind: 'ok' | 'bad'; text: string } | null;
type State = 'default' | 'allow' | 'deny';

const CYCLE: Record<State, State> = { default: 'allow', allow: 'deny', deny: 'default' };

export const ROLE_LABEL: Record<string, string> = {
  owner: 'Super admin',
  superadmin: 'Administrator',
  editor: 'Editor',
  reporter: 'Reporter / author',
  contributor: 'Contributor',
  admanager: 'Ad manager',
  opinion: 'Opinion editor',
  news: 'News editor',
};

export const ROLE_NOTES: Record<string, string> = {
  owner: 'Above every other role. Publishes and features on Opinion and News, and holds every power over staff accounts: view, edit details and roles, reduce permissions, suspend at once, delete permanently, override an Administrator, revoke an Administrator\'s access, and restore access.',
  superadmin: 'Creates and manages staff seats below Administrator (Opinion editor, News editor, Reporter) and checks site numbers and the activity log. Never publishes or features: articles belong to Opinion Editors and news to News Editors (and the Super admin).',
  opinion: 'Publishes and features opinion articles, manages labels, subjects, Opinion top placement and alerts. Cannot publish news.',
  news: 'Publishes and schedules news items, tags and sub-sections. Cannot publish or feature opinion articles.',
  reporter: 'Files news drafts under their own byline only. An editor or the Super admin approves and publishes.',
  contributor: 'Drafts only; cannot publish or feature. Not offered for new seats.',
  editor: 'Works both content lines and approves what reporters file (earlier seat type, kept for existing holders).',
  admanager: 'Opens the ad slots and nothing else (earlier seat type, kept for existing holders).',
};

const GUIDE_ROLES = ['owner', 'superadmin', 'opinion', 'news', 'reporter'];
const OWNER_ROLES: Role[] = ['owner', 'superadmin', 'opinion', 'news', 'reporter'];
const SUPERADMIN_ROLES: Role[] = ['opinion', 'news', 'reporter'];

function isManagerRole(role: string | undefined): boolean {
  return role === 'owner' || role === 'superadmin';
}

function canReachRow(callerRole: string | undefined, targetRole: string): boolean {
  if (callerRole === 'owner') return true;
  if (callerRole === 'superadmin') return targetRole !== 'owner' && targetRole !== 'superadmin';
  return false;
}

/* A legacy row still on Contributor (or Editor) shows its own value selected, and
   picking anything else moves it off for good because that value is not in `base`. */
function roleOptionsFor(callerRole: string | undefined, current?: string): string[] {
  const base: string[] = callerRole === 'owner' ? OWNER_ROLES : SUPERADMIN_ROLES;
  return current && base.indexOf(current) === -1 ? [current, ...base] : base;
}

/* One door, one key: the roster screen is the Seats row of the desk's own
   catalogue, and the server insists on it for every write below. */
const GATE = 'editors';

/** What each area of the desk is for, said before anybody ticks a box. */
const GROUP_BLURBS: Record<string, string> = {
  dashboard: 'Numbers about how the publication is doing.',
  news: 'The writing line: compose, schedule, the library and what ran.',
  sections: 'The section table the front page reads.',
  mail: 'The letters readers send and the answers they get.',
  ads: 'The ad board: which slot holds what, and in which state.',
  audience: 'Who reads, and the alerts the desk files about them.',
  admin: 'Seats themselves, and the record of what staff did.',
};

const SEAT_STATES = [
  { id: 'all', label: 'Every seat', tip: 'Shows every seat on the publication, whatever its state.' },
  { id: 'enabled', label: 'Active', tip: 'Shows only the seats that can still sign in.' },
  { id: 'revoked', label: 'Ended', tip: 'Shows only the seats that have been ended.' },
  { id: 'unenrolled', label: 'No authenticator yet', tip: 'Shows only the seats that have not set up an authenticator.' },
];

/**
 * A password a seat can be read over the phone: no look-alike characters, no
 * punctuation a chat app eats, and long enough to pass the platform's own checks
 * without being a string the person will never type again.
 */
function issuedPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(14);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let index = 0; index < bytes.length; index += 1) {
    out += alphabet[bytes[index] % alphabet.length];
  }
  return out;
}

/** The screens the chosen role opens on its own, before anyone ticks a box. */
export function roleKeys(catalogue: Catalogue | null, role: string): string[] {
  return (catalogue?.permissions ?? [])
    .filter((entry) => (entry.roles as string[]).includes(role))
    .map((entry) => entry.key);
}

/* ------------------------------------------------------------------- pane */

export function AccessPane({ seated }: { seated: boolean }) {
  const { can, isOwner, session, noteGate } = useSession();
  const callerRole = session?.role;
  const [seats, setSeats] = useState<Seat[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [q, setQ] = useState('');
  const [state, setState] = useState('all');
  const [band, setBand] = useState<Band>(null);
  const [busy, setBusy] = useState(false);
  const [granting, setGranting] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  /* The search box answers every keystroke, so three requests for one word can
     land in any order, and the one that arrives last is not the one that was
     typed last. Each call takes a number and only the newest may paint the roster. */
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = seq.current + 1;
    seq.current = mine;
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (state !== 'all') params.set('status', state);
    const tail = params.toString();
    try {
      const data = await api<{ results: Seat[]; counts?: Record<string, number> }>(
        `admin/staff/${tail ? `?${tail}` : ''}`,
      );
      if (seq.current !== mine) return;
      setSeats(data.results);
      setCounts(data.counts || null);
    } catch (err) {
      if (seq.current !== mine) return;
      if (!noteGate(err)) setBand({ kind: 'bad', text: (err as Error).message });
    }
  }, [q, state, noteGate]);

  useEffect(() => {
    if (!seated) return;
    load();
  }, [seated, load]);

  useEffect(() => {
    if (!seated) return;
    api<Catalogue>('admin/permissions/')
      .then(setCatalogue)
      .catch((err) => { if (!noteGate(err)) setBand({ kind: 'bad', text: (err as Error).message }); });
  }, [seated, noteGate]);

  const labelOf = useCallback(
    (key: string) => catalogue?.permissions.find((entry) => entry.key === key)?.label || key,
    [catalogue],
  );

  const seat = picked ? (seats || []).find((row) => row.username === picked) || null : null;

  if (!seated) {
    return <p className="hint">Sign in to read who holds a seat.</p>;
  }

  if (picked) {
    return (
      <SeatDesk
        username={picked}
        catalogue={catalogue}
        labelOf={labelOf}
        isOwner={isOwner}
        callerRole={callerRole}
        mine={picked === session?.user.username}
        onChanged={load}
        onBack={() => setPicked(null)}
      />
    );
  }

  return (
    <>
      <div className="daccess-head">
        <p className="hint">
          Who may open this desk, at which role, and which screens each seat actually reaches. A seat
          is created here rather than in the reader sign-up, so the person never needs a member
          account first.
        </p>
        {can(GATE) && (
          <button type="button" className="btn btn--sm" title="Opens the form for giving a person a seat, and closes it again." onClick={() => setGranting(!granting)}>
            {granting ? 'Close' : 'Grant a seat'}
          </button>
        )}
      </div>

      {granting && (
        <GrantForm
          busy={busy}
          catalogue={catalogue}
          labelOf={labelOf}
          setBusy={setBusy}
          onDone={async (text) => {
            setGranting(false);
            setBand({ kind: 'ok', text });
            await load();
          }}
          onError={(err) => setBand({ kind: 'bad', text: (err as Error).message })}
          noteGate={noteGate}
        />
      )}

      <div className="block">
        <h3>Roles on this desk</h3>
        {GUIDE_ROLES.map((key) => (
          <p className="hint" key={key} style={{ margin: '4px 0' }}>
            <b>{ROLE_LABEL[key]}:</b> {ROLE_NOTES[key]}
          </p>
        ))}
      </div>

      <div className="lib-bar">
        <div className="lib-chips">
          {SEAT_STATES.map((item) => (
            <button key={item.id} type="button" title={item.tip}
              className={`tag${state === item.id ? ' is-on' : ''}`}
              onClick={() => setState(item.id)}
            >
              {item.label}
              <em>{counts ? counts[item.id] ?? 0 : 0}</em>
            </button>
          ))}
        </div>
        <div className="lib-tools">
          <input
            className="input"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search by name, username or email"
            aria-label="Search staff"
            autoComplete="off"
          />
          <div className="lib-acts">
            <button type="button" className="btn btn--ghost btn--sm" title="Reload the roster" onClick={() => load()}>
              Reload
            </button>
            <span className="hint">Seats: {seats === null ? '…' : seats.length}</span>
          </div>
        </div>
      </div>

      {band && <p className={`daccess-band daccess-${band.kind}`}>{band.text}</p>}

      {!seats ? (
        <div className="skeleton">
          <i /><i /><i />
        </div>
      ) : seats.length === 0 ? (
        <div className="block">
          <h3>No seats match this view</h3>
          <p className="hint">
            Everyone with a staff account is listed here. Grant a seat to give a person access to the desk.
          </p>
        </div>
      ) : (
        <div className="block daccess">
          <p className="hint">
            News Editor seats active: {seats.filter((r) => r.role === 'news' && r.is_enabled).length} (3 to 5 recommended to start; create as many as needed).
            Reporters file drafts only; an editor approves and publishes.
          </p>
          <table className="table table--stack" id="rosterTable">
            <thead>
              <tr>
                <th>Seat</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Screens</th>
                <th>Last sign-in</th>
                <th>Codes</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {seats.map((row) => {
                const mine = row.username === session?.user.username;
                const editable = can(GATE) && canReachRow(callerRole, row.role) && !mine;
                return (
                  <tr key={row.username}>
                    <td data-label="Seat">
                      <button type="button" className="daccess-id" title="Opens this seat's own screen, where its role, screens and access are read and signed." onClick={() => setPicked(row.username)}>
                        @{row.username}
                      </button>
                    </td>
                    <td data-label="Name">{row.name}</td>
                    <td data-label="Email" className="dim">{row.email || '-'}</td>
                    <td data-label="Role">{ROLE_LABEL[row.role] || row.role}</td>
                    <td data-label="Screens">{row.permissions.length}</td>
                    <td data-label="Last sign-in" className="dim">{ago(row.last_admin_login_at)}</td>
                    <td data-label="Codes">{row.recovery_left || '-'}</td>
                    <td data-label="Status">
                      <div className="daccess-flags">
                        {row.is_enabled
                          ? <span className="chip chip--on">Active</span>
                          : <span className="chip">Ended {ago(row.revoked_at)}</span>}
                        {row.enrolled
                          ? <span className="chip chip--on">Authenticator set</span>
                          : <span className="chip chip--clock">No authenticator</span>}
                        {row.must_change_password && <span className="chip chip--clock">Password not theirs yet</span>}
                        {!canReachRow(callerRole, row.role) && <span className="chip">Above your reach</span>}
                        {mine && <span className="chip">You</span>}
                      </div>
                    </td>
                    <td data-label="Action" className="ta-r">
                      <div className="lib-acts">
                        <button type="button" className="btn btn--ghost btn--sm" title="Opens the seat screen for this person." onClick={() => setPicked(row.username)}>
                          Open
                        </button>
                        <button type="button" className="btn btn--ghost btn--sm" title="Opens this seat so its screens can be changed. Only a Super admin seat, or an Administrator seat on staff below it, can use it, and not on their own seat."
                          disabled={!editable}
                          onClick={() => setPicked(row.username)}
                        >
                          Screens
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="hint" style={{ marginTop: 6 }}>
            {seats.length} seats on this publication. Super admin moves any seat; Administrator creates and moves staff below it.
          </p>
        </div>
      )}
    </>
  );
}

/* --------------------------------------------------------------- grant form */

/**
 * Two ways to give somebody a seat.
 *
 * "New person" writes the account, the role and the first password in one go, which
 * used to take a colleague signing up as a reader first and being promoted
 * afterwards, under a username a spare account had already taken. "Existing account"
 * stays for the colleague who already joins as a reader.
 *
 * In the new-person mode the password lives in two places and then nowhere: this
 * screen, and the letter posted to the address written here. The seat is flagged so
 * the door refuses that password a second time and makes the person choose their own
 * before a code is even asked for.
 */
function GrantForm({
  busy, catalogue, labelOf, setBusy, onDone, onError, noteGate,
}: {
  busy: boolean;
  catalogue: Catalogue | null;
  labelOf: (key: string) => string;
  setBusy: (busy: boolean) => void;
  onDone: (text: string) => Promise<void>;
  onError: (err: unknown) => void;
  noteGate: (err: unknown) => boolean;
}) {
  const { session } = useSession();
  const callerRole = session?.role;
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [issued, setIssued] = useState('');
  const [role, setRole] = useState<string>('reporter');
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  /* The role decides where the ticks start, and nothing more: switching it reseeds
     the list, and the boxes can then be moved off that starting point by hand. */
  const seed = useCallback(
    (which: string) => Object.fromEntries(roleKeys(catalogue, which).map((key) => [key, true])),
    [catalogue],
  );
  useEffect(() => { setPicked(seed(role)); }, [role, seed]);
  const openCount = catalogue ? catalogue.permissions.filter((entry) => picked[entry.key]).length : 0;

  const grant = async () => {
    const who = username.trim();
    const address = email.trim();
    if (!who) {
      onError(new Error(mode === 'new'
        ? 'Choose the username this person will sign in with.'
        : 'Type the username of an existing account.'));
      return;
    }
    if (mode === 'new' && issued.length < 8) {
      onError(new Error('Give a temporary password of at least 8 characters, or suggest one.'));
      return;
    }
    // The server refuses a seat with no address, because it is what staff sign in
    // with and the only way they get a lost password back. Say so before the write.
    if (mode === 'new' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
      onError(new Error('Their email address is needed: it is what the new seat signs in with, and '
        + 'the letter holding the temporary password goes there.'));
      return;
    }
    setBusy(true);
    try {
      const held = new Set(roleKeys(catalogue, role));
      const chosen = (catalogue?.permissions ?? []).filter((entry) => picked[entry.key]).map((entry) => entry.key);
      const granted = chosen.filter((key) => !held.has(key));
      const denied = Array.from(held).filter((key) => !chosen.includes(key));
      const out = await api<Seat & { detail?: string }>(mode === 'new' ? 'admin/staff/create/' : 'admin/staff/grant/', {
        method: 'POST',
        body: mode === 'new'
          ? {
            username: who, name: name.trim(), email: address, role, password: issued,
            granted_keys: granted, denied_keys: denied,
          }
          : { username: who, role, granted_keys: granted, denied_keys: denied },
      });
      await onDone(out.detail
        || (mode === 'new'
          ? `${who} holds a ${ROLE_LABEL[role]} seat with ${openCount} screens. Their password and the desk link went to ${address}.`
          : `${who} now holds a ${ROLE_LABEL[role]} seat.`));
    } catch (err) {
      if (!noteGate(err)) onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="block">
      <h3>Give somebody a seat</h3>
      <div className="lib-chips">
        {([['new', 'A new staff account', 'Switches the form to make a brand new staff account, with a first password posted to them.'],
          ['existing', 'An account that exists', 'Switches the form to give a staff seat to an account that already exists.']] as ['new' | 'existing', string, string][]).map(
          ([id, label, tip]) => (
            <button key={id} type="button" className={`tag${mode === id ? ' is-on' : ''}`} title={tip}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ),
        )}
      </div>
      <p className="note">
        {mode === 'new'
          ? 'No account needed first. The username is reserved here, the password below is the one they '
            + 'sign in with the first time, and it is posted to their email along with the desk link and '
            + 'the screens they open. The door makes them choose their own password before it opens.'
          : 'For a colleague who already joins as a reader. The account keeps its own password; giving '
            + 'it a seat only makes the person staff.'}
      </p>
      <div className="grid-2">
        {mode === 'new' && (
          <div className="field">
            <label className="label" htmlFor="grantName">Their name</label>
            <input
              className="input" id="grantName" value={name} autoComplete="off"
              onChange={(event) => setName(event.target.value)} placeholder="Sita Maharjan"
            />
          </div>
        )}
        <div className="field">
          <label className="label" htmlFor="grantUser">{mode === 'new' ? 'New username' : 'Username'}</label>
          <input
            className="input" id="grantUser" value={username} autoComplete="off"
            onChange={(event) => setUsername(event.target.value)}
            placeholder={mode === 'new' ? 'sita.m' : 'existing username'}
          />
        </div>
        {mode === 'new' && (
          <div className="field">
            <label className="label" htmlFor="grantEmail">Email *</label>
            <input
              className="input" id="grantEmail" type="email" value={email} autoComplete="off"
              onChange={(event) => setEmail(event.target.value)} placeholder="sita@news-24.today"
            />
          </div>
        )}
        <div className="field">
          <label className="label" htmlFor="grantRole">Role</label>
          <select
            className="select" id="grantRole" value={role}
            onChange={(event) => setRole(event.target.value)}
          >
            {roleOptionsFor(callerRole).map((value) => (
              <option key={value} value={value}>{ROLE_LABEL[value] || value}</option>
            ))}
          </select>
          <p className="hint">{ROLE_NOTES[role] || ''}</p>
        </div>
      </div>
      {mode === 'new' && (
        <div className="grid-2">
          <div className="field">
            <label className="label" htmlFor="grantPass">Temporary password *</label>
            {/* new-password, not off: the browser keeps its own saved words out of this
                field and stops reading the desk as a sign-in form (2). */}
            <input
              className="input" id="grantPass" value={issued} autoComplete="new-password" spellCheck={false}
              onChange={(event) => setIssued(event.target.value)} placeholder="At least 8 characters"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="grantSuggest">&nbsp;</label>
            <button type="button" id="grantSuggest" className="btn btn--ghost" title="Write a random one, it goes in their letter"
              onClick={() => setIssued(issuedPassword())}
            >
              Suggest one
            </button>
          </div>
        </div>
      )}
      {role === 'owner' ? (
        <p className="note">A Super admin opens every screen on the desk, so there is nothing to tick.</p>
      ) : (
        <div className="daccess-screens">
          <div className="daccess-screens-head">
            <h3>Screens they can open</h3>
            <p className="hint">
              Tick what this person should reach. A {ROLE_LABEL[role]} starts with the screens that role
              always gets, marked below; anything you tick extra or untick is written on top of that. A
              seat that ticks nothing opens the desk and no screens.
            </p>
          </div>
          <ScreenPicker
            catalogue={catalogue} role={role} checked={picked} labelOf={labelOf}
            onToggle={(key) => setPicked({ ...picked, [key]: !picked[key] })}
            onSetAll={(kind) => {
              if (kind === 'role') setPicked(seed(role));
              else if (kind === 'none') setPicked({});
              else setPicked(Object.fromEntries((catalogue?.permissions ?? []).map((entry) => [entry.key, true])));
            }}
          />
        </div>
      )}
      <div className="actions">
        <ConfirmButton
          question={mode === 'new'
            ? `Open a new ${ROLE_LABEL[role]} seat for ${name.trim() || '@' + username.trim()}?`
            : `Make @${username.trim()} a ${ROLE_LABEL[role]}?`}
          detail={mode === 'new'
            ? `This creates the account itself, not just a seat on it: the username becomes theirs, and ${email.trim() || 'the address above'} gets a letter with the temporary password, the desk link and the ${openCount} screen(s) this seat opens. Nobody, including you, can read that password back afterwards, so the letter is the copy that lasts.`
            : 'This turns a reader account into staff. They can sign in to this desk as soon as they set up an authenticator, and everything they do is written under their name. A Super admin seat can lock you out of this screen.'}
          className="btn"
          title={mode === 'new'
            ? 'Creates the account and the seat together, and posts the temporary password to the email above.'
            : 'Gives the account typed above a staff seat at the role picked here.'}
          disabled={busy}
          onConfirm={() => grant()}
        >
          {mode === 'new' ? 'Create the seat' : 'Give access'}
        </ConfirmButton>
        <span className="hint">
          {mode === 'new' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
            ? `The sign-in, the password and these ${openCount} screens are posted to ${email.trim()}.`
            : `${openCount} screen(s) will be open to this seat.`}
        </span>
      </div>
      {mode === 'new' && (
        <p className="hint">
          Nobody, including you, reads that password back afterwards, so the letter is the copy that
          lasts.
        </p>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- one seat */

/**
 * One seat on its own screen. The roster row answers "who is staff and what can
 * they open"; this is where a role, a screen or a door is actually signed, and it
 * is far enough from the list that a scroll cannot carry it away mid-click.
 */
function AccountDetails({ seat, busy, onSave }: {
  seat: Seat;
  busy: boolean;
  onSave: (body: { name: string; email: string }) => Promise<void>;
}) {
  const [name, setName] = useState(seat.name === seat.username ? '' : seat.name);
  const [email, setEmail] = useState(seat.email || '');
  const dirty = name.trim() !== (seat.name === seat.username ? '' : seat.name) || email.trim().toLowerCase() !== (seat.email || '').toLowerCase();
  return (
    <div className="block" style={{ marginTop: 10 }}>
      <h3>Account details</h3>
      <div className="grid-2">
        <div className="field">
          <label className="label" htmlFor="seatFullName">Name</label>
          <input className="input" id="seatFullName" value={name} autoComplete="off"
            onChange={(e) => setName(e.target.value)} placeholder={seat.username} />
        </div>
        <div className="field">
          <label className="label" htmlFor="seatLoginEmail">Email (sign-in address)</label>
          <input className="input" id="seatLoginEmail" type="email" value={email} autoComplete="off"
            onChange={(e) => setEmail(e.target.value)} />
        </div>
      </div>
      <ConfirmButton
        question={`Save account details for @${seat.username}?`}
        detail={email.trim().toLowerCase() !== seat.email.toLowerCase()
          ? `Their sign-in address becomes ${email.trim().toLowerCase()}. They use the new address at their next sign-in.`
          : 'Only the display name changes; their sign-in address stays as it is.'}
        className="btn btn--sm"
        title="Saves the name and email on this staff account. They use the new email to sign in next time."
        disabled={busy || !dirty || !email.trim()}
        onConfirm={() => onSave({ name: name.trim(), email: email.trim() })}
      >
        Save details
      </ConfirmButton>
    </div>
  );
}

function SeatDesk({
  username, catalogue, labelOf, isOwner, callerRole, mine, onChanged, onBack,
}: {
  username: string;
  catalogue: Catalogue | null;
  labelOf: (key: string) => string;
  isOwner: boolean;
  callerRole?: string;
  mine: boolean;
  onChanged: () => void;
  onBack: () => void;
}) {
  const { can, noteGate } = useSession();
  const [seat, setSeat] = useState<Seat | null>(null);
  const [gone, setGone] = useState(false);
  const [band, setBand] = useState<Band>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Record<string, State>>({});

  const load = useCallback(async () => {
    try {
      const data = await api<{ results: Seat[] }>(`admin/staff/?q=${encodeURIComponent(username)}`);
      const found = data.results.find((entry) => entry.username === username) || null;
      setSeat(found);
      setGone(!found);
    } catch (err) {
      if (!noteGate(err)) setBand({ kind: 'bad', text: (err as Error).message });
    }
  }, [noteGate, username]);

  useEffect(() => {
    load();
  }, [load]);

  const editable = can(GATE) && canReachRow(callerRole, seat?.role || '') && !mine;

  const mutate = useCallback(
    async (path: string, body: Record<string, unknown>, done: string) => {
      setBusy(true);
      setBand(null);
      try {
        const out = await api<{ detail?: string }>(path, { method: 'POST', body });
        setBand({ kind: 'ok', text: out.detail || done });
        await load();
        /* The roster behind this view is a list the desk read before the write, and a
           seat that was just ended or erased is still standing in it. */
        onChanged();
      } catch (err) {
        if (!noteGate(err)) setBand({ kind: 'bad', text: (err as Error).message });
      } finally {
        setBusy(false);
      }
    },
    [load, noteGate, onChanged],
  );

  /* The draft is read before the early returns below: a hook that only runs once a
     seat has arrived changes the hook order between the first render and the loaded
     one, and React drops the component for it. */
  const valueOf = useCallback(
    (key: string): State => {
      if (key in draft) return draft[key];
      if (seat?.denied_keys.includes(key)) return 'deny';
      if (seat?.granted_keys.includes(key)) return 'allow';
      return 'default';
    },
    [draft, seat],
  );

  const draftKeys = useMemo(() => {
    const granted: string[] = [];
    const denied: string[] = [];
    (catalogue?.permissions ?? []).forEach((entry) => {
      const value = valueOf(entry.key);
      if (value === 'allow') granted.push(entry.key);
      if (value === 'deny') denied.push(entry.key);
    });
    return { granted: granted.sort(), denied: denied.sort() };
  }, [catalogue, valueOf]);

  const dirty = !!seat && (
    JSON.stringify(draftKeys.granted) !== JSON.stringify([...seat.granted_keys].sort())
    || JSON.stringify(draftKeys.denied) !== JSON.stringify([...seat.denied_keys].sort())
  );

  if (gone) {
    return (
      <div className="block">
        <h3>This seat is not here</h3>
        <p className="hint">
          There is no staff account with that username. It may have never been given a seat, or the
          account was deleted since this list was read.
        </p>
        <div className="actions">
          <button type="button" className="btn btn--ghost btn--sm" title="Goes back to the list of all seats." onClick={onBack}>
            All seats
          </button>
        </div>
      </div>
    );
  }

  if (!seat) {
    return (
      <div className="skeleton">
        <i /><i /><i />
      </div>
    );
  }


  return (
    <div className="dseat">
      <div className="daccess-head">
        <div>
          <h3>@{seat.username}, {seat.name}</h3>
          <p className="hint">
            {ROLE_LABEL[seat.role] || seat.role} seat · {seat.permissions.length} screens · last in{' '}
            {ago(seat.last_admin_login_at)}
            {seat.role !== 'owner' && seat.granted_by ? ` · granted by ${seat.granted_by_name || seat.granted_by}` : ''}
          </p>
        </div>
        <div className="lib-acts">
          <button type="button" className="btn btn--ghost btn--sm" title="Goes back to the list of all seats." onClick={onBack}>
            All seats
          </button>
        </div>
      </div>

      {band && <p className={`daccess-band daccess-${band.kind}`}>{band.text}</p>}

      <div className="desk-split">
        <div className="dseat-side">
          <h3>Seat</h3>
          {mine && (
            <p className="note">
              Your own role and screens are changed from another staff account, so one bad click cannot
              shut the door you are standing in.
            </p>
          )}
          {!mine && !editable && (
            <p className="note">
              {isManagerRole(callerRole)
                ? 'Only the Super admin moves a Super admin or Administrator seat. This view reads, it does not sign.'
                : 'Only a Super admin or Administrator seat moves another seat. This view reads, it does not sign.'}
            </p>
          )}

          {editable && (
            <div className="field">
              <label className="label" htmlFor="seatRole">Role</label>
              <AskSelect
                id="seatRole"
                value={seat.role}
                disabled={busy}
                options={roleOptionsFor(callerRole, seat.role)}
                title={`Change @${seat.username} to a ${ROLE_LABEL[seat.role]} seat?`}
                body="The screens they reach move with the role. Nothing else about the account changes, and the next sign-in still needs their authenticator."
                onPick={(next) => mutate(`admin/staff/${seat.username}/`, { role: next },
                  `${seat.username} is now a ${ROLE_LABEL[next]}.`)}
              />
              <p className="hint">{ROLE_NOTES[seat.role] || ''}</p>
            </div>
          )}

          {editable && (
            <AccountDetails
              key={`${seat.username}:${seat.email}:${seat.name}`}
              seat={seat}
              busy={busy}
              onSave={(body) => mutate(`admin/staff/${seat.username}/`, body, `${seat.username}'s account details are saved.`)}
            />
          )}

          {can(GATE) && isManagerRole(callerRole) && canReachRow(callerRole, seat.role) && (
            <ConfirmButton
              question={seat.is_enabled
                ? `Switch @${seat.username}'s seat off?`
                : `Switch @${seat.username}'s seat back on?`}
              detail={seat.is_enabled
                ? 'Their open desk stops at the next click and they cannot sign in again until a seat is switched back on. Their reader account is untouched.'
                : 'They can sign in to this desk again with the authenticator they already set up, and reach whatever screens this seat holds.'}
              className={`btn btn--sm${seat.is_enabled ? ' daccess-danger' : ' btn--ghost'}`}
              title={seat.is_enabled
                ? 'Switches this seat off; they are stopped at the next click and cannot sign in again.'
                : 'Opens this seat again so the person can sign in and reach its screens.'}
              disabled={busy}
              onConfirm={() => mutate(`admin/staff/${seat.username}/`, { is_enabled: !seat.is_enabled },
                seat.is_enabled
                  ? `${seat.username}'s seat is switched off. Their open desk stops at the next click.`
                  : `${seat.username} can sign in again.`)}
            >
              {seat.is_enabled ? 'Switch seat off' : 'Switch seat back on'}
            </ConfirmButton>
          )}

          {can(GATE) && isManagerRole(callerRole) && canReachRow(callerRole, seat.role) && seat.enrolled && (
            <ConfirmButton
              question={`Unbind @${seat.username}'s authenticator?`}
              detail="The code on their phone stops working at once. They must scan a new one at the next sign-in, and the recovery codes you gave them still work until then."
              className="btn btn--ghost btn--sm daccess-danger"
              title="Unbinds the authenticator on this seat, so they must scan a new one at the next sign-in."
              disabled={busy}
              onConfirm={() => mutate(`admin/staff/${seat.username}/reset-two-factor/`, {},
                `${seat.username}'s authenticator is unbound. They must scan a new one at the next sign-in.`)}
            >
              Reset authenticator
            </ConfirmButton>
          )}

          {can(GATE) && canReachRow(callerRole, seat.role) && seat.is_enabled && !mine && (
            <ConfirmButton
              question={`End @${seat.username}'s access to the desk?`}
              detail="Every open session is revoked immediately and the seat cannot be signed back in. Their reader account and their letters are not touched, this only shuts the desk door."
              className="btn btn--ghost btn--sm daccess-danger"
              title="Ends this seat's access to the desk at once; the reader account and the letters behind it are kept."
              disabled={busy}
              onConfirm={() => mutate(`admin/staff/${seat.username}/revoke/`, {}, `Access ended for ${seat.username}.`)}
            >
              Revoke access
            </ConfirmButton>
          )}

          {isOwner && !mine && <SeatErase username={seat.username} busy={busy} onMutate={mutate} />}
        </div>

        <div className="dseat-keys">
          <h3>Screens</h3>
          {seat.role === 'owner' ? (
            <p className="note">A Super admin holds all {seat.permissions.length} screens on the desk.</p>
          ) : !editable ? (
            <div className="dkey-list">
              {seat.permissions.map((key) => (
                <span className="dkey is-allow" key={key}>{labelOf(key)}</span>
              ))}
              {seat.permissions.length === 0 && (
                <p className="note">This seat opens nothing but the desk itself.</p>
              )}
            </div>
          ) : (
            <>
              <p className="note">
                Click a screen to cycle role default, then extra grant, then explicit denial. A denial
                always wins, so a screen taken away stays taken away.
              </p>
              <KeyGrid catalogue={catalogue} valueOf={valueOf} labelOf={labelOf} onChange={(key) => {
                if (key in draft) setDraft({ ...draft, [key]: CYCLE[draft[key]] });
                else setDraft({ ...draft, [key]: CYCLE[valueOf(key)] });
              }} />
              <div className="dkey-actions">
                <ConfirmButton
                  question={`Rewrite @${seat.username}'s screens?`}
                  detail={`${draftKeys.granted.length} granted beyond the role and ${draftKeys.denied.length} refused by name. The change lands on their next click, so a page they are reading at this moment changes shape under them.`}
                  className="btn btn--sm"
                  title="Saves the screen changes made here to this seat; they land on the seat's next click."
                  disabled={busy || !dirty}
                  onConfirm={() => mutate(`admin/staff/${seat.username}/`,
                    { granted_keys: draftKeys.granted, denied_keys: draftKeys.denied },
                    `Saved ${seat.username}'s screens. The change lands on their next click, no new code needed.`)}
                >
                  Save screens
                </ConfirmButton>
                <ConfirmButton
                  question="Throw away the screen changes made here?"
                  detail="The ticks go back to what this seat already holds. Nothing is sent."
                  className="btn btn--ghost btn--sm"
                  title="Throws away the screen changes made here and keeps what the seat already has."
                  disabled={busy || !dirty}
                  onConfirm={() => setDraft({})}
                >
                  Discard changes
                </ConfirmButton>
                <span className="hint">
                  {draftKeys.granted.length} granted · {draftKeys.denied.length} denied
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * A select that asks before it signs. An uncontrolled select keeps the picked word
 * after a "no", so the write only ever happens from the button below it, which wears
 * the asking sheet and the working mark until the answer is back.
 */
function AskSelect({
  id, value, options, title, body, disabled, onPick,
}: {
  id: string;
  value: string;
  options: string[];
  title: string;
  body: string;
  disabled: boolean;
  onPick: (next: string) => Promise<void>;
}) {
  const [next, setNext] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  return (
    <>
      <select
        className="select" id={id} value={value} disabled={disabled || working}
        onChange={(event) => {
          setNext(event.target.value);
        }}
      >
        {options.map((role) => (
          <option key={role} value={role}>{ROLE_LABEL[role]}</option>
        ))}
      </select>
      {next && next !== value && (
        <div className="dask-acts">
          <ConfirmButton
            question={title.replace(ROLE_LABEL[value], ROLE_LABEL[next])}
            detail={body}
            className="btn btn--sm"
            title={`Signs this seat over to the ${ROLE_LABEL[next]} role, with the screens that come with it.`}
            onConfirm={async () => {
              setWorking(true);
              try {
                await onPick(next);
                setNext(null);
              } finally {
                setWorking(false);
              }
            }}
          >
            {`Make it ${ROLE_LABEL[next]}`}
          </ConfirmButton>
          <button type="button" className="btn btn--ghost btn--sm" title="Cancels the role change; the seat keeps the role it has now." disabled={working} onClick={() => setNext(null)}>
            Keep {ROLE_LABEL[value]}
          </button>
        </div>
      )}
    </>
  );
}

/**
 * The screens a seat opens, as a plain tick list.
 *
 * The answer to "can this person open it" is the box: the role only decides where
 * the ticks start, and every box that the role already holds says so beside it.
 */
function ScreenPicker({
  catalogue, role, checked, labelOf, onToggle, onSetAll,
}: {
  catalogue: Catalogue | null;
  role: string;
  checked: Record<string, boolean>;
  labelOf: (key: string) => string;
  onToggle: (key: string) => void;
  onSetAll: (kind: 'all' | 'none' | 'role') => void;
}) {
  if (!catalogue) {
    return (
      <div className="skeleton">
        <i /><i />
      </div>
    );
  }
  const keys = catalogue.permissions.map((entry) => entry.key);
  const open = keys.filter((key) => checked[key]).length;
  return (
    <div className="dpicker">
      <div className="dpicker-tools">
        <p className="dpicker-count">
          <b>{open}</b> of {keys.length} screens open
        </p>
        <div className="lib-chips">
          <button type="button" className="btn btn--ghost btn--sm" title="Back to what this role gets by default" onClick={() => onSetAll('role')}>
            {ROLE_LABEL[role] || role} defaults
          </button>
          <button type="button" className="btn btn--ghost btn--sm" title="They open nothing but the desk itself" onClick={() => onSetAll('none')}>
            None
          </button>
          <button type="button" className="btn btn--ghost btn--sm" title="Ticks every screen in the desk open for this seat." onClick={() => onSetAll('all')}>
            All
          </button>
        </div>
      </div>
      <div className="dpicker-body">
        {catalogue.groups.map((group) => {
          const entries = catalogue.permissions.filter((entry) => entry.group === group.id);
          if (entries.length === 0) return null;
          const chosen = entries.filter((entry) => checked[entry.key]).length;
          return (
            <div className="dpicker-group" key={group.id}>
              <div className="dpicker-head">
                <b>{group.label}</b>
                <span className="hint">{GROUP_BLURBS[group.id] || ''}</span>
                <span className="dpicker-num">{chosen}/{entries.length}</span>
              </div>
              {entries.map((entry) => (
                <label className="dscreen" key={entry.key}>
                  <input
                    className="switch dscreen-box" type="checkbox" checked={!!checked[entry.key]}
                    onChange={() => onToggle(entry.key)}
                  />
                  <span>{labelOf(entry.key)}</span>
                  {(entry.roles as string[]).includes(role) && (
                    <span className="dscreen-tag">with this role</span>
                  )}
                </label>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function KeyGrid({
  catalogue, valueOf, labelOf, onChange,
}: {
  catalogue: Catalogue | null;
  valueOf: (key: string) => State;
  labelOf: (key: string) => string;
  onChange: (key: string) => void;
}) {
  if (!catalogue) {
    return (
      <div className="skeleton">
        <i />
      </div>
    );
  }
  return (
    <div className="dkey-groups">
      {catalogue.groups.map((group) => {
        const entries = catalogue.permissions.filter((entry) => entry.group === group.id);
        if (entries.length === 0) return null;
        return (
          <div className="dkey-group" key={group.id}>
            <span className="dkey-label">{group.label}</span>
            <div className="dkey-list">
              {entries.map((entry) => {
                const value = valueOf(entry.key);
                return (
                  <button type="button" key={entry.key} className={`dkey is-${value}`} title={`Cycles this screen for the seat: role default first, then extra grant, then explicit refusal. The roles that hold it by default are ${entry.roles.map((role) => ROLE_LABEL[role] || role).join(', ') || 'nobody'}.`}
                    onClick={() => onChange(entry.key)}
                  >
                    {labelOf(entry.key)}
                    <em>{value === 'allow' ? 'extra' : value === 'deny' ? 'refused' : 'role default'}</em>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The Owner's own verb: end a colleague by destroying the account, not the seat.
 *
 * It sits behind both boxes the server insists on, a reason and the username typed
 * out, because the button takes the pieces, the letters and the messages with the
 * login, and the only thing left afterwards is the audit row written here.
 */
function SeatErase({
  username, busy, onMutate,
}: {
  username: string;
  busy: boolean;
  onMutate: (path: string, body: Record<string, unknown>, done: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const ready = reason.trim().length > 0 && typed.trim().toLowerCase() === username.toLowerCase();

  return (
    <div className="dseat-erase">
      <h3>Delete this seat for good</h3>
      <p className="hint">
        Super admin only. Revoking keeps the person and their history; this destroys the account behind the
        seat too, and nothing of it comes back.
      </p>
      <div className="field">
        <label className="label" htmlFor="eraseReason">Why the account is deleted *</label>
        <textarea
          className="textarea" id="eraseReason" rows={2} maxLength={200} value={reason}
          placeholder="Left the desk and asked for their data to be removed."
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="eraseTyped">Type the username to confirm</label>
        <input
          className="input" id="eraseTyped" value={typed} placeholder={username} autoComplete="off" spellCheck={false}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
      <ConfirmButton
        question={`Delete @${username}'s account for good?`}
        detail="The account behind the seat goes too: the pieces, the letters and the messages leave with the login, and nothing of it comes back."
        className="btn daccess-danger"
        title="Super admin only. Deletes the account behind this seat for good, with the reason and the username typed above."
        disabled={busy || !ready}
        onConfirm={() => onMutate(`admin/staff/${username}/delete/`,
          { reason: reason.trim(), confirm: typed.trim() },
          `@${username} is deleted: seat, login and everything the account held.`)}
      >
        {busy ? 'Working' : 'Delete the account'}
      </ConfirmButton>
      {!ready && (
        <p className="hint">
          {reason.trim() ? 'Now type the username exactly.' : 'A reason first, then the username.'}
        </p>
      )}
    </div>
  );
}
