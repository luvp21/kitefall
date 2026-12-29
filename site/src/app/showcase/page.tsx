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

export const metadata: Metadata = { title: "Showcase", description: "Real Kitefall jobs on film: a train up to the payment page, a full Amazon cart, forms, slides and reports. And four you can go through step by step." };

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
        <div className={css.split}><h2>Four jobs, step by step</h2><p className="lead">Open any job to scrub through its window and see each step.</p></div>
        <ul className={css.grid}>
          {jobs.map((job) => (
            <li key={job.id}>
              <Link href={`/showcase/${job.id}`}>
                <ViewTransition name={`job-${job.id}`} share="morph" default="none"><Image src={coverOf(job)} alt="" width={1200} height={640} sizes="(max-width: 60rem) 100vw, 640px" /></ViewTransition>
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
          <h3>The four jobs you can step through</h3>
          <blockquote>“{NOTE}”</blockquote>
          <p>The first three ran together on 25 December 2026, from a slightly longer version of this message. Commands and files were switched off on the laptop that day, so the few steps that tried them failed. The internship form was recorded on its own on 28 December, on a real company’s page, for the made-up Asha Verma. Times leave out the wait for an answer.</p>
        </div>
      </section>
    </div>
  );
}
