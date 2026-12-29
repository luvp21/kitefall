"use client";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Desk } from "./Desk";
import { type Live, useVisit } from "./useVisit";
import css from "./door.module.css";

const MOST_WANTS = 300;

function Waitlist({ live }: { live: Live }) {
  const [email, setEmail] = useState("");
  const [wants, setWants] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [joined, setJoined] = useState<string | null>(null);

  async function join(event: FormEvent) {
    event.preventDefault();
    if (isSending) return;
    setIsSending(true);
    if (await live.join(email.trim(), wants.trim())) setJoined(email.trim());
    setIsSending(false);
  }
  if (joined) return <section className={css.card} role="status"><h2>You’re on the list</h2><p>We’ll write to {joined} when there is a place for you.</p></section>;
  return (
    <section className={css.card} aria-label="Waitlist">
      <form onSubmit={join}>
        <label>Your email<input type="email" name="email" autoComplete="email" required maxLength={200} value={email} onChange={({ target }) => setEmail(target.value)} disabled={isSending} /></label>
        <label><span>What would you hand it first? You can leave this empty</span><input type="text" name="wants" maxLength={MOST_WANTS} placeholder="The electricity bill I keep forgetting" value={wants} onChange={({ target }) => setWants(target.value)} disabled={isSending} /></label>
        {live.trouble && <p className={css.trouble} role="alert">{live.trouble.text}</p>}
        <div className={css.send}><button className="btn btn--primary" type="submit" disabled={isSending}>{isSending ? "Adding you" : "Join the waitlist"}</button><p>We only use it to tell you about your place.</p></div>
      </form>
    </section>
  );
}

/** Whoever came with an invitation gets the live dashboard. Everyone else can ask for one. */
export function Door() {
  const live = useVisit();
  if (live.phase === "looking") return <div className={css.looking} aria-busy="true" />;
  if (live.phase !== "closed") return (
    <>
      <section className={`${css.opening} container`}><h1>What have you been putting off?</h1><p>Give it to Kitefall and watch it work on the real website.</p></section>
      <div className="container"><Desk live={live} /></div>
    </>
  );
  return (
    <>
      <section className={`${css.opening} container`}><h1>The live version is by invitation right now</h1><p>It runs on our own server, and there are only a few places. Leave your email to get one.</p></section>
      <div className={`${css.closed} container`}>
        <Waitlist live={live} />
        <section className={css.card}><h2>You don’t have to wait</h2><p>On your own laptop there is no list. You need Ubuntu or a Mac, and a Sarvam key.</p><p className="actions"><Link className="btn" href="/install">Install it</Link><Link className="btn" href="/showcase">See it work</Link></p></section>
      </div>
    </>
  );
}
