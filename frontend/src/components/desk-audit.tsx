'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Offline } from './desk-admin';
import { useSession } from '@/lib/session';
import { ago, stamp } from '@/lib/time';
import { AuditLine, AuditPage } from '@/lib/types';

/**
 * The log of every staff action (8.10).
 *
 * The table is append-only and lives in the console; this screen only reads it. What it is
 * built to answer is the question asked in March about January: *who* turned this off,
 * *when*, and *what was recorded with it*. So the reason is a column of its own rather than
 * a tooltip, the actor is named even when the actor was the platform itself, and the families
 * the console promises to record are printed with their zeroes, because "seat changes are not
 * logged" and "there were no seat changes this month" look identical in an empty filter list,
 * and the difference is the whole point of an audit.
 */

const ALL = { id: '', label: 'Every kind of action' };

const num = (n: number) => n.toLocaleString('en-US');

/* Two tints, and they carry the desk's own colours: a pull reads as a pull, a publish as a
   publish, and every other act stays plain so the eye is not trained on a legend. */
const HARM = /^(unpublish|trash|purge|revert|revoke|suspend|lock_user|delete_user|reset_staff|close)/;
const WELL = /^(publish|approve|restore|reinstate|create|open|submit)/;

function tone(row: AuditLine) {
  if (HARM.test(row.action)) return ' audit-verb--harm';
  if (WELL.test(row.action)) return ' audit-verb--well';
  return '';
}

export function AuditPane({ seated }: { seated: boolean }) {
  const { noteGate } = useSession();
  const [page, setPage] = useState<AuditPage | null>(null);
  const [rows, setRows] = useState<AuditLine[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [family, setFamily] = useState('');
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [q, setQ] = useState('');
  const [qInput, setQInput] = useState('');
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const fetchPage = useCallback((after: string | null) => {
    const params = new URLSearchParams();
    if (family) params.set('family', family);
    if (actor) params.set('actor', actor);
    if (action) params.set('action', action);
    if (q.trim()) params.set('q', q.trim());
    if (since.trim()) params.set('since', since.trim());
    if (until.trim()) params.set('until', until.trim());
    if (after) params.set('cursor', after);
    return api<AuditPage>(`admin/audit/?${params}`);
  }, [family, actor, action, q, since, until]);

  const load = useCallback(async () => {
    if (!seated) return;
    const mine = seq.current + 1;
    seq.current = mine;
    setBusy(true);
    try {
      const next = await fetchPage(null);
      if (seq.current !== mine) return;
      setRows(next.results);
      setPage(next);
      setCursor(next.next_cursor);
      setBanner(null);
    } catch (err) {
      if (seq.current !== mine) return;
      if (!noteGate(err)) setBanner((err as Error).message);
    } finally {
      if (seq.current === mine) setBusy(false);
    }
  }, [fetchPage, noteGate, seated]);

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput), 300);
    return () => clearTimeout(t);
  }, [qInput]);

  useEffect(() => {
    load();
  }, [load]);

  const older = async () => {
    if (!cursor) return;
    const mine = seq.current + 1;
    seq.current = mine;
    setBusy(true);
    try {
      const next = await fetchPage(cursor);
      if (seq.current !== mine) return;
      setRows((list) => [...(list || []), ...next.results]);
      setPage(next);
      setCursor(next.next_cursor);
    } catch (err) {
      if (seq.current !== mine) return;
      if (!noteGate(err)) setBanner((err as Error).message);
    } finally {
      if (seq.current === mine) setBusy(false);
    }
  };

  if (!seated) return <Offline />;

  // The families come back with their own numbers; "every kind of action" adds them up so
  // the first chip is not the one blank page.
  const chips = [
    { ...ALL, n: page ? page.facets.families.reduce((sum, item) => sum + item.n, 0) : null },
    ...(page?.facets.families || []).map((item) => ({ id: item.id, label: item.label, n: item.n })),
  ];
  const missing = (page?.facets.families || []).filter((item) => item.contract && item.n === 0);

  return (
    <>
      <div className="audit-head">
        <h2>Audit log</h2>
        <button
          type="button"
          className={`btn btn--ghost btn--sm${busy ? ' is-spin' : ''}`}
          title="Refresh. Asks the log again for the newest rows. Nothing on this screen writes."
          onClick={() => load()}
        >
          {busy ? 'Reloading' : 'Refresh'}
        </button>
      </div>
      <p className="sub">
        Every publish, pull, seat change, front page edit, alert and export this desk has made, who did it, when, and
        what was recorded with it. Nothing here edits or removes a row.
      </p>

      <div className="audit-chips" role="group" aria-label="Filter the log by the kind of action">
        {chips.map((chip) => (
          <button
            key={chip.id || 'all'}
            type="button"
            className={`tag${chip.id === family ? ' is-on' : ''}`}
            aria-pressed={chip.id === family}
            title={`Shows only the ${chip.label.toLowerCase()} this desk has logged. Click it again to take the filter off.`}
            onClick={() => setFamily(chip.id)}
          >
            {chip.label}
            {chip.n !== null && <b>{chip.n}</b>}
          </button>
        ))}
      </div>

      <div className="audit-bar">
        <input
          className="input"
          value={qInput}
          onChange={(event) => setQInput(event.target.value)}
          placeholder="Search the target or the reason"
          aria-label="Search the audit log"
        />
        <select className="select" value={actor} onChange={(event) => setActor(event.target.value)} aria-label="Filter by who wrote it">
          <option value="">Anyone</option>
          {(page?.facets.actors || []).map((item) => (
            <option key={item.actor} value={item.actor}>
              {item.actor}, {item.n}
            </option>
          ))}
        </select>
        <select className="select" value={action} onChange={(event) => setAction(event.target.value)} aria-label="Filter by the exact verb">
          <option value="">Any verb</option>
          {(page?.facets.actions || []).map((item) => (
            <option key={item.action} value={item.action}>
              {item.action}, {item.n}
            </option>
          ))}
        </select>
        <span className="audit-dates">
          <label>
            From
            <input
              className="input"
              value={since}
              onChange={(event) => setSince(event.target.value)}
              placeholder="2026-11-01"
              aria-label="Entries from this date"
              autoComplete="off"
              maxLength={16}
            />
          </label>
          <label>
            to
            <input
              className="input"
              value={until}
              onChange={(event) => setUntil(event.target.value)}
              placeholder="2026-11-22"
              aria-label="Entries up to this date"
              autoComplete="off"
              maxLength={16}
            />
          </label>
        </span>
        <span className="audit-count">
          {rows === null ? '…' : (
            <>
              Rows on screen: <b>{rows.length}</b>
            </>
          )}
        </span>
      </div>

      {banner && (
        <p className="note audit-bad" role="status">
          {banner}
        </p>
      )}

      {page && (
        <p className="audit-totals" data-totals>
          <b>{num(page.summary.entries)}</b> entries match this filter
          <span className="sep" />
          <b>{num(page.summary.people)}</b> account{page.summary.people === 1 ? '' : 's'} wrote them
          <span className="sep" />
          <b>{num(page.summary.system)}</b> by the platform itself
          <span className="sep" />
          <span>
            {num(page.whole.entries)} rows in the log since it began, newest {ago(page.whole.newest)}
          </span>
        </p>
      )}

      {rows === null ? (
        <div className="skeleton">
          <i />
          <i />
          <i />
        </div>
      ) : rows.length === 0 ? (
        <div className="empty">
          <em>Nothing matches.</em> No entry carries this combination of kind, account, verb and dates. A log row is
          never deleted, so an empty result here is a question about the window, not about what anybody cleaned up.
        </div>
      ) : (
        <>
          <table className="table table--stack" data-list="audit">
            <thead>
              <tr>
                <th style={{ width: '15%' }}>Who</th>
                <th style={{ width: '17%' }}>What they did</th>
                <th style={{ width: '14%' }}>To what</th>
                <th style={{ width: '38%' }}>The reason on the row</th>
                <th style={{ width: '16%' }}>When</th>
              </tr>
            </thead>
            {rows.map((row) => (
              <tbody key={row.id} className="audit-entry" data-entry={row.id}>
                <tr>
                  <td data-label="Who">
                    <span className="audit-who">
                      {row.actor ? (
                        <>
                          <b>{row.actor}</b>
                          <em>desk seat</em>
                        </>
                      ) : (
                        <>
                          <b>the platform itself</b>
                          <em>no account behind it</em>
                        </>
                      )}
                    </span>
                  </td>
                  <td data-label="What they did">
                    <span className={`audit-verb${tone(row)}`}>{row.action.replace(/_/g, ' ')}</span>
                    <em className="audit-family">{row.family}</em>
                  </td>
                  <td data-label="To what">
                    <span className="audit-note" title={row.target}>
                      {row.target || '-'}
                    </span>
                  </td>
                  <td data-label="The reason on the row">
                    <span className="audit-note" title={row.detail}>
                      {row.detail || 'no reason was typed'}
                    </span>
                  </td>
                  <td data-label="When" title={stamp(row.created_at)}>
                    {ago(row.created_at)}
                  </td>
                </tr>
              </tbody>
            ))}
          </table>

          {!!cursor && (
            <p className="audit-more">
              <button
                type="button"
                className="btn btn--ghost"
                title="Go further back. Reads the next page of older rows from the log."
                onClick={() => older()}
                disabled={busy}
              >
                {busy ? 'Loading' : 'Go further back'}
              </button>
            </p>
          )}
        </>
      )}

      {page && missing.length > 0 && (
        <p className="note" data-missing-families>
          The desk names {missing.length} kind{missing.length === 1 ? '' : 's'} of action this log has never recorded:{' '}
          {missing.map((item) => item.label.toLowerCase()).join(', ')}. A zero here is a promise nobody has had to keep
          yet, not a hole in the logging.
        </p>
      )}

      {page && (
        <p className="note">
          A date with no clock on it is read as the whole day, so &ldquo;to 2026-11-22&rdquo; includes the last second
          of the 22nd. Nothing on this screen writes: the log is appended to by the doors that take the actions, and a
          row that could be edited here would not be evidence.
        </p>
      )}
    </>
  );
}
