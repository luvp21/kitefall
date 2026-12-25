"use client";

import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { type CapturedCart, CLOSE_URL } from "./BubblePanel";
import { PriceCheck } from "./PriceCheck";
import { VerdictCard } from "./VerdictCard";
import { MicIcon, SpeakerIcon, StopIcon } from "./icons";
import { shrinkImage } from "./shrinkImage";
import { type Choice, goalContext, savingChoices } from "@/lib/savings";
import { rupees } from "@/lib/verdict";
import { DecisionBar } from "./DecisionBar";
import { SavingsBook } from "./SavingsBook";
import { useSavings } from "./useSavings";
import { useBhai } from "./useBhai";
import { type VoiceState, useVoice } from "./useVoice";

const EXAMPLES = [
  "Blinkit pe earphones dikh rahe hain, ₹1,799 ke",
  "Trip ke liye ₹1 lakh ka Sony camera lena hai",
  "Sale mein ₹4,500 ke joote lene ka mann hai",
];

const PLACEHOLDER: Partial<Record<VoiceState, string>> = { recording: "Sun raha hoon… khatam ho toh dabao", listening: "Samajh raha hoon…" };

/** With a cart, this is the panel over a shopping app. Without one, it is the website. */
export function Chat({ cart }: { cart?: CapturedCart }) {
  const onReply = (text: string) => void voice.say(text);
  const savings = useSavings();
  const [logged, setLogged] = useState<{ id: string; amountInr: number } | null>(null);
  const { messages, facts, search, decision, isThinking, error, setError, send, sendCart, reset } = useBhai(onReply, goalContext(savings.book));
  const voice = useVoice((text) => void sayToBhai(text), setError, Boolean(cart));
  const [draft, setDraft] = useState("");
  const page = useRef<HTMLElement>(null);
  const hasStarted = messages.length > 0;
  const hasSentCart = useRef(false);

  useEffect(() => {
    if (!cart || hasSentCart.current) return;
    hasSentCart.current = true;
    void sendCart(async () => cart.image);
  }, [cart, sendCart]);

  useEffect(() => {
    // Follows what he says. Prices load below it without moving the page.
    const spoken = page.current?.querySelectorAll(".entries li, .verdict, .logged, .error");
    spoken?.[spoken.length - 1]?.scrollIntoView({ block: "nearest" });
  }, [messages, decision, isThinking, logged, error]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDraft("");
    await sayToBhai(draft);
  }

  /** If sending fails, the words go back in the box so nothing has to be repeated. */
  async function sayToBhai(text: string) {
    voice.hush();
    if (!(await send(text))) setDraft(text);
  }

  function logSaving({ how, amountInr }: Choice) {
    const id = crypto.randomUUID();
    if (savings.add({ id, how, amountInr, product: facts.product ?? "Saamaan" })) setLogged({ id, amountInr });
    else setError("Is phone mein bachat save nahi ho paayi.");
  }

  function undoSaving(id: string) {
    if (savings.remove(id)) setLogged(null);
  }

  function startOver() {
    voice.cancel();
    setLogged(null);
    reset();
  }

  function pickCart(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    voice.cancel();
    void sendCart(() => shrinkImage(file));
  }

  return (
    <div className="book">
      <header className="cover">
        <h1>Bada Bhai</h1>
        <div className="cover-actions">
          {hasStarted && !cart && <button type="button" onClick={startOver} disabled={isThinking}>Naya hisaab</button>}
          <button type="button" className="icon" onClick={voice.toggleSpeaker} aria-pressed={voice.isSpeakerOn} aria-label="Bhai ki awaaz">
            <SpeakerIcon isOn={voice.isSpeakerOn} />
          </button>
          {cart && <a href={CLOSE_URL}>Band karo</a>}
        </div>
      </header>

      <main className="page" ref={page}>
        {!hasStarted && !cart && (
          <section className="intro">
            <h2>Khareedne se pehle, bhai se pooch lo.</h2>
            <p>Batao kya lena hai aur kitne ka mil raha hai. Bhai do-teen sawaal poochega, phir seedha jawab dega.</p>
            <label className="cart-pick">
              <input type="file" accept="image/*" onChange={pickCart} />
              Cart ka screenshot dikhao
            </label>
            <p className="privacy">Address ya phone number dikh raha ho toh pehle crop kar lo. Photo save nahi hoti.</p>
            <SavingsBook showEntries />
            <ul className="examples">
              {EXAMPLES.map((example) => (
                <li key={example}><button type="button" onClick={() => { voice.cancel(); void sayToBhai(example); }}>{example}</button></li>
              ))}
            </ul>
          </section>
        )}

        {cart && (
          <details className="seen">
            <summary>Bhai ne kya dekha</summary>
            <p>{cart.hidden > 0 ? "Address, number aur payment wali jagah phone par hi chhupa di." : "Chhupane layak kuch nahi mila."}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- it is already in memory */}
            <img src={cart.image} alt="Aapki cart, private details chhupi hui" />
          </details>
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
        {logged && (
          <div className="logged">
            <p role="status">{rupees(logged.amountInr)} bachat khate mein jud gaye. <button type="button" onClick={() => undoSaving(logged.id)}>Wapas lo</button></p>
            <SavingsBook />
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </main>

      {decision ? (
        <DecisionBar choices={logged ? [] : savingChoices(decision, facts.priceInr)} isBubble={Boolean(cart)} onChoose={logSaving} onRestart={startOver} />
      ) : (
        <form className="composer" onSubmit={submit}>
          <label htmlFor="message" className="hidden">Bada Bhai ko batao</label>
          <input id="message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={600} readOnly={voice.state !== "idle"}
            autoComplete="off" enterKeyHint="send" placeholder={PLACEHOLDER[voice.state] ?? (hasStarted ? "Jawab likho ya bolo" : "Kya lena hai?")} />
          {draft.trim() && voice.state === "idle" ? (
            <button type="submit" disabled={isThinking}>Bhejo</button>
          ) : (
            <button type="button" className={`mic ${voice.state}`} onClick={voice.toggleMic} disabled={isThinking || voice.state === "listening"}
              aria-label={voice.state === "recording" ? "Bolna khatam" : "Bol ke batao"}>
              {voice.state === "recording" ? <StopIcon /> : <MicIcon />}
            </button>
          )}
        </form>
      )}
    </div>
  );
}
