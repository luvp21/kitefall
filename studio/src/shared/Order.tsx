import { Check } from "lucide-react";
import { lengthOf } from "./format";
import type { Listed } from "./types";

const VIDEO = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})/;
const pictureOf = (url: string) => { const id = VIDEO.exec(url)?.[1]; return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null; };
const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Pages to look at one after the other, held on one thread. Only the next one asks for the user. */
export function Order({ list, onTick, isSmall = false }: { list: readonly Listed[]; onTick: (index: number, isDone: boolean) => void; isSmall?: boolean }) {
  const next = list.findIndex(({ doneAt }) => doneAt === null);
  return (
    <ol className="order" data-small={isSmall}>
      {list.map(({ url, title, by, why, seconds, doneAt }, index) => {
        const isDone = doneAt !== null;
        const picture = isSmall ? null : pictureOf(url);
        return (
          <li key={url} data-done={isDone} data-next={index === next}>
            <button className="tick" type="button" role="checkbox" aria-checked={isDone} aria-label={`Done: ${title}`} onClick={() => onTick(index, !isDone)}><Check size={12} strokeWidth={3} aria-hidden="true" /></button>
            <span className="place num" aria-hidden="true">{index + 1}</span>
            {picture && <img src={picture} alt="" width={160} height={90} loading="lazy" />}
            <div>
              <a href={url} target="_blank" rel="noreferrer">{title}</a>
              {why && <p>{why}</p>}
              <small className="num">{seconds ? `${lengthOf(seconds)}${by ? `, by ${by}` : ""}` : siteOf(url)}</small>
            </div>
            {!isSmall && index === next && <a className="btn yes" href={url} target="_blank" rel="noreferrer">{seconds ? "Watch" : "Open"}</a>}
          </li>
        );
      })}
    </ol>
  );
}
