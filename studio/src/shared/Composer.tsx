import { ArrowUp, Mic as MicIcon, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { useNow } from "./agent";
import { clock } from "./format";
import type { Mic } from "./useMic";

type Props = { mic: Mic; onTalk: () => void; onGive: (text: string) => Promise<boolean>; placeholder: string; hasAutoFocus?: boolean; tools?: ReactNode };

function Listening({ mic }: { mic: Mic }) {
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

export function Composer({ mic, onTalk, onGive, placeholder, hasAutoFocus = false, tools }: Props) {
  const [text, setText] = useState("");
  const [isGiving, setIsGiving] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  async function give() {
    const said = text.trim();
    if (!said || isGiving) return;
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

  if (mic.phase === "listening") return <div className="composer"><Listening mic={mic} /></div>;
  if (mic.phase === "reading" || isGiving) return <div className="composer" role="status"><span className="busy">{mic.phase === "reading" ? "Listening back to what you said…" : "Sorting it into jobs…"}</span></div>;
  return (
    <form className="composer" data-tools={Boolean(tools)} onSubmit={(event) => { event.preventDefault(); void give(); }}>
      <textarea ref={box} rows={1} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} placeholder={placeholder} aria-label="What should Kitefall do?" autoFocus={hasAutoFocus} />
      <div className="bar">
        {tools}
        {text.trim()
          ? <button className="round solid" type="submit" aria-label="Hand it over"><ArrowUp size={18} strokeWidth={1.75} /></button>
          : <button className="round solid" type="button" onClick={onTalk} aria-label="Talk"><MicIcon size={18} strokeWidth={1.75} /></button>}
      </div>
    </form>
  );
}
