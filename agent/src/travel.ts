import { isPublicUrl } from "./gate.ts";

/** Endings under which each name belongs to somebody else, such as co.in and gov.in. */
const SHARED_ENDING = /^(ac|co|com|edu|gen|gob|gov|gouv|ind|mil|net|nic|or|org|res)\.[a-z]{2}$/;

/** The part of an address that one owner has: pay.shop.co.in and www.shop.co.in are both shop.co.in. */
export function ownerOf(url: string): string {
  const { hostname } = new URL(url);
  if (/^[\d.]+$|:/.test(hostname)) return hostname;
  const parts = hostname.split(".");
  return parts.slice(SHARED_ENDING.test(parts.slice(-2).join(".")) ? -3 : -2).join(".");
}

const plainPage = (url: string) => { const { host, pathname, search, hash } = new URL(url); return `${host.replace(/^www\./, "")}${pathname.replace(/\/$/, "")}${search}${hash}`; };
export const isSamePage = (one: string, other: string) => URL.canParse(one) && URL.canParse(other) && plainPage(one) === plainPage(other);

type Options = { /** The user's own words. */ said: string; allowedLocal: readonly string[]; /** Null if they said something else instead of a yes or a no. */ ask: (what: string) => Promise<boolean | null> };

/**
 * Where a job may go in the user's own Chrome. Every website there knows them, and a page could try to send the job somewhere else
 * with what it has read. So it starts on one website, or on those the user named, and any other one needs their yes, once.
 */
export function createTravel({ said, allowedLocal, ask }: Options) {
  let allowed: ReadonlySet<string> = new Set();
  let refused: ReadonlySet<string> = new Set();
  const spoken = said.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const isNamed = (owner: string) => { const name = owner.split(".")[0].replace(/[^\p{L}\p{N}]+/gu, ""); return name.length > 2 && spoken.includes(name); };

  return {
    /** True if it was on this website already, or may go there without asking. */
    knows: (url: string) => URL.canParse(url) && (allowed.has(ownerOf(url)) || isNamed(ownerOf(url))),
    /** True if the job may be on this page. */
    async mayBeOn(url: string): Promise<boolean> {
      if (!isPublicUrl(url, allowedLocal)) return false;
      const owner = ownerOf(url);
      if (allowed.has(owner)) return true;
      if (refused.has(owner)) return false;
      const isFine = allowed.size === 0 || isNamed(owner) || await ask(`Go on to ${owner} in your own Chrome`);
      if (isFine) allowed = new Set([...allowed, owner]);
      else if (isFine === false) refused = new Set([...refused, owner]);
      return isFine === true;
    },
  };
}
