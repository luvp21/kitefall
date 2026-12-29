import Image from "next/image";
import Link from "next/link";
import { Board } from "@/components/Board";
import { Films } from "@/components/Films";
import { Get } from "@/components/Get";
import { Line } from "@/components/Line";
import { Known } from "@/components/Known";
import { PoweredBy } from "@/components/PoweredBy";
import { CHORES, QUESTIONS, RULES } from "@/content/home";
import { SITE } from "@/content/site";
import home from "../../public/shots/home.webp";
import css from "./home.module.css";

export default function Home() {
  return (
    <>
      <section className={`${css.hero} container`}>
        <Line />
        <div className={css.badge}><PoweredBy /></div>
        <div className={css.opening}>
          <h1>{SITE.headline.split(/(?<=\.) /).map((line) => <span key={line}>{line} </span>)}</h1>
          <div><p className="lead">Send it your everyday tasks like a note to yourself. Your laptop does them, and asks before anything final.</p><Get /></div>
        </div>
        <Board />
      </section>

      <section className="container">
        <div className={css.split}><h2>Send it like a note to yourself</h2><p className="lead">Remembered something on the way home? Message it to Kitefall on WhatsApp or Telegram. It waits while your laptop is closed, and gets done when you open it.</p></div>
      </section>

      <section className="container">
        <div className={css.split}><h2>It knows you, so it doesn’t ask</h2><p className="lead">Kitefall remembers who you are, who your people are and how you write. No question twice, and no [Your name] left for you to fill in.</p></div>
        <Known />
      </section>

      <section className={`${css.chores} container`}>
        <div className={css.split}><h2>Done, not just written down</h2><p className="lead">Advice still leaves you with the work. Kitefall goes to the website or the folder and does it there.</p></div>
        <Films />
        <dl>{CHORES.map(({ say, done }) => <div key={say}><dt>“{say}”</dt><dd>{done}</dd></div>)}</dl>
        <p className={`${css.more} actions`}><Link className="btn" href="/showcase">Watch more real jobs</Link></p>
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
