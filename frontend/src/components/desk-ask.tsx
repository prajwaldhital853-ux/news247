'use client';

import React, { useEffect, useState } from 'react';
import { deskTraffic } from '@/lib/config';

export function DeskSkeleton({
  rows = 5,
  stats = 0,
  label = 'Loading',
}: {
  rows?: number;
  stats?: number;
  label?: string;
}) {
  return (
    <div className="desk-skel" role="status" aria-label={label}>
      {stats > 0 && (
        <div className="desk-skel-stats">
          {Array.from({ length: stats }, (_, i) => (
            <span className="desk-skel-stat" key={i}>
              <i className="desk-skel-bar" style={{ width: '55%', height: 22 }} />
              <i className="desk-skel-bar" style={{ width: '80%', height: 11 }} />
            </span>
          ))}
        </div>
      )}
      {rows > 0 && (
        <div className="desk-skel-rows">
          {Array.from({ length: rows }, (_, i) => (
            <div className="desk-skel-row" key={i}>
              <i className="desk-skel-bar" style={{ width: `${[86, 70, 92, 62, 78][i % 5]}%` }} />
              <i className="desk-skel-bar" style={{ width: `${[42, 55, 35, 60, 48][i % 5]}%`, height: 10 }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SkeletonRows({ cols, rows = 5 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, i) => (
        <tr key={`skel-${i}`} className="desk-skel-tr" aria-hidden="true">
          <td colSpan={cols}>
            <span className="desk-skel-bar" style={{ width: `${[76, 88, 64, 92, 70][i % 5]}%` }} />
            <span className="desk-skel-bar" style={{ width: '38%', height: 9, marginTop: 7 }} />
          </td>
        </tr>
      ))}
    </>
  );
}

/* Buttons on the desk whose handlers do not report their own busy state still show
   a working mark when a click sets the desk's API moving and it takes a moment. Only
   clicks that actually start tracked requests grow a spinner, and pure local buttons
   never flash one. The button is never disabled, so nothing locks under a hand. */
export function DeskButtonBusy() {
  useEffect(() => {
    const timers = new Set<number>();
    const cleanups = new Set<() => void>();

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const btn = target?.closest?.('button') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      if (!btn.closest('.desk-shell, .sdrawer')) return;
      if (btn.closest('.ask, .bell, .lib-chips, .strip-days, .strip-spans')) return;
      if (btn.classList.contains('switch') || btn.classList.contains('icon-btn') || btn.classList.contains('strip-arrow')) return;
      if (btn.querySelector('.spin') || btn.classList.contains('is-busy')) return;

      const startedAt = Date.now();
      let sawTraffic = deskTraffic() > 0;
      let spinning = false;
      let lastBusyAt = Date.now();
      const spinNode = document.createElement('i');
      spinNode.className = 'spin';
      spinNode.setAttribute('data-autospin', '1');
      spinNode.setAttribute('aria-hidden', 'true');

      const stopSpin = () => {
        if (!spinning) return;
        spinning = false;
        btn.classList.remove('is-auto-busy');
        if (spinNode.parentNode === btn) btn.removeChild(spinNode);
      };

      const tick = () => {
        if (deskTraffic() > 0) {
          sawTraffic = true;
          lastBusyAt = Date.now();
        }
        const elapsed = Date.now() - startedAt;
        if (!spinning) {
          if (sawTraffic && elapsed >= 180 && deskTraffic() > 0) {
            spinning = true;
            btn.classList.add('is-auto-busy');
            if (!btn.querySelector('.spin')) btn.appendChild(spinNode);
          } else if (elapsed > 450 && !sawTraffic) {
            finish();
            return;
          }
        }
        if (spinning) {
          const quietFor = Date.now() - lastBusyAt;
          if (elapsed > 12000 || (deskTraffic() === 0 && quietFor >= 220 && elapsed >= 550)) {
            finish();
            return;
          }
        }
        const id = window.setTimeout(() => {
          timers.delete(id);
          tick();
        }, 60);
        timers.add(id);
      };

      const finish = () => {
        stopSpin();
        cleanups.delete(finish);
      };

      cleanups.add(finish);
      tick();
    };

    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('click', onClick);
      timers.forEach((id) => window.clearTimeout(id));
      cleanups.forEach((fn) => fn());
      document.querySelectorAll('button.is-auto-busy').forEach((b) => b.classList.remove('is-auto-busy'));
      document.querySelectorAll('i[data-autospin="1"]').forEach((n) => n.remove());
    };
  }, []);

  return null;
}

/* One asking sheet for every action on the desk (3).

   A button that would change something does not change it on the click that raised the
   question. It opens this sheet, and only the Yes under the question runs the job, with
   the button wearing a working mark until the answer is back. No is always there, and so
   is the Escape key, because a desk that cannot say no is a desk that cannot be used. */

export function ConfirmButton({
  children,
  question,
  detail,
  onConfirm,
  className = 'btn',
  id,
  title,
  disabled,
  stop,
}: {
  children: React.ReactNode;
  question: string;
  detail?: string;
  onConfirm: () => void | Promise<void>;
  className?: string;
  /** Keeps the id a probe or a label reaches for. */
  id?: string;
  /** The hover note: what this button does and what it does not. */
  title?: string;
  disabled?: boolean;
  /** Stops the click reaching a wrapping control, such as a row that opens a detail. */
  stop?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  /* The sheet takes the page still while it is up: the body stops scrolling and the
     sheet keeps its own bar out of sight, so the question is the only thing moving. */
  useEffect(() => {
    if (!open) return;
    const held = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = held;
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  const answer = async (ok: boolean) => {
    if (!ok) {
      if (!busy) setOpen(false);
      return;
    }
    if (busy) return;
    /* The sheet closes on Yes and the button that asked the question wears the
       working mark while the job runs, never a spinner inside the answer. */
    setOpen(false);
    setBusy(true);
    try {
      /* The handler awaits its own write and raises its toast when that write lands,
         so the working mark comes off in the same beat the toast appears. Holding the
         spinner on for the background refreshes that follow only made the two drift. */
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        id={id}
        className={busy ? `${className} is-busy` : className}
        title={title || question}
        disabled={disabled || busy}
        onClick={(e) => {
          if (stop) e.stopPropagation();
          if (!busy) setOpen(true);
        }}
      >
        {busy && <i className="spin" aria-hidden="true" />}
        {children}
      </button>
      {open && (
        <>
          <button
            className="ask-scrim"
            type="button"
            aria-label="Leave this alone"
            title="Leave this alone. Closes the question and does nothing."
            onClick={() => void answer(false)}
          />
          <div className="ask" role="dialog" aria-modal="true" aria-label={question}>
            <p className="ask-q">{question}</p>
            {detail && <p className="ask-d">{detail}</p>}
            <div className="ask-r">
              <button
                className="btn btn--ghost btn--sm"
                type="button"
                title="No. Closes this question and leaves everything as it is."
                autoFocus
                onClick={() => void answer(false)}
              >
                No
              </button>
              <button
                className="btn btn--sm"
                type="button"
                title="Yes. Goes ahead with what the question asks; the button that opened this shows the working mark until it is done."
                disabled={busy}
                onClick={() => void answer(true)}
              >
                Yes
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
