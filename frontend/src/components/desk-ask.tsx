'use client';

import React, { useEffect, useState } from 'react';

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
      setOpen(false);
      return;
    }
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setOpen(false);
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
                title="Yes. Goes ahead with what the question asks, with a working mark on the button until it is done."
                onClick={() => void answer(true)}
              >
                {busy && <i className="spin" aria-hidden="true" />}
                Yes
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
