import { ArrowUp, FileText, Mic as MicIcon, Paperclip, X } from "lucide-react";
import { type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { useNow } from "./agent";
import { clock } from "./format";
import { type Attached, KINDS } from "./useAttached";
import type { Mic } from "./useMic";

type Props = { mic: Mic; attached: Attached; onTalk: () => void; onGive: (text: string) => Promise<boolean>; placeholder: string; hasAutoFocus?: boolean; tools?: ReactNode; /** What is in the box. It is kept outside, so it is still there when the screen around it changes. */ text: string; setText: (text: string) => void };

export function Listening({ mic }: { mic: Mic }) {
  const now = useNow(true);
  return (
    <>
      <button className="round" type="button" onClick={mic.cancel} aria-label="Cancel the recording"><X size={18} strokeWidth={1.75} /></button>
      <div className="listening">
        <span className="bars" aria-hidden="true">{mic.levels.map((level, index) => <i key={index} style={{ transform: `scaleY(${Math.max(0.08, level)})` }} />)}</span>
        <span className="num" role="timer">{clock(now - mic.startedAt)}</span>
      </div>
      <button className="round solid" type="button" onClick={mic.stop} aria-label="Send the recording" autoFocus><ArrowUp size={18} strokeWidth={1.75} /></button>
    </>
  );
}

function Files({ attached: { files, drop } }: { attached: Attached }) {
  return (
    <ul className="attached">
      {files.map(({ id, name, path }) => (
        <li key={id} data-sending={path === null}>
          <FileText size={16} strokeWidth={1.75} aria-hidden="true" /><span>{name}</span>
          <button className="round small" type="button" onClick={() => drop(id)} aria-label={`Leave out ${name}`} title="Leave it out"><X size={14} strokeWidth={1.75} /></button>
        </li>
      ))}
    </ul>
  );
}

export function Composer({ mic, attached, onTalk, onGive, placeholder, hasAutoFocus = false, tools, text, setText }: Props) {
  const [isGiving, setIsGiving] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const hasFiles = attached.files.length > 0;

  async function give() {
    const said = text.trim();
    if ((!said && !hasFiles) || isGiving || attached.isSending) return;
    setIsGiving(true);
    // What you wrote only goes away once it was taken.
    if (await onGive(said)) setText("");
    setIsGiving(false);
    box.current?.focus();
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void give();
  }

  function onPaste(event: ClipboardEvent) {
    if (event.clipboardData.files.length === 0) return;
    event.preventDefault();
    attached.add(event.clipboardData.files);
  }
  function onDrop(event: DragEvent) {
    event.preventDefault();
    setIsOver(false);
    attached.add(event.dataTransfer.files);
  }
  const hasFile = ({ dataTransfer }: DragEvent) => dataTransfer.types.includes("Files");
  const attach = <button className="round quiet" type="button" onClick={() => picker.current?.click()} aria-label="Attach a photo or file" title="Attach a photo or file"><Paperclip size={18} strokeWidth={1.75} /></button>;

  if (mic.phase === "listening") return <div className="composer"><Listening mic={mic} /></div>;
  if (mic.phase === "reading" || isGiving) return <div className="composer" role="status"><span className="busy">{mic.phase === "reading" ? "Listening back to what you said…" : "Sorting it into jobs…"}</span></div>;
  return (
    <form className="composer" data-tools={Boolean(tools)} data-files={hasFiles} data-over={isOver} onSubmit={(event) => { event.preventDefault(); void give(); }}
      onDragOver={(event) => { if (hasFile(event)) { event.preventDefault(); setIsOver(true); } }} onDragLeave={() => setIsOver(false)} onDrop={onDrop}>
      {hasFiles && <Files attached={attached} />}
      <input ref={picker} type="file" accept={KINDS} multiple hidden onChange={({ target }) => { attached.add(target.files ?? []); target.value = ""; }} />
      <textarea ref={box} rows={1} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} onPaste={onPaste} placeholder={hasFiles ? "What should happen with it?" : placeholder} aria-label="What should Kitefall do?" autoFocus={hasAutoFocus} />
      <div className="bar">
        {tools}
        {text.trim() && !hasFiles && <span className="hint"><kbd>Enter</kbd> hands it over</span>}
        <span className="ways">
          {attach}
          {hasFiles && !text.trim() && <button className="round quiet" type="button" onClick={onTalk} disabled={attached.isSending} aria-label="Say what to do with it" title="Say what to do with it"><MicIcon size={18} strokeWidth={1.75} /></button>}
          {text.trim() || hasFiles
            ? <button className="round solid" type="submit" disabled={attached.isSending} aria-label="Hand it over"><ArrowUp size={18} strokeWidth={1.75} /></button>
            : <button className="round solid" type="button" onClick={onTalk} aria-label="Talk"><MicIcon size={18} strokeWidth={1.75} /></button>}
        </span>
      </div>
    </form>
  );
}
