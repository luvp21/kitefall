import { Button } from "@astryxdesign/core/Button";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Figure } from "../Figure";
import { Qr } from "./Qr";
import type { Live } from "./useVisit";
import css from "./live.module.css";

/** The way in from a phone. A visit has its own link, and whoever opens it first owns that chat. */
export function PhoneCard({ live: { phase, visit, start } }: { live: Live }) {
  const phone = visit?.phone;
  return (
    <section className={css.phone} aria-labelledby="phone">
      {!phone && <div className={css.phoneFigure}><Figure name="phone" /></div>}
      {phone && !phone.isConnected && <div className={css.code}>{phone.link ? <Qr value={phone.link} label="QR code that opens Kitefall in Telegram" /> : <Skeleton width="100%" height="100%" />}</div>}
      <h2 id="phone">{phone?.isConnected ? "Your phone is connected" : "Do it from your phone"}</h2>
      <p>{phone?.isConnected ? "Send a task in the Telegram chat. It runs here, and the answer comes back to the chat."
        : phone ? "Scan it, press Start in Telegram, and send a task. The answer comes back to that chat."
        : "Send tasks in Telegram and get the answers there. No app of ours to install."}</p>
      {!phone && <Button label="Connect Telegram" size="lg" width="100%" onClick={() => void start()} isLoading={phase === "starting"} isDisabled={phase === "away" || phase === "looking"} />}
      {phone?.link && <Button label="Open Telegram on this device" size="lg" width="100%" href={phone.link} target="_blank" rel="noreferrer" />}
    </section>
  );
}
