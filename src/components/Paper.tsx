// A4 sheet with the document; text can be edited in place before download or copy.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { copyDoc } from '../lib/docs';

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
      <div className="docbar">
        <span className="dt">{title}</span>
        <button type="button" onClick={onDownload}>Скачать Word</button>
        <button type="button" className="ghost" onClick={() => { const on = !editing; setEditing(on); setEdited(true); if (on) setTimeout(() => el.current?.focus(), 0); }}>{editing ? 'Готово' : 'Править текст'}</button>
        <button type="button" className="ghost" onClick={() => copyDoc(el.current?.innerHTML || '')}>Копировать</button>
      </div>
      {edited && (
        <p className="ednote">Текст можно менять прямо на листе: правки попадут в скачанный Word и в «Копировать», но не сохраняются в базе.{' '}
          <button type="button" className="linkbtn" onClick={() => { setEditing(false); setEdited(false); }}>Сбросить правки</button>
        </p>
      )}
      <div className="paperwrap"><div className="paper" ref={el} contentEditable={editing} suppressContentEditableWarning /></div>
    </section>
  );
});
