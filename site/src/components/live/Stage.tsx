import { Button } from "@astryxdesign/core/Button";
import { Dialog } from "@astryxdesign/core/Dialog";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Download, Maximize2, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { type Live, fileAddress, shotAddress } from "./useVisit";
import { type Job, blocksOf, clock, isOver, labelOf } from "./visit";
import css from "./live.module.css";

const PICTURE_EVERY_MS = 800;
const LAST_STEPS = 4;

/** The job's Chrome window, live while it works. Null until it has opened a page. */
function usePicture({ id, status }: Job): string | null {
  const isLive = !["done", "failed", "stopped"].includes(status);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let [timer, count, isGone] = [0, 0, false];
    async function look() {
      const next = new Image();
      next.src = shotAddress(id, isLive ? count += 1 : -1);
      // Only a picture that has arrived takes the place of the last one, so nothing flickers.
      const isThere = await next.decode().then(() => true, () => false);
      if (isGone) return;
      if (isThere) setUrl(next.src);
      if (isLive) timer = window.setTimeout(() => void look(), PICTURE_EVERY_MS);
    }
    void look();
    return () => { isGone = true; clearTimeout(timer); };
  }, [id, isLive]);
  return url;
}

function Ask({ job: { id, question }, live }: { job: Job; live: Live }) {
  const [words, setWords] = useState("");
  if (!question) return null;
  const reply = (event: FormEvent) => { event.preventDefault(); if (words.trim()) void live.answer(id, words.trim()); };
  return (
    <div className={css.ask} role="group" aria-label="Kitefall asks">
      <p><b>{question.text}</b>{question.detail}</p>
      {question.kind === "question"
        ? <form onSubmit={reply}><TextInput label="Your answer" isLabelHidden value={words} onChange={setWords} placeholder="Your answer" size="lg" hasAutoFocus /><Button label="Answer" type="submit" variant="primary" size="lg" isDisabled={!words.trim()} /></form>
        : <div><Button label="Yes" variant="primary" size="lg" onClick={() => void live.answer(id, "yes")} /><Button label="No" size="lg" onClick={() => void live.answer(id, "no")} /></div>}
    </div>
  );
}

function Words({ text }: { text: string }) {
  return <div className={css.words}>{blocksOf(text).map(({ isItem, pieces }, at) => <p key={at} data-item={isItem || undefined}>{pieces.map(({ text: words, href }, index) => (href ? <a key={index} href={href} target="_blank" rel="noreferrer nofollow">{words}</a> : words))}</p>)}</div>;
}

function Answer({ job: { id, result, status } }: { job: Job }) {
  if (!result) return <div className={css.answer}><h3>{status === "stopped" ? "Stopped, and nothing was sent" : "This one didn’t work out"}</h3></div>;
  return (
    <div className={css.answer}>
      <h3>{result.summary}</h3>
      {result.files.length > 0 && <ul className={css.files}>{result.files.map((file) => <li key={file}><a href={fileAddress(id, file)} download><Download size={18} strokeWidth={1.75} aria-hidden="true" />{file.split("/").at(-1)}</a></li>)}</ul>}
      {result.left && (
        <div className={css.left}>
          <h4>{result.left.text}</h4>
          <p>{result.isDone ? "This part is for your laptop. There Kitefall opens it in your own Chrome, where you are signed in, and stops before anything final." : "It couldn’t finish this here. On your laptop it works in your own Chrome, with the websites you are signed in to."}</p>
          <p className="actions"><Link className="btn btn--primary" href="/install">Install to do this</Link><a className="btn" href="#login">How that works</a></p>
        </div>
      )}
      {result.details && <Words text={result.details} />}
    </div>
  );
}

/** One job: what it sees, what it does, what it asks and what came of it. */
export function Stage({ job, live, now }: { job: Job; live: Live; now: number }) {
  const picture = usePicture(job);
  const [isLarge, setIsLarge] = useState(false);
  const isEnded = isOver(job);
  const step = job.steps.at(-1);
  const time = job.startedAt ? clock((job.endedAt ?? now) - job.startedAt) : null;
  const alt = `What Kitefall sees in its Chrome${step ? `: ${step.text}` : ""}`;
  return (
    <article className={css.stage} data-status={job.status} data-left={Boolean(job.result?.left) || undefined}>
      <header>
        <h2>{job.title}</h2>
        <span className={css.status}>{labelOf(job)}{time && <time className="num">{time}</time>}</span>
        {!isEnded && <Button label="Stop" size="sm" onClick={() => void live.stop(job.id)} />}
      </header>
      <p className="sr" role="status">{labelOf(job)}</p>
      {isEnded && <Answer job={job} />}
      {picture && (
        <button className={css.screen} type="button" onClick={() => setIsLarge(true)} aria-label="Show the screen larger">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture} alt={alt} width={1440} height={900} /><span><Maximize2 size={16} strokeWidth={1.75} aria-hidden="true" />Larger</span>
        </button>
      )}
      <Ask key={job.question?.text} job={job} live={live} />
      {!isEnded && <ol className={css.steps} data-alone={!picture || undefined}>
        {job.steps.length === 0 ? <li>Reading what you need</li> : job.steps.slice(picture ? -LAST_STEPS : -2 * LAST_STEPS).map(({ text, at }) => <li key={`${at}${text}`}>{text}</li>)}
      </ol>}
      {isEnded && job.isChecked && <p className={css.checked}>A second agent compared this with what was asked before you saw it.</p>}
      <Dialog isOpen={isLarge} onOpenChange={setIsLarge} variant="fullscreen" aria-label="Kitefall’s screen">
        <div className={css.large}>
          <Button label="Close" isIconOnly icon={<X size={18} strokeWidth={1.75} />} onClick={() => setIsLarge(false)} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {picture && <img src={picture} alt={alt} width={1440} height={900} />}
          {!isEnded && step && <p>{step.text}</p>}
        </div>
      </Dialog>
    </article>
  );
}
