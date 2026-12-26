import Image from "next/image";
import Link from "next/link";
import { Board } from "@/components/Board";
import { Flight } from "@/components/Flight";
import { Loose } from "@/components/Loose";
import { Said } from "@/components/Said";
import { CHORES, QUESTIONS, RULES, TOGETHER } from "@/content/home";
import handed from "../../public/shots/handed.webp";
import home from "../../public/shots/home.webp";
import lift from "../../public/shots/lift.webp";
import panel from "../../public/shots/panel.webp";
import ring from "../../public/shots/ring.webp";
import tandem from "../../public/shots/tandem.webp";
import tasks from "../../public/shots/tasks.webp";
import css from "./home.module.css";

const CARDS = {
  ring: { src: ring, alt: "A reminder card asking whether to call now or message, two minutes before the time" },
  lift: { src: lift, alt: "A card showing move 2 of 3 with the buttons Did it and I’m stuck" },
  tandem: { src: tandem, alt: "A 25 minute timer with your job on one side and Kitefall’s on the other" },
};

export default function Home() {
  return (
    <>
      <Flight>
        <div className={`${css.hero} container`}>
          <h1><span>Let go.</span> <span>It gets done.</span></h1>
          <p className="lead">Say everything you’ve put off. Kitefall does it on your laptop.</p>
          <p className="actions"><Link className="btn btn--primary" href="/install">Install Kitefall</Link><Link className="btn" href="/showcase">Watch it work</Link></p>
          <Board />
        </div>
      </Flight>

      <Said />

      <section className={`${css.chores} container`}>
        <div className={css.split}><h2>Done, not just written down</h2><p className="lead">Advice still leaves you with the work. Kitefall goes to the website or the folder and does it there.</p></div>
        <dl>{CHORES.map(({ say, done }) => <div key={say}><dt>“{say}”</dt><dd>{done}</dd></div>)}</dl>
      </section>

      <section className="container">
        <div className={css.split}><h2>Two months late, one minute left</h2><p className="lead">Some things only you can do. Kitefall gets everything ready, hangs up the one small step that’s left, and puts the quickest first.</p></div>
        <Image className={css.wide} src={home} alt="Kitefall’s home screen with four small steps hanging on a thread, the quickest first: an internship form, 1 minute left, put off 2 months" sizes="(max-width: 90rem) 100vw, 1312px" />
      </section>

      <section className={`${css.together} container`}>
        <h2>Starting is the hard part</h2>
        <ul>{TOGETHER.map(({ id, title, text }) => <li key={id}><div><h3>{title}</h3><p>{text}</p></div><Image src={CARDS[id].src} alt={CARDS[id].alt} sizes="(max-width: 60rem) 100vw, 760px" /></li>)}</ul>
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
        <div className={css.split}><h2>Every job, kept</h2><p className="lead">What was done, how long it took, and what’s still yours. It stays on your laptop.</p></div>
        <Image className={`${css.wide} ${css.fromLeft}`} src={tasks} alt="Kitefall’s task history, with the few steps that need you on top" sizes="(max-width: 90rem) 100vw, 1312px" />
      </section>

      <section className={`${css.questions} container`}>
        <h2>Good to know</h2>
        <div>{QUESTIONS.map(({ ask, answer }) => <details key={ask} name="questions"><summary>{ask}</summary><p>{answer}</p></details>)}</div>
      </section>

      <Loose />
    </>
  );
}
