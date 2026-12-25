import Image from "next/image";
import Link from "next/link";
import { Board } from "@/components/Board";
import { Flight } from "@/components/Flight";
import { Said } from "@/components/Said";
import { Sky } from "@/components/Sky";
import { QUESTIONS, RULES } from "@/content/home";
import handed from "../../public/shots/handed.webp";
import panel from "../../public/shots/panel.webp";
import tasks from "../../public/shots/tasks.webp";
import yours from "../../public/shots/yours.webp";
import css from "./home.module.css";

export default function Home() {
  return (
    <>
      <Flight>
        <div className={`${css.hero} container`}>
          <h1><span>Let go.</span> <span>It gets done.</span></h1>
          <p className="lead">Say everything you’ve put off. Kitefall does it on your laptop.</p>
          <p className="actions"><Link className="btn btn--primary" href="/install">Install on Ubuntu</Link><Link className="btn" href="/showcase">Watch it work</Link></p>
          <Board />
        </div>
      </Flight>

      <Said />

      <section className="container">
        <div className={css.split}><h2>Two months late, five minutes left</h2><p className="lead">Some things only you can do. Kitefall gets everything ready, leaves you one small step, and brings it up each evening until you tick it off.</p></div>
        <Image className={css.wide} src={yours} alt="A finished letter to a landlord, marked: put off 2 months, down to 5 minutes, with one step left to tick" sizes="(max-width: 90rem) 100vw, 1312px" />
      </section>

      <section className={`${css.rules} container`}>
        <div className={css.split}><h2>It stops where it matters</h2><p className="lead">You just saw it wait for your yes. That rule is in the code, so a page can’t talk Kitefall out of it.</p></div>
        <dl>{RULES.map(({ name, what }) => <div key={name}><dt>{name}</dt><dd>{what}</dd></div>)}</dl>
      </section>

      <section className="container">
        <div className={css.split}>
          <h2>Hand over the page you’re on</h2>
          <div><p className="lead">A side panel in your own Chrome, with your own logins.</p><p className={css.small}>Turn on one page and Kitefall can use that site, and no other tab. <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>B</kbd> starts listening from anywhere.</p></div>
        </div>
        <figure className={css.dock}>
          <Image src={handed} alt="A form being filled in the user’s own tab" sizes="(max-width: 44rem) 1px, 950px" />
          <Image src={panel} alt="The Kitefall side panel, asking before it ticks a box on that page" sizes="(max-width: 44rem) 100vw, 380px" />
        </figure>
      </section>

      <section className="container">
        <div className={css.split}><h2>Every job, kept</h2><p className="lead">What was done, how long it took, and the window as it was left. It stays on your laptop.</p></div>
        <Image className={css.wide} src={tasks} alt="Kitefall’s task history, with one finished job open beside the list" sizes="(max-width: 90rem) 100vw, 1312px" />
      </section>

      <section className={`${css.questions} container`}>
        <h2>Good to know</h2>
        <div>{QUESTIONS.map(({ ask, answer }) => <details key={ask} name="questions"><summary>{ask}</summary><p>{answer}</p></details>)}</div>
      </section>

      <section className={css.close}>
        <Sky />
        <div className="container"><h2>What have you been putting off?</h2><p className="actions"><Link className="btn btn--primary" href="/install">Install on Ubuntu</Link></p></div>
      </section>
    </>
  );
}
