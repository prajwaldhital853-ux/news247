'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { deskApi } from '@/lib/config';
import { useEdition } from './Edition';
import { ConfirmButton } from './desk-ask';

type TrStatus = 'none' | 'pending' | 'ai_translated' | 'under_review' | 'approved' | 'published';

interface TrRow {
  lang: string;
  generated: boolean;
  status: TrStatus;
  title: string;
  dek: string;
  body: string;
  needs_review: boolean;
  edited: boolean;
  error: string;
  updated_at: string | null;
}

interface TrPack {
  source_lang: string;
  piece_published: boolean;
  sync_translations: boolean;
  rows: TrRow[];
}

const LANG_LABEL: Record<string, string> = {
  en: 'English',
  ne: 'Nepali',
  hi: 'Hindi',
  zh: 'Chinese',
  es: 'Spanish',
  fr: 'French',
};

const STATUS_LABEL: Record<TrStatus, string> = {
  none: 'Not translated yet',
  pending: 'Pending',
  ai_translated: 'AI translated',
  under_review: 'Under review',
  approved: 'Approved',
  published: 'Published',
};

const STATUS_CHIP: Record<TrStatus, string> = {
  none: 'chip chip--draft',
  pending: 'chip chip--draft',
  ai_translated: 'chip chip--draft',
  under_review: 'chip chip--clock',
  approved: 'chip chip--on',
  published: 'chip chip--live',
};

export function TranslationsPanel({ pieceId, sourceLang }: { pieceId: number | null; sourceLang: string }) {
  const { toast } = useEdition();
  const [pack, setPack] = useState<TrPack | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<string>('');
  const [openLang, setOpenLang] = useState<string>('');
  const [draft, setDraft] = useState<{ title: string; dek: string; body: string }>({ title: '', dek: '', body: '' });

  const load = useCallback(async () => {
    if (pieceId == null) return;
    try {
      const res = await deskApi(`/api/desk/pieces/${pieceId}/translations/`);
      if (!res.ok) return;
      const d: TrPack = await res.json();
      setPack(d);
    } catch {
      /* Keep last loaded list if the desk blips. */
    }
  }, [pieceId]);

  useEffect(() => {
    setOpenLang('');
    setPack(null);
    void load();
  }, [load]);

  const generate = async (langs?: string[], force = false) => {
    if (pieceId == null) return;
    setBusy(true);
    try {
      const res = await deskApi(`/api/desk/pieces/${pieceId}/translations/generate/`, {
        method: 'POST',
        body: JSON.stringify(langs ? { langs, force } : { force }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d) {
        toast((d && d.detail) || 'The translation service could not be reached. Nothing was changed.');
        return;
      }
      setPack(d);
      const failed = Object.keys(d.errors || {});
      if (failed.length) {
        toast(`Translated ${(d.rows as TrRow[]).filter((r) => r.status === 'ai_translated').length} language(s). Failed: ${failed.map((l) => LANG_LABEL[l] || l).join(', ')}.`);
      } else {
        toast('Translations saved as AI translated. Review and approve them before they go live.');
      }
    } catch {
      toast('The desk API could not be reached while translating.');
    } finally {
      setBusy(false);
    }
  };

  const patchRow = async (lang: string, body: Record<string, string>, okMsg: string) => {
    if (pieceId == null) return false;
    setRowBusy(lang);
    try {
      const res = await deskApi(`/api/desk/pieces/${pieceId}/translations/${encodeURIComponent(lang)}/`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d) {
        toast((d && d.detail) || 'That change could not be saved.');
        return false;
      }
      setPack((prev) => prev ? { ...prev, rows: prev.rows.map((r) => (r.lang === lang ? { ...r, ...d, generated: true } : r)) } : prev);
      toast(okMsg);
      return true;
    } catch {
      toast('The desk API could not be reached.');
      return false;
    } finally {
      setRowBusy('');
    }
  };

  const toggleSync = async () => {
    if (pieceId == null || !pack) return;
    const next = !pack.sync_translations;
    setBusy(true);
    try {
      const res = await deskApi(`/api/desk/pieces/${pieceId}/translations/`, {
        method: 'PATCH',
        body: JSON.stringify({ sync_translations: next }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d) {
        toast((d && d.detail) || 'Could not save the sync setting.');
        return;
      }
      setPack(d);
      toast(next
        ? 'Sync on: outdated translations are hidden from readers when the original changes.'
        : 'Sync off: published translations stay live until you unpublish them.');
    } catch {
      toast('The desk API could not be reached.');
    } finally {
      setBusy(false);
    }
  };

  const bulk = async (action: 'approve' | 'publish' | 'unpublish') => {
    if (pieceId == null) return;
    setBusy(true);
    try {
      const res = await deskApi(`/api/desk/pieces/${pieceId}/translations/publish/`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d) {
        toast((d && d.detail) || 'That batch action could not be saved.');
        return;
      }
      setPack(d);
      if (action === 'approve') {
        toast(d.skipped
          ? `Approved ${d.changed} language(s). Skipped ${d.skipped} that still need updating from the latest original.`
          : `Approved ${d.changed} language(s). They are not live until Published.`);
      } else if (action === 'publish') {
        toast(`Published ${d.changed} approved translation(s) together${pack && !pack.piece_published ? ' with the original' : ''}.`);
      } else {
        toast(`Moved ${d.changed} live translation(s) back to Approved. Readers now see the original text.`);
      }
    } catch {
      toast('The desk API could not be reached.');
    } finally {
      setBusy(false);
    }
  };

  const openEditor = (row: TrRow) => {
    if (openLang === row.lang) {
      setOpenLang('');
      return;
    }
    setDraft({ title: row.title, dek: row.dek, body: row.body });
    setOpenLang(row.lang);
    if (row.status === 'ai_translated' && pieceId != null) {
      void patchRow(row.lang, { status: 'under_review' }, 'Marked under review.');
    }
  };

  if (pieceId == null) {
    return (
      <div className="desk-notes" id="translationsPanel">
        <h3>Translations</h3>
        <p className="hint">
          Save this piece once to prepare its translations. You can translate, review, edit, approve and publish them here before or after the article goes live.
        </p>
      </div>
    );
  }

  const rows = pack?.rows || [];
  const pendingList = rows.filter((r) => !r.generated || r.needs_review || r.status === 'pending' || r.status === 'ai_translated' || r.status === 'under_review');
  const missingOrStale = rows.filter((r) => !r.generated || r.needs_review || r.status === 'pending');
  const approvedReady = rows.filter((r) => r.status === 'approved');
  const publishableApproved = approvedReady.filter((r) => r.title);
  const liveRows = rows.filter((r) => r.status === 'published');
  const syncOn = pack ? pack.sync_translations : true;
  const unsavedLangNote = pack && pack.source_lang !== sourceLang;

  return (
    <div className="desk-notes" id="translationsPanel">
      <h3>Translations</h3>
      <p className="hint">
        Written in <strong>{LANG_LABEL[pack?.source_lang || sourceLang] || sourceLang}</strong>. Translate once, review and edit each language independently, then publish it. The original article is never changed by translation edits.
      </p>
      <p className="hint">
        Statuses: Pending (in queue) &middot; AI translated (draft saved) &middot; Under review &middot; Approved (editors accepted) &middot; Published (live for readers). Only Published translations are shown to readers.
      </p>
      <div className="field" style={{ margin: '8px 0' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={syncOn} disabled={busy || pack == null} onChange={() => void toggleSync()} />
          <strong>Keep original and translations synchronized</strong>
        </label>
        <p className="hint" style={{ margin: '4px 0 0' }}>
          {syncOn
            ? 'On: if the original is edited, outdated translations are hidden from readers straight away until you update and publish them. Approve the languages, then press Publish together so everything goes live at the same time.'
            : 'Off: the last published translation stays live even after the original changes, until you unpublish or replace it.'}
        </p>
      </div>
      {unsavedLangNote && (
        <p className="hint">Original language was changed to {LANG_LABEL[sourceLang] || sourceLang}. Save the piece first so translation targets update.</p>
      )}

      <div className="actions" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <ConfirmButton
          className="btn btn--ghost btn--sm"
          disabled={busy || unsavedLangNote || rows.length === 0}
          question="Translate missing or updated languages now?"
          detail={missingOrStale.length
            ? `${missingOrStale.length} language(s) will be translated and saved as AI translated. Already reviewed or live versions with no source change are left alone.`
            : 'Every language is already translated from the current original text. Nothing new will be sent to the API.'}
          title="Translate once and save. Does not publish unreviewed text."
          onConfirm={() => generate(missingOrStale.map((r) => r.lang), false)}
        >
          {busy ? 'Translating...' : 'Translate missing or updated'}
        </ConfirmButton>
        <ConfirmButton
          className="btn btn--ghost btn--sm"
          disabled={busy || unsavedLangNote || !rows.some((r) => (r.status === 'ai_translated' || r.status === 'under_review') && r.title)}
          question="Approve all up-to-date reviewed drafts?"
          detail="Every AI translated or Under review version that matches the current original moves to Approved. Any language still needing update is skipped."
          title="Approve the current batch for release"
          onConfirm={async () => { await bulk('approve'); }}
        >
          Approve all ready
        </ConfirmButton>
        <ConfirmButton
          className="btn btn--sm"
          disabled={busy || unsavedLangNote || publishableApproved.length === 0}
          question="Publish all approved translations together?"
          detail={`All ${publishableApproved.length} approved language(s) go live at the same moment${pack && !pack.piece_published ? ', and the original article is published too' : ''}. Use this after reviewing so readers get matching versions.`}
          title="Publish original and approved translations together"
          onConfirm={async () => { await bulk('publish'); }}
        >
          Publish approved together
        </ConfirmButton>
        {liveRows.length > 0 && (
          <ConfirmButton
            className="btn btn--ghost btn--sm"
            disabled={busy}
            question="Unpublish all live translations?"
            detail="All published translations return to Approved (kept, not deleted). Readers see the original language until you publish again."
            title="Take all AI translations off reader pages"
            onConfirm={async () => { await bulk('unpublish'); }}
          >
            Unpublish all
          </ConfirmButton>
        )}
        {approvedReady.length > 0 && (
          <span className="hint">{approvedReady.length} approved translation(s) accepted.</span>
        )}
      </div>

      {pack == null && <p className="hint">Loading translations...</p>}

      {rows.map((row) => (
        <div key={row.lang} className="desk-note" style={{ marginBottom: 8 }}>
          <div className="desk-note-top" style={{ flexWrap: 'wrap', gap: 6 }}>
            <strong>{LANG_LABEL[row.lang] || row.lang}</strong>
            <span className={STATUS_CHIP[row.status]}>{STATUS_LABEL[row.status]}</span>
            {row.edited && <span className="chip chip--draft">Edited by desk</span>}
            {row.needs_review && <span className="chip chip--clock">Original updated: review</span>}
            {row.status === 'published' && row.needs_review && syncOn && (
              <span className="chip chip--draft">Hidden from readers until updated</span>
            )}
          </div>
          {row.error && <p className="hint" style={{ color: 'var(--accent)' }}>{row.error}</p>}
          {row.generated && (
            <p className="hint" style={{ margin: '4px 0' }}>{row.title}</p>
          )}
          <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={!row.generated || row.status === 'pending'}
              onClick={() => openEditor(row)}
              title="Open this language's text to review and edit it"
            >
              {openLang === row.lang ? 'Close editor' : 'Review and edit'}
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={rowBusy === row.lang || row.status === 'under_review' || !row.generated}
              onClick={() => void patchRow(row.lang, { status: 'under_review' }, `${LANG_LABEL[row.lang]} marked under review.`)}
              title="Move to Under review"
            >
              Under review
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={rowBusy === row.lang || !row.generated || row.status === 'approved' || row.status === 'pending'}
              onClick={() => void patchRow(row.lang, { status: 'approved' }, `${LANG_LABEL[row.lang]} approved by editors. It is not live yet.`)}
              title="Editors accepted. Saved as approved, not live until Published."
            >
              Approve
            </button>
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              disabled={rowBusy === row.lang || busy || !row.generated || row.status === 'published' || row.status === 'pending'}
              question={`Publish the ${LANG_LABEL[row.lang]} translation live?`}
              detail="Readers choosing this language will see this translation immediately. The original article stays unchanged."
              title="Published: live for readers"
              onConfirm={async () => { await patchRow(row.lang, { status: 'published' }, `${LANG_LABEL[row.lang]} translation is now live.`); }}
            >
              Publish
            </ConfirmButton>
            {row.status === 'published' && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={rowBusy === row.lang}
                onClick={() => void patchRow(row.lang, { status: 'approved' }, `${LANG_LABEL[row.lang]} taken back to Approved (not live).`)}
                title="Stop showing this translation to readers while keeping the text"
              >
                Unpublish
              </button>
            )}
            <ConfirmButton
              className="btn btn--ghost btn--sm"
              disabled={busy || row.status === 'pending'}
              question={`Re-translate ${LANG_LABEL[row.lang]} from the current original?`}
              detail="This calls the translation API once and replaces the current machine text with a fresh AI translation. Check any edits you made by hand before doing this."
              title="Generate a fresh AI translation and save it as AI translated"
              onConfirm={() => generate([row.lang], true)}
            >
              {row.generated ? 'Re-translate' : 'Translate'}
            </ConfirmButton>
          </div>

          {openLang === row.lang && (
            <div style={{ marginTop: 10 }}>
              <div className="field">
                <span className="label">Headline ({LANG_LABEL[row.lang]})</span>
                <input
                  className="input"
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                />
              </div>
              <div className="field">
                <span className="label">Dek ({LANG_LABEL[row.lang]})</span>
                <input
                  className="input"
                  value={draft.dek}
                  onChange={(e) => setDraft((d) => ({ ...d, dek: e.target.value }))}
                />
              </div>
              <div className="field">
                <span className="label">Body HTML ({LANG_LABEL[row.lang]})</span>
                <textarea
                  className="input"
                  rows={8}
                  value={draft.body}
                  onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
                />
                <p className="hint">Keeps the article HTML tags. Saving edits only this language, never the original piece.</p>
              </div>
              <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={rowBusy === row.lang}
                  onClick={async () => {
                    const ok = await patchRow(row.lang, draft, `Saved ${LANG_LABEL[row.lang]} translation edits.`);
                    if (ok) await load();
                  }}
                >
                  {rowBusy === row.lang ? 'Saving...' : 'Save edits'}
                </button>
                <ConfirmButton
                  className="btn btn--sm"
                  disabled={rowBusy === row.lang}
                  question={`Save and publish this ${LANG_LABEL[row.lang]} version?`}
                  detail="Your edited text is saved and published live for readers in one step."
                  onConfirm={async () => {
                    const ok = await patchRow(row.lang, { ...draft, status: 'published' }, `${LANG_LABEL[row.lang]} saved and live.`);
                    if (ok) { setOpenLang(''); await load(); }
                  }}
                >
                  Save and publish live
                </ConfirmButton>
              </div>
            </div>
          )}
        </div>
      ))}
      {pendingList.length === 0 && rows.length > 0 && (
        <p className="hint">Nothing is waiting on AI generation. Approved items still need Publish before readers see them.</p>
      )}
    </div>
  );
}
