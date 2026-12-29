import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JobPlayer } from "@/components/JobPlayer";
import { findJob, jobs } from "@/content/run";
import css from "../showcase.module.css";

type Props = { params: Promise<{ job: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => jobs.map(({ id }) => ({ job: id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const job = findJob((await params).job);
  return job ? { title: job.title, description: job.result } : {};
}

export default async function JobPage({ params }: Props) {
  const job = findJob((await params).job);
  if (!job) notFound();
  const next = jobs[(jobs.indexOf(job) + 1) % jobs.length];
  return (
    <div className="page">
      <section className="opening container">
        <Link className={css.back} href="/showcase#run"><ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />All three jobs</Link>
        <h1>{job.title}</h1>
        <p className="lead" style={{ maxWidth: "62ch" }}>{job.result}</p>
        <JobPlayer key={job.id} job={job} />
      </section>
      <section className={`${css.next} container`}><Link href={`/showcase/${next.id}`}><h2>Next: {next.title}</h2><ArrowRight size={32} strokeWidth={1.5} aria-hidden="true" /></Link></section>
    </div>
  );
}
