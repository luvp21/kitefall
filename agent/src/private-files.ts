import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { isMac } from "./system.ts";

/** Keys that don't start with a dot. On a Mac, a file that ends in .key is a presentation. */
const KEYS = new RegExp(`^id_(rsa|dsa|ecdsa|ed25519)|\\.(kdbx?|pem|p12|pfx|ppk|jks|keystore${isMac ? "" : "|key"})$`, "i");
/** Programs of others, with thousands of files. Nothing in there is the user's own. */
const PASSED_OVER = "node_modules";
const MOST_SEEN = 30_000;
const MOST_PRIVATE = 400;

/** Names that start with a dot are where programs keep passwords, sign-ins and keys. */
export const isPrivate = (name: string) => name.startsWith(".") || KEYS.test(name);
export type PrivatePart = { path: string; isFolder: boolean };

/** Everything in a folder that stays out of sight. Read again before every command, as names can change. */
export async function findPrivate(folder: string): Promise<PrivatePart[]> {
  let seen = 0;
  const lookIn = async (inner: string): Promise<PrivatePart[]> => {
    const entries = await readdir(join(folder, inner), { withFileTypes: true }).catch((cause: NodeJS.ErrnoException) => { if (cause.code === "EACCES" || cause.code === "ENOENT") return []; throw cause; });
    seen += entries.length;
    if (seen > MOST_SEEN) throw new Error("There are too many files in that folder. Choose a folder inside it");
    // A link leads nowhere in the sandbox, unless it stays in this folder. Then what it leads to is looked at by itself.
    const own = entries.filter((entry) => !entry.isSymbolicLink()).map((entry) => ({ path: join(inner, entry.name), isFolder: entry.isDirectory(), name: entry.name }));
    const inside = await own.filter(({ name, isFolder }) => isFolder && !isPrivate(name) && name !== PASSED_OVER).reduce<Promise<PrivatePart[]>>(async (sofar, { path }) => [...await sofar, ...await lookIn(path)], Promise.resolve([]));
    return [...own.filter(({ name }) => isPrivate(name)).map(({ path, isFolder }) => ({ path, isFolder })), ...inside];
  };
  const found = await lookIn("");
  if (found.length > MOST_PRIVATE) throw new Error("There are too many hidden files in that folder. Choose a folder inside it");
  return found;
}
