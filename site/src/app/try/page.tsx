import type { Metadata } from "next";
import Link from "next/link";
import { Command } from "@/components/Command";
import { Figure } from "@/components/Figure";
import { Desk } from "@/components/live/Desk";
import { DATA, HERE_AND_THERE, LOGIN_STEPS, PROMISES } from "@/content/live";
import css from "./try.module.css";

export const metadata: Metadata = { title: "Try it live", description: "Give Kitefall a task and watch it work on the real website, from this page or from Telegram. No account needed." };

export default function Try() {
  return (
    <div className="page">
      <section className={`${css.opening} container`}><h1>What have you been putting off?</h1><p>Give it to Kitefall and watch it work on the real website.</p></section>
      <div className="container"><Desk /></div>

      <section className={`${css.login} container`} id="login">
        <div className={css.head}><h2>Needs your login? Your laptop takes over</h2><p className="lead">Nobody should sign in on someone else’s server. So that part runs in your own Chrome, where you are signed in already.</p></div>
        <ol>{LOGIN_STEPS.map(({ title, text, figure, lines }) => <li key={title}><Figure name={figure} /><div><h3>{title}</h3><p>{text}</p></div>{lines && <Command lines={lines} />}</li>)}</ol>
        <div className={css.scroll}><table>
          <caption className="sr">What happens here, and what your laptop adds</caption>
          <thead><tr><th scope="col">Task</th><th scope="col">Here</th><th scope="col">On your laptop as well</th></tr></thead>
          <tbody>{HERE_AND_THERE.map(({ task, here, there }) => <tr key={task}><th scope="row">{task}</th><td data-label="Here">{here}</td><td data-label="On your laptop as well">{there}</td></tr>)}</tbody>
        </table></div>
        <p className="actions"><Link className="btn btn--primary" href="/install">Install Kitefall</Link></p>
      </section>

      <section className={`${css.data} container`} id="data">
        <div className={css.head}><h2>Where your data goes, and when it’s gone</h2><p className="lead">This server is ours, so don’t send anything secret here. On your laptop, your data stays with you, except for what a job has to read.</p></div>
        {DATA.map(({ id, title, rows }) => (
          <div className={css.scroll} key={id}><table>
            <caption>{title}</caption>
            <thead><tr><th scope="col">What</th><th scope="col">Where it goes</th><th scope="col">How long</th></tr></thead>
            <tbody>{rows.map(({ what, where, until }) => <tr key={what}><th scope="row">{what}</th><td data-label="Where it goes">{where}</td><td data-label="How long">{until}</td></tr>)}</tbody>
          </table></div>
        ))}
        <div className={css.promises}><Figure name="padlock" /><dl>{PROMISES.map(({ title, text }) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl></div>
        <p className="note">Every limit, and where it ends, is on the <Link href="/safety">safety page</Link>.</p>
      </section>
    </div>
  );
}
