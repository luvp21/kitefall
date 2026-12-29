import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ViewTransition } from "react";
import { Clip } from "@/components/Clip";
import { CLIPS } from "@/content/films";
import { jobs, coverOf } from "@/content/run";
import { NOTE } from "@/content/site";
import { clock } from "@/lib/replay";
import css from "./showcase.module.css";

export const metadata: Metadata = { title: "Showcase", description: "Real Kitefall jobs on film: a train up to the payment page, a full Amazon cart, forms, slides and reports. And one run you can go through step by step." };

export default function Showcase() {
  return (
    <div className="page">
      <section className="opening container">
        <h1>Real jobs, on film</h1>
        <p className="lead">Each film is a real run, cut to about 15 seconds. Press one to watch it.</p>
      </section>
      {CLIPS.map(({ name, clips }) => (
        <section className={`${css.films} container`} key={name}>
          <h2>{name}</h2>
          <div className={css.pair}>{clips.map((clip) => <Clip key={clip.id} {...clip} />)}</div>
        </section>
      ))}
      <section className="container" id="run">
        <div className={css.split}><h2>One message, three jobs</h2><p className="lead">Open any job to scrub through its window and see each step.</p></div>
        <ul className={css.grid}>
          {jobs.map((job) => (
            <li key={job.id}>
              <Link href={`/showcase/${job.id}`}>
                <ViewTransition name={`job-${job.id}`} share="morph" default="none"><Image src={coverOf(job)} alt="" width={1200} height={640} sizes="(max-width: 60rem) 100vw, 420px" /></ViewTransition>
                <h3>{job.title}</h3>
                <p>{job.result}</p>
                <p className="num">{job.steps.length} steps in {clock(job.seconds)}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className={`${css.about} container`}>
        <h2>About these runs</h2>
        <div>
          <p>The films were recorded on 27 and 28 December 2026 on an Ubuntu laptop. Waiting is cut out, and the rest plays faster than it happened. Nothing was sent, bought or booked, and prices may have changed since.</p>
          <p>The train and the cart are from our own accounts, with names and contact details covered. In the others, Asha Verma and her files are made up, and a script answered Kitefall’s questions. In the Downloads film, the chat, the pointer and the folder are redrawn from the run.</p>
          <h3>The three jobs you can step through</h3>
          <blockquote>“{NOTE}”</blockquote>
          <p>Recorded on 25 December 2026. The message had a fourth job, which is left out here. Times leave out the wait for a yes. Commands and files were switched off on this laptop, so the few steps that tried them failed.</p>
        </div>
      </section>
    </div>
  );
}
