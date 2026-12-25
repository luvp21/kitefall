"use client";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Fragment, ViewTransition, useEffect, useRef, useState } from "react";
import { PHRASES, jobs, coverOf } from "@/content/run";
import { NOTE } from "@/content/site";
import { clock } from "@/lib/replay";
import css from "./Said.module.css";

/** Cuts the note at the words that became jobs. */
function cutNote() {
  return jobs.reduce<{ id?: string; text: string }[]>((parts, { id }) => {
    const [before, after] = (parts.at(-1)?.text ?? "").split(PHRASES[id]);
    return after === undefined ? parts : [...parts.slice(0, -1), { text: before }, { id, text: PHRASES[id] }, { text: after }];
  }, [{ text: NOTE }]);
}
const PARTS = cutNote();

/** The note stays in place while its jobs scroll past, and the words behind each one light up. */
export function Said() {
  const list = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(jobs[0].id);
  useEffect(() => {
    const watcher = new IntersectionObserver((entries) => { for (const { isIntersecting, target } of entries) if (isIntersecting) setActive((target as HTMLElement).dataset.job ?? ""); }, { rootMargin: "-45% 0px -45%" });
    list.current?.querySelectorAll("[data-job]").forEach((item) => watcher.observe(item));
    return () => watcher.disconnect();
  }, []);
  return (
    <section className={`${css.said} container`}>
      <div className={css.note}>
        <h2>One breath, four jobs</h2>
        <blockquote>“{PARTS.map(({ id, text }, index) => <Fragment key={index}>{id ? <a href={`#job-${id}`} data-active={id === active}>{text}</a> : text}</Fragment>)}”</blockquote>
      </div>
      <ol className={css.jobs} ref={list}>
        {jobs.map((job) => (
          <li key={job.id} id={`job-${job.id}`} data-job={job.id} data-active={job.id === active}>
            <Link href={`/showcase/${job.id}`}>
              <ViewTransition name={`job-${job.id}`} share="morph" default="none"><Image src={coverOf(job)} alt={`The job’s window: ${job.title}`} width={1200} height={640} sizes="(max-width: 60rem) 100vw, 720px" /></ViewTransition>
              <span className={css.title}><b>{job.title}</b><span className="num">{clock(job.seconds)}</span></span>
              <span className={css.result}>{job.result}</span>
              <span className={css.more}>Watch this job <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true" /></span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
