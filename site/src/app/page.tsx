import Image from "next/image";
import { Board } from "@/components/Board";
import { Get } from "@/components/Get";
import { Line } from "@/components/Line";
import { Moment } from "@/components/Moment";
import { CHORES, QUESTIONS, RULES } from "@/content/home";
import { headlineOn } from "@/lib/year";
import home from "../../public/shots/home.webp";
import css from "./home.module.css";

/** The headline goes by the date, so the page is made again every hour. */
export const revalidate = 3600;

export default function Home() {
  const { text, next } = headlineOn(new Date());
  return (
    <>
      <section className={`${css.hero} container`}>
        <Line year={next} />
        <div className={css.opening}>
          <h1>{text}</h1>
          <div><p className="lead">Send Kitefall what you’ve put off. Your laptop does it, and asks before anything final.</p><Get /></div>
        </div>
        <Board />
      </section>

      <section className="container">
        <div className={css.split}><h2>Send it like a note to yourself</h2><p className="lead">Remembered something on the way home? Message it to Kitefall on Telegram. It waits while your laptop is closed, and gets done when you open it.</p></div>
        <Moment />
      </section>

      <section className={`${css.chores} container`}>
        <div className={css.split}><h2>Done, not just written down</h2><p className="lead">Advice still leaves you with the work. Kitefall goes to the website or the folder and does it there.</p></div>
        <dl>{CHORES.map(({ say, done }) => <div key={say}><dt>“{say}”</dt><dd>{done}</dd></div>)}</dl>
      </section>

      <section className="container">
        <div className={css.split}><h2>Two months late, five minutes left</h2><p className="lead">Some things only you can do. Kitefall gets everything ready, and hangs up the one small step that’s left.</p></div>
        <Image className={css.wide} src={home} alt="Kitefall’s home screen: small steps hang from a line that sags under them, each with the minutes it takes and how long it was put off" sizes="(max-width: 90rem) 100vw, 1312px" />
      </section>

      <section className={`${css.rules} container`}>
        <div className={css.split}><h2>It stops where it matters</h2><p className="lead">The rule is in the code, so a page can’t talk Kitefall out of it.</p></div>
        <dl>{RULES.map(({ name, what }) => <div key={name}><dt>{name}</dt><dd>{what}</dd></div>)}</dl>
      </section>

      <section className={`${css.questions} container`}>
        <h2>Good to know</h2>
        <div>{QUESTIONS.map(({ ask, answer }) => <details key={ask} name="questions"><summary>{ask}</summary><p>{answer}</p></details>)}</div>
      </section>
    </>
  );
}
