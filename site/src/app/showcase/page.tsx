import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ViewTransition } from "react";
import { jobs, coverOf } from "@/content/run";
import { NOTE } from "@/content/site";
import { clock } from "@/lib/replay";
import css from "./showcase.module.css";

export const metadata: Metadata = { title: "Showcase", description: "A real Kitefall run on an Ubuntu laptop: one Hinglish message, four jobs, every step and every result." };

export default function Showcase() {
  return (
    <div className="page">
      <section className="opening container">
        <h1>One message, four jobs</h1>
        <p className="lead">Open any job to scrub through its window and see each step.</p>
        <ul className={css.grid}>
          {jobs.map((job) => (
            <li key={job.id}>
              <Link href={`/showcase/${job.id}`}>
                <ViewTransition name={`job-${job.id}`} share="morph" default="none"><Image src={coverOf(job)} alt="" width={1200} height={640} sizes="(max-width: 60rem) 100vw, 640px" /></ViewTransition>
                <h2>{job.title}</h2>
                <p>{job.result}</p>
                <p className="num">{job.steps.length} steps in {clock(job.seconds)}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className={`${css.about} container`}>
        <h2>About this run</h2>
        <div>
          <blockquote>“{NOTE}”</blockquote>
          <p>Recorded on 25 December 2026. The message is a little shorter here than it was sent. The internship form is a practice page, and Asha is made up. The other jobs used the public web, so prices and timetables may have changed.</p>
          <p>Times leave out the wait for a yes. Commands and files were switched off on this laptop, so the few steps that tried them failed.</p>
        </div>
      </section>
    </div>
  );
}
