"use client";

import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { PriceCheck } from "./PriceCheck";
import { VerdictCard } from "./VerdictCard";
import { useBhai } from "./useBhai";

const EXAMPLES = [
  "Blinkit pe earphones dikh rahe hain, ₹1,799 ke",
  "Trip ke liye ₹1 lakh ka Sony camera lena hai",
  "Sale mein ₹4,500 ke joote lene ka mann hai",
];

export function Chat() {
  const { messages, search, decision, isThinking, error, send, sendCart, reset } = useBhai();
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const hasStarted = messages.length > 0;

  useEffect(() => {
    if (hasStarted) end.current?.scrollIntoView({ block: "end" });
  }, [hasStarted, messages, decision, isThinking, search]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft;
    setDraft("");
    if (!(await send(text))) setDraft(text);
  }

  function pickCart(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void sendCart(file);
  }

  return (
    <div className="book">
      <header className="cover">
        <h1>Bada Bhai</h1>
        {hasStarted && <button type="button" onClick={reset}>Naya hisaab</button>}
      </header>

      <main className="page">
        {!hasStarted && (
          <section className="intro">
            <h2>Khareedne se pehle, bhai se pooch lo.</h2>
            <p>Batao kya lena hai aur kitne ka mil raha hai. Bhai do-teen sawaal poochega, phir seedha jawab dega.</p>
            <label className="cart-pick">
              <input type="file" accept="image/*" onChange={pickCart} />
              Cart ka screenshot dikhao
            </label>
            <p className="privacy">Address ya phone number dikh raha ho toh pehle crop kar lo. Photo save nahi hoti.</p>
            <ul>
              {EXAMPLES.map((example) => (
                <li key={example}><button type="button" onClick={() => send(example)}>{example}</button></li>
              ))}
            </ul>
          </section>
        )}

        <ol className="entries" aria-live="polite">
          {messages.map(({ role, content }, index) => (
            <li key={index} className={role === "user" ? "mine" : "bhai"}>
              <span className="who">{role === "user" ? "Aap" : "Bhai"}</span>
              <p>{content}</p>
            </li>
          ))}
          {isThinking && <li className="bhai thinking"><span className="who">Bhai</span><p>Soch raha hoon…</p></li>}
        </ol>

        <PriceCheck search={search} />
        {decision && <VerdictCard decision={decision} />}
        {error && <p className="error" role="alert">{error}</p>}
        <div ref={end} />
      </main>

      {decision ? (
        <div className="composer"><button type="button" className="again" onClick={reset}>Kuch aur poochna hai</button></div>
      ) : (
        <form className="composer" onSubmit={submit}>
          <label htmlFor="message" className="hidden">Bada Bhai ko batao</label>
          <input id="message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={600}
            autoComplete="off" enterKeyHint="send" placeholder={hasStarted ? "Jawab likho" : "Kya lena hai?"} />
          <button type="submit" disabled={isThinking || !draft.trim()}>Bhejo</button>
        </form>
      )}
    </div>
  );
}
