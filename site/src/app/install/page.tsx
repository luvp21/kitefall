import type { Metadata } from "next";
import { Command } from "@/components/Command";
import { Contents } from "@/components/Contents";
import { Figure } from "@/components/Figure";
import { CONTENTS, PROBLEMS, STEPS } from "@/content/install";
import css from "./install.module.css";

export const metadata: Metadata = { title: "Install Kitefall", description: "Install Kitefall on Ubuntu or a Mac with two lines in a terminal." };

export default function Install() {
  return (
    <div className="page">
      <section className="opening container"><h1>Install Kitefall</h1><p className="lead">Two lines in a terminal, on Ubuntu or a Mac. It shows what it will add and asks first.</p></section>
      <div className={`${css.layout} container`}>
        <Contents items={CONTENTS} />
        <div>
          <ol className={css.steps}>
            {STEPS.map(({ id, title, text, lines, figure }) => (
              <li key={id} id={id}>
                <div className={css.words}><h2>{title}</h2><p>{text}</p></div>
                <div className={css.figure}><Figure name={figure} /></div>
                {lines && <Command lines={lines} />}
              </li>
            ))}
          </ol>
          <section className={css.problems} id="problems"><h2>If something’s off</h2><dl>{PROBLEMS.map(({ what, fix }) => <div key={what}><dt>{what}</dt><dd>{fix}</dd></div>)}</dl></section>
        </div>
      </div>
    </div>
  );
}
