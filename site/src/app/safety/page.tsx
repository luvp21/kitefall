import type { Metadata } from "next";
import { Figure } from "@/components/Figure";
import { LIMITS, PROTECTIONS } from "@/content/safety";
import { SITE } from "@/content/site";
import css from "./safety.module.css";

export const metadata: Metadata = { title: "Safety", description: "What Kitefall can reach, what it asks about first, what it never touches, and where its protection ends." };

export default function Safety() {
  return (
    <div className="page">
      <section className={`${css.opening} opening container`}><div><h1>Kept on a short string</h1><p className="lead">An agent that can use your laptop needs firm limits. These are Kitefall’s.</p></div><Figure name="padlock" /></section>
      <section className={`${css.list} container`}>{PROTECTIONS.map(({ id, title, text }) => <article key={id} id={id}><h2>{title}</h2><p>{text}</p></article>)}</section>
      <section className={`${css.limits} container`}><h2>Where it ends</h2><div><ul>{LIMITS.map((limit) => <li key={limit}>{limit}</li>)}</ul><p>All of this is in the <a href={`${SITE.repo}/tree/main/agent`}>source code</a>, if you’d like to check.</p></div></section>
    </div>
  );
}
