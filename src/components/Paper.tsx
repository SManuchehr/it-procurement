// A4 sheet with the document; text can be edited in place before download or copy.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { copyDoc } from '../lib/docs';
import { btn, cx } from '../ui';

export interface PaperHandle { html: () => string; edited: () => boolean }

interface Props { title: ReactNode; html: string; onDownload: () => void; resetKey?: unknown }

export const Paper = forwardRef<PaperHandle, Props>(function Paper({ title, html, onDownload, resetKey }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [edited, setEdited] = useState(false);

  // Show the generated document unless the user has changed the text on the sheet.
  useEffect(() => { if (!edited && el.current) el.current.innerHTML = html; }, [html, edited]);
  // Another document (other stage or movement): drop manual edits.
  useEffect(() => { setEdited(false); setEditing(false); }, [resetKey]);
  useImperativeHandle(ref, () => ({ html: () => el.current?.innerHTML || '', edited: () => edited }), [edited]);

  return (
    <section>
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <span className="mr-auto font-semibold">{title}</span>
        <button type="button" onClick={onDownload}>Скачать Word</button>
        <button type="button" className={btn.ghost} onClick={() => { const on = !editing; setEditing(on); setEdited(true); if (on) setTimeout(() => el.current?.focus(), 0); }}>{editing ? 'Готово' : 'Править текст'}</button>
        <button type="button" className={btn.ghost} onClick={() => copyDoc(el.current?.innerHTML || '')}>Копировать</button>
      </div>
      {edited && (
        <p className="mt-0 mb-2.5 rounded-sm border-l-4 border-l-acc bg-card px-3 py-2 text-sm">Текст можно менять прямо на листе: правки попадут в скачанный Word и в «Копировать», но не сохраняются в базе.{' '}
          <button type="button" className={btn.link} onClick={() => { setEditing(false); setEdited(false); }}>Сбросить правки</button>
        </p>
      )}
      <div className="overflow-x-auto rounded-[10px] bg-desk p-[clamp(10px,2vw,22px)]">
        {/* "paper" is the hook for PAPERCSS: the document's own print styles, shared with Word */}
        <div ref={el} className={cx('paper mx-auto min-h-[420px] max-w-[794px] bg-white p-[clamp(18px,4vw,48px)] leading-[1.35] text-black shadow-[0_2px_0_rgba(0,0,0,.15)]', editing && 'cursor-text outline-3 outline-offset-4 outline-acc outline-dashed')} contentEditable={editing} suppressContentEditableWarning />
      </div>
    </section>
  );
});
