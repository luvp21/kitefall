import type { SearchState } from "./useBhai";
import { rupees } from "@/lib/verdict";

const SHOWN = 4;

export function PriceCheck({ search }: { search: SearchState }) {
  if (search.status === "idle") return null;
  if (search.status === "searching") return <p className="prices-note" role="status">Dukaanon mein daam dekh raha hoon…</p>;
  if (search.status !== "ok") return <p className="prices-note">Abhi live daam nahi mil paaye. Jawab aapki baaton pe hi hoga.</p>;
  if (search.offers.length === 0) return <p className="prices-note">Is cheez ke daam online nahi mile.</p>;
  const known = search.offers.filter((offer) => offer.isKnownStore);
  const offers = (known.length > 0 ? known : search.offers).toSorted((a, b) => Number(b.isSameModel) - Number(a.isSameModel) || a.priceInr - b.priceInr);
  const time = new Date(search.checkedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return (
    <section className="prices" aria-label="Mile hue daam">
      <h2>Daam, {time} baje tak</h2>
      <ul>
        {offers.slice(0, SHOWN).map((offer) => (
          <li key={offer.link}>
            <a href={offer.link} target="_blank" rel="noopener noreferrer">
              <span>{offer.title}<small>{offer.store}{offer.isSameModel && ", same model"}</small></span>
              <strong>{rupees(offer.priceInr)}</strong>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
