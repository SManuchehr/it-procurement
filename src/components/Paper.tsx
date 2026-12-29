// A4 sheet with the document; text can be edited in place before download or copy.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, Download, FileText, Pencil, Printer, Send } from 'lucide-react';
import { copyDoc, printDoc } from '../lib/docs';
import { nameOf, ownTpl, pdfFile, save, tplFile, type Sheet } from '../lib/send';
import { toast } from '../lib/store';
import { openSend } from './SendDialog';
import { btn, cx } from '../ui';

export interface PaperHandle { html: () => string; edited: () => boolean }

interface Props { title: ReactNode; html: string; onDownload: () => void; resetKey?: unknown; /** Scroll the sheet inside the window height (when it stands beside a form). */ fit?: boolean; /** What it is: names the files. When the user has an own Word template for it, printing the standard sheet would give another document. */ doc: Sheet; /** The text left the application as PDF. */ onOut?: () => void }

export const Paper = forwardRef<PaperHandle, Props>(function Paper({ title, html, onDownload, resetKey, fit, doc, onOut }, ref) {
  const own = ownTpl(doc), [busy, setBusy] = useState(false);
  const pdf = () => pdfFile([el.current?.innerHTML || html], nameOf(doc));
  const savePdf = async () => { setBusy(true); try { save([await pdf()]); onOut?.(); } catch { toast('PDF не получился: проверьте интернет и повторите', 6000); } finally { setBusy(false); } };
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
        <h3 className="mr-auto max-sm:basis-full">{title}</h3>
        {!own && <button type="button" onClick={() => printDoc(el.current?.innerHTML || '')}><Printer size={16} />Печать</button>}
        {!own && <button type="button" disabled={busy} onClick={savePdf}><FileText size={16} />{busy ? 'Готовлю…' : 'PDF'}</button>}
        <button type="button" onClick={onDownload}><Download size={16} />Word</button>
        <button type="button" onClick={() => openSend({ title: doc.t + (doc.no ? ' № ' + doc.no : doc.who ? ', ' + doc.who : ''), to: doc.to, files: async () => { const f = own ? tplFile(doc) : await pdf(); onOut?.(); return [f]; } })}><Send size={16} />Отправить</button>
        <button type="button" className={editing ? btn.quiet : btn.icon} aria-label={editing ? 'Закончить правку' : 'Править текст'} title="Править текст на листе" onClick={() => { const on = !editing; setEditing(on); setEdited(true); if (on) setTimeout(() => el.current?.focus(), 0); }}>{editing ? <><Check size={16} />Готово</> : <><Pencil size={16} /></>}</button>
        <button type="button" className={btn.icon} aria-label="Копировать документ" title="Копировать" onClick={() => copyDoc(el.current?.innerHTML || '')}><Copy size={16} /></button>
      </div>
      {edited && (
        <p className="mt-0 mb-2.5 rounded-lg bg-waitbg px-3 py-2 text-xs">Текст можно менять прямо на листе: правки попадут в печать, PDF, Word и отправку, но не сохраняются в базе.{' '}
          <button type="button" className={btn.link} onClick={() => { setEditing(false); setEdited(false); }}>Сбросить правки</button>
        </p>
      )}
      <div className={cx('overflow-auto rounded-xl bg-desk p-[clamp(10px,1.6vw,20px)]', fit && 'xl:max-h-[calc(100dvh-5.5rem)]')} tabIndex={0} aria-label="Документ">
        {/* "paper" is the hook for PAPERCSS: the document's own print styles, shared with Word */}
        <div ref={el} className={cx('paper mx-auto min-h-[420px] max-w-[794px] bg-white p-[clamp(18px,4vw,48px)] leading-[1.35] text-black shadow-[0_2px_10px_rgb(12_18_40/.16)]', editing && 'cursor-text outline-2 outline-offset-4 outline-acc outline-dashed')} contentEditable={editing} suppressContentEditableWarning />
      </div>
    </section>
  );
});
