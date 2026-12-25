import type { Offer } from "@/lib/offers";
import { type Decision, type Verdict, rupees } from "@/lib/verdict";

const STAMP: Record<Verdict, string> = { buy: "Le lo", switch: "Ye nahi, wo lo", wait: "Ruk jao", skip: "Chhod do" };

function OfferLink({ label, offer }: { label: string; offer: Offer }) {
  return (
    <a className="offer" href={offer.link} target="_blank" rel="noopener noreferrer">
      <span><small>{label}</small>{offer.title}<small>{offer.store}</small></span>
      <strong>{rupees(offer.priceInr)}</strong>
    </a>
  );
}

export function VerdictCard({ decision }: { decision: Decision }) {
  const { verdict, confidence, line, sameForLess, alternative } = decision;
  return (
    <section className={`verdict ${verdict}`} aria-label="Bhai ka faisla">
      <p className="stamp">{STAMP[verdict]}</p>
      <p className="line">{line}</p>
      <p className="sure">Bhai {Math.round(confidence * 100)}% sure hai</p>
      {sameForLess && <OfferLink label="Yahi cheez, kam daam" offer={sameForLess} />}
      {alternative && <OfferLink label="Sasta aur achhe reviews" offer={alternative} />}
    </section>
  );
}
