'use client';

import React, { useEffect, useRef, useState } from 'react';

/* The desk's text surface (round H). A contentEditable field under a toolbar of the
   marks a story actually uses: headings, emphasis, colour, lists, links, images,
   quotes, code. Every button runs a real command against the live selection; the HTML
   it writes is cleaned again on the way into the database (desk/clean.py). */

const BLOCKS: [string, string][] = [
  ['p', 'Normal text'],
  ['h2', 'Heading'],
  ['h3', 'Subheading'],
  ['blockquote', 'Quote'],
  ['pre', 'Code block'],
];
const COLORS: [string, string][] = [
  ['#1c2130', 'Ink'],
  ['#6b7280', 'Grey'],
  ['#f0713c', 'Orange'],
  ['#4062df', 'Blue'],
  ['#1f8a4c', 'Green'],
  ['#c0392b', 'Red'],
];
const HILITES: [string, string][] = [
  ['', 'None'],
  ['#ffe9a8', 'Amber'],
  ['#d9f2e3', 'Mint'],
  ['#dbe7ff', 'Sky'],
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function Cmd({ label, title, onRun, active, children }: {
  label: string; title: string; onRun: () => void; active?: boolean; children?: React.ReactNode;
}) {
  return (
    <button title={title}
      type="button"
      className={`rtb-b${active ? ' is-on' : ''}`}
      aria-label={title}
      aria-pressed={active ? 'true' : 'false'}
      /* mousedown, not click: the selection must never leave the field mid-format */
      onMouseDown={(e) => {
        e.preventDefault();
        onRun();
      }}
    >
      {children || <span className="rtb-t">{label}</span>}
    </button>
  );
}

const Svg = ({ d, extra }: { d: string; extra?: React.ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
    {extra}
  </svg>
);

interface Props {
  html: string;
  onHtml: (v: string) => void;
}

export function RichEditor({ html, onHtml }: Props) {
  const field = useRef<HTMLDivElement | null>(null);
  const [block, setBlock] = useState('p');
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [pop, setPop] = useState<'color' | 'hi' | null>(null);

  /* Seeded once, on mount: React must never rewrite innerHTML under a live caret,
     so the desk keys this component by the piece being edited instead. */
  useEffect(() => {
    if (field.current) field.current.innerHTML = html;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pop) return;
    const away = () => setPop(null);
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [pop]);

  const readState = () => {
    const el = field.current;
    const sel = window.getSelection();
    if (!el || !sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return;
    let fmt = '';
    try { fmt = (document.queryCommandValue('formatBlock') || '').toLowerCase(); } catch { fmt = ''; }
    const map: Record<string, boolean> = {};
    for (const m of ['bold', 'italic', 'underline', 'strikeThrough']) {
      try { map[m] = document.queryCommandState(m); } catch { map[m] = false; }
    }
    setBlock(fmt === 'h2' || fmt === 'h3' || fmt === 'blockquote' || fmt === 'pre' ? fmt : 'p');
    setMarks(map);
  };

  useEffect(() => {
    document.addEventListener('selectionchange', readState);
    return () => document.removeEventListener('selectionchange', readState);
  }, []);

  const sync = () => { if (field.current) onHtml(field.current.innerHTML); };

  const run = (cmd: string, val?: string) => {
    const el = field.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand('styleWithCSS', false, String(cmd === 'foreColor' || cmd === 'hiliteColor'));
      document.execCommand(cmd, false, val);
    } catch { /* a command with no selection is a no-op, not a crash */ }
    sync();
    readState();
  };

  const setBlockTo = (tag: string) => {
    const el = field.current;
    if (!el) return;
    el.focus();
    try { document.execCommand('formatBlock', false, tag === 'p' ? 'p' : `<${tag}>`); } catch { /* no-op */ }
    sync();
    readState();
  };

  const inlineCode = () => {
    const el = field.current;
    const sel = window.getSelection();
    if (!el) return;
    const text = sel ? sel.toString() : '';
    el.focus();
    try { document.execCommand('insertHTML', false, `<code>${esc(text || 'code')}</code>`); } catch { /* no-op */ }
    sync();
  };

  const addLink = () => {
    const el = field.current;
    const sel = window.getSelection();
    if (!el) return;
    const text = sel ? sel.toString() : '';
    const url = window.prompt('Link address: https://… or /article/…');
    if (!url) return;
    el.focus();
    try {
      if (text) document.execCommand('createLink', false, url);
      else document.execCommand('insertHTML', false, `<a href="${esc(url)}" rel="noopener">${esc(url)}</a>`);
    } catch { /* no-op */ }
    sync();
  };

  const addImage = () => {
    const el = field.current;
    if (!el) return;
    const url = window.prompt('Image address: https://… or /img/…');
    if (!url) return;
    const alt = window.prompt('Say what the photograph shows (readers who cannot see it hear this)') || '';
    el.focus();
    try { document.execCommand('insertHTML', false, `<img src="${esc(url)}" alt="${esc(alt)}">`); } catch { /* no-op */ }
    sync();
  };

  const pickColor = (c: string) => {
    setPop(null);
    run('foreColor', c);
  };
  const pickHi = (c: string) => {
    setPop(null);
    run('hiliteColor', c || 'transparent');
  };

  return (
    <div className="rt">
      <div className="rtb" role="toolbar" aria-label="Text formatting">
        <Cmd label="undo" title="Takes back the last change to the text." onRun={() => run('undo')}>
          <Svg d="M8 5 3.5 9.5 8 14M3.5 9.5H15a5.5 5.5 0 0 1 0 11H11" />
        </Cmd>
        <Cmd label="redo" title="Puts back the change you just took back." onRun={() => run('redo')}>
          <Svg d="m16 5 4.5 4.5L16 14M19.5 9.5H9a5.5 5.5 0 0 0 0 11h4" />
        </Cmd>
        <span className="rtb-sep" aria-hidden="true" />

        <label className="rtb-block">
          <select
            className="rtb-sel"
            value={block}
            onChange={(e) => setBlockTo(e.target.value)}
            aria-label="Block style"
          >
            {BLOCKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>

        <span className="rtb-popwrap">
          <button title="Opens the colour palette for the selected text."
            type="button"
            className="rtb-b rtb-color"
            aria-label="Text colour"
            aria-expanded={pop === 'color' ? 'true' : 'false'}
            onMouseDown={(e) => { e.preventDefault(); setPop(pop === 'color' ? null : 'color'); }}
          >
            <span className="rtb-a">A</span>
            <i className="rtb-swatch" aria-hidden="true" />
          </button>
          {pop === 'color' && (
            <div className="rtb-pop" role="menu" aria-label="Text colour">
              {COLORS.map(([c, l]) => (
                <button title={`Sets the text colour to ${l}.`}
                  key={c}
                  type="button"
                  role="menuitem"
                  aria-label={l}
                  onMouseDown={(e) => { e.preventDefault(); pickColor(c); }}
                >
                  <i style={{ background: c }} />
                  <span>{l}</span>
                </button>
              ))}
            </div>
          )}
        </span>

        <span className="rtb-sep" aria-hidden="true" />
        <Cmd label="B" title="Puts the selected text in bold." active={marks.bold} onRun={() => run('bold')}><span className="rtb-t rtb-b--b">B</span></Cmd>
        <Cmd label="I" title="Puts the selected text in italics." active={marks.italic} onRun={() => run('italic')}><span className="rtb-t rtb-b--i">I</span></Cmd>
        <Cmd label="U" title="Draws a line under the selected text." active={marks.underline} onRun={() => run('underline')}><span className="rtb-t rtb-b--u">U</span></Cmd>
        <Cmd label="S" title="Draws a line through the selected text." active={marks.strikeThrough} onRun={() => run('strikeThrough')}><span className="rtb-t rtb-b--s">S</span></Cmd>
        <Cmd label="code" title="Turns the selected text into inline code." onRun={inlineCode}><span className="rtb-t rtb-b--code">{'<>'}</span></Cmd>

        <span className="rtb-popwrap">
          <button title="Opens the highlight colours for the selected text."
            type="button"
            className="rtb-b"
            aria-label="Highlight"
            aria-expanded={pop === 'hi' ? 'true' : 'false'}
            onMouseDown={(e) => { e.preventDefault(); setPop(pop === 'hi' ? null : 'hi'); }}
          >
            <Svg d="M14.5 3.5 20.5 9.5 9 21H3v-6L14.5 3.5ZM11 7l6 6" />
          </button>
          {pop === 'hi' && (
            <div className="rtb-pop" role="menu" aria-label="Highlight colour">
              {HILITES.map(([c, l]) => (
                <button title={c ? `Sets the highlight to ${l}.` : 'Takes the highlight off the selected text.'}
                  key={l}
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => { e.preventDefault(); pickHi(c); }}
                >
                  <i style={{ background: c || '#fff', border: c ? 'none' : '1px solid #d4d7e0' }} />
                  <span>{l}</span>
                </button>
              ))}
            </div>
          )}
        </span>

        <span className="rtb-sep" aria-hidden="true" />
        <Cmd label="list" title="Writes a bullet list at the cursor." onRun={() => run('insertUnorderedList')}>
          <Svg d="M9 6h12M9 12h12M9 18h12" extra={<><circle cx="4.5" cy="6" r="1.4" fill="currentColor" stroke="none" /><circle cx="4.5" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="4.5" cy="18" r="1.4" fill="currentColor" stroke="none" /></>} />
        </Cmd>
        <Cmd label="numbered" title="Writes a numbered list at the cursor." onRun={() => run('insertOrderedList')}>
          <Svg d="M10 6h11M10 12h11M10 18h11M4 4.5h1.6V9M3.2 15.2c0-1.9 3-1.4 3 .2 0 1.2-3 2.1-3 3.6h3.2" />
        </Cmd>
        <Cmd label="link" title="Add a link" onRun={addLink}>
          <Svg d="M10 14a4.6 4.6 0 0 0 6.6 0l3-3a4.65 4.65 0 0 0-6.6-6.6L11.4 6M14 10a4.6 4.6 0 0 0-6.6 0l-3 3a4.65 4.65 0 0 0 6.6 6.6L12.6 18" />
        </Cmd>
        <Cmd label="image" title="Insert an image" onRun={addImage}>
          <Svg d="M4 5h16v14H4z" extra={<><circle cx="9" cy="10" r="1.6" /><path d="m4.5 17.5 5-5 4 4 3-2.5 3.5 3.5" /></>} />
        </Cmd>
        <Cmd label="embed" title="Turns the paragraph at the cursor into a code block." onRun={() => setBlockTo('pre')}>
          <Svg d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15" />
        </Cmd>
        <Cmd label="quote" title="Turns the paragraph at the cursor into a quote block." onRun={() => setBlockTo('blockquote')}>
          <Svg d="M5 5v14M11 7.5h9M11 12h9M11 16.5h6" />
        </Cmd>
        <Cmd label="rule" title="Writes a divider line at the cursor." onRun={() => run('insertHorizontalRule')}>
          <Svg d="M4 12h16" />
        </Cmd>
      </div>

      <div
        ref={field}
        className="rt-field"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="The story text"
        data-empty={html.replace(/<[^>]+>/g, '').trim() ? 'no' : 'yes'}
        onInput={(e) => {
          sync();
          const el = e.currentTarget;
          el.setAttribute('data-empty', el.textContent && el.textContent.trim() ? 'no' : 'yes');
        }}
        onBlur={sync}
        onPaste={(e) => {
          /* Pasted text arrives as plain words: the desk never imports a stranger's markup. */
          e.preventDefault();
          const text = e.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, text);
          sync();
        }}
      />
    </div>
  );
}
