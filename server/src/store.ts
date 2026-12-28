import { DatabaseSync } from "node:sqlite";
import { type Entry, entries } from "../../agent/src/lists.ts";
import { type Seal, hashOf, newSecret } from "./seal.ts";

const HOUR = 60 * 60_000;
/** How long a link to connect a phone works. */
const LINK_WORKS_MS = HOUR;
/** A laptop that never got a phone is forgotten after this. */
const UNUSED_MS = 24 * HOUR;
export const KEPT_DAYS = 14;

export type Laptop = { id: string; /** Whose it is, as Telegram knows them. */ person: number | null; /** The message in their chat that lists what waits. */ note: number | null; isHinglish: boolean };
/** One update from Telegram, for one laptop. */
export type Kept = { id: number; sentAt: number; update: Record<string, any> };

/** Something to say in the chat at its time, if the laptop is off then. `ref` is the message or the laptop's own reminder it comes from. */
export type Reminder = { laptop: string; ref: string; at: number; title: string };
/** `isAlone` if its message holds nothing else to do. */
type Coming = { at: number; title: string; isAlone?: boolean };
const [WAITING, TOLD, DONE] = [0, 1, 2];

const TABLES = `
  CREATE TABLE IF NOT EXISTS laptops (
    id TEXT PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, person INTEGER UNIQUE, code_hash TEXT UNIQUE, code_until INTEGER, made INTEGER NOT NULL,
    note INTEGER, hinglish INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS kept (id INTEGER PRIMARY KEY, laptop TEXT NOT NULL REFERENCES laptops(id) ON DELETE CASCADE, sent_at INTEGER NOT NULL, sealed BLOB NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS kept_by_laptop ON kept (laptop, id);
  CREATE TABLE IF NOT EXISTS lists (laptop TEXT PRIMARY KEY REFERENCES laptops(id) ON DELETE CASCADE, version INTEGER NOT NULL, sealed BLOB NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS reminders (
    laptop TEXT NOT NULL REFERENCES laptops(id) ON DELETE CASCADE, ref TEXT NOT NULL, at INTEGER NOT NULL, state INTEGER NOT NULL DEFAULT 0, sealed BLOB NOT NULL, PRIMARY KEY (laptop, ref, at)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS reminders_by_time ON reminders (state, at);
  CREATE TABLE IF NOT EXISTS progress (one INTEGER PRIMARY KEY CHECK (one = 1), next INTEGER NOT NULL) STRICT;
`;
type Row = Record<string, any>;
const laptopOf = (row: Row | undefined): Laptop | null => (row ? { id: row.id, person: row.person, note: row.note, isHinglish: row.hinglish === 1 } : null);

/** Which laptop belongs to whom, and what still waits for it. Keys and codes are only kept as hashes. */
export function openStore(file: string, seal: Seal, now = Date.now) {
  const database = new DatabaseSync(file);
  database.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;");
  database.exec(TABLES);
  const run = (sql: string, ...values: (string | number | null | Uint8Array)[]) => Number(database.prepare(sql).run(...values).changes);
  const get = (sql: string, ...values: (string | number)[]) => database.prepare(sql).get(...values) as Row | undefined;
  const all = (sql: string, ...values: (string | number)[]) => database.prepare(sql).all(...values) as Row[];
  const keptOf = ({ id, sent_at: sentAt, sealed }: Row): Kept => ({ id, sentAt, update: seal.open(sealed) as Kept["update"] });

  /** All of it happens, or nothing does. */
  function together<Result>(work: () => Result): Result {
    if (database.isTransaction) return work();
    database.exec("BEGIN IMMEDIATE");
    try { const result = work(); database.exec("COMMIT"); return result; }
    catch (cause) { database.exec("ROLLBACK"); throw cause; }
  }

  const lists = (laptop: string): { version: number; entries: readonly Entry[] } => {
    const row = get("SELECT version, sealed FROM lists WHERE laptop = ?", laptop);
    return row ? { version: Number(row.version), entries: entries.parse(seal.open(row.sealed)) } : { version: 0, entries: [] };
  };
  const setLists = (laptop: string, version: number, update: readonly Entry[]) => void run("INSERT INTO lists (laptop, version, sealed) VALUES (?, ?, ?) ON CONFLICT (laptop) DO UPDATE SET version = excluded.version, sealed = excluded.sealed", laptop, version, seal.close(update));
  const remind = (laptop: string, ref: string, items: readonly Coming[]) => {
    for (const { at, title, isAlone = false } of items) run("INSERT OR IGNORE INTO reminders (laptop, ref, at, sealed) VALUES (?, ?, ?, ?)", laptop, ref, at, seal.close({ title, isAlone }));
  };
  /** Once the laptop has a message, its reminder is the laptop's own. */
  const dropReminders = (laptop: string) => void run("DELETE FROM reminders WHERE laptop = ? AND ref LIKE 'm%' AND NOT EXISTS (SELECT 1 FROM kept WHERE kept.laptop = reminders.laptop AND 'm' || kept.id = reminders.ref)", laptop);

  return {
    lists,
    /** False if someone else changed them since this version. */
    saveLists: (laptop: string, version: number, update: readonly Entry[]) => together(() => {
      if (lists(laptop).version !== version) return false;
      setLists(laptop, version + 1, update);
      return true;
    }),
    changeLists: (laptop: string, change: (now: readonly Entry[]) => readonly Entry[]) => together(() => {
      const { version, entries: before } = lists(laptop);
      const after = change(before);
      if (after !== before) setLists(laptop, version + 1, after);
      return after;
    }),
    remind,
    /** The laptop's own reminders, all of them. Returns those the user ticked off in the chat while it was off. */
    mirror: (laptop: string, items: readonly { id: string; title: string; times: readonly number[] }[]) => together(() => {
      const done = all("SELECT ref, at FROM reminders WHERE laptop = ? AND state = ? AND ref LIKE 'l%'", laptop, DONE).map(({ ref, at }) => ({ id: String(ref).slice(1), at: Number(at) }));
      run("DELETE FROM reminders WHERE laptop = ? AND ref LIKE 'l%'", laptop);
      for (const { id, title, times } of items) remind(laptop, `l${id}`, times.filter((at) => at > now()).map((at) => ({ at, title })));
      return done;
    }),
    due: (): Reminder[] => all("SELECT * FROM reminders WHERE state = ? AND at <= ? ORDER BY at LIMIT 100", WAITING, now()).map(({ laptop, ref, at, sealed }) => ({ laptop, ref, at: Number(at), title: (seal.open(sealed) as Coming).title })),
    told: ({ laptop, ref, at }: Pick<Reminder, "laptop" | "ref" | "at">) => void run("UPDATE reminders SET state = ? WHERE laptop = ? AND ref = ? AND at = ?", TOLD, laptop, ref, at),
    /** The user did it. A message that held nothing but this has no work left for the laptop. */
    tick: (laptop: string, ref: string, at: number) => together(() => {
      const row = get("SELECT sealed FROM reminders WHERE laptop = ? AND ref = ? AND at = ?", laptop, ref, at);
      const isAlone = row !== undefined && (seal.open(row.sealed) as Coming).isAlone === true;
      const isFound = run("UPDATE reminders SET state = ? WHERE laptop = ? AND ref = ? AND at = ?", DONE, laptop, ref, at) > 0;
      const left = Number(get("SELECT count(*) AS n FROM reminders WHERE laptop = ? AND ref = ? AND state <> ?", laptop, ref, DONE)?.n);
      if (isAlone && left === 0 && ref.startsWith("m")) run("DELETE FROM kept WHERE laptop = ? AND id = ?", laptop, Number(ref.slice(1)));
      return isFound;
    }),
    /** The same message with other words, as part of it is done. */
    rewrite: (laptop: string, { id, update }: Kept) => void run("UPDATE kept SET sealed = ? WHERE laptop = ? AND id = ?", seal.close(update), laptop, id),
    addLaptop(): string {
      const key = newSecret();
      run("INSERT INTO laptops (id, key_hash, made) VALUES (?, ?, ?)", newSecret(9), hashOf(key), now());
      return key;
    },
    byKey: (key: string) => laptopOf(get("SELECT * FROM laptops WHERE key_hash = ?", hashOf(key))),
    byPerson: (person: number) => laptopOf(get("SELECT * FROM laptops WHERE person = ?", person)),
    byId: (id: string) => laptopOf(get("SELECT * FROM laptops WHERE id = ?", id)),

    /** A code that connects a phone once. An earlier one stops working. */
    newCode(laptop: string): string {
      const code = newSecret(16);
      run("UPDATE laptops SET code_hash = ?, code_until = ? WHERE id = ?", hashOf(code), now() + LINK_WORKS_MS, laptop);
      return code;
    },
    /** The link goes on working for as long as the laptop shows it. */
    keepCode: (laptop: string) => void run("UPDATE laptops SET code_until = ?, made = ? WHERE id = ? AND code_hash IS NOT NULL", now() + LINK_WORKS_MS, now(), laptop),
    /** Gives the laptop with this code to a person. What waited for their earlier laptop moves along. */
    connect: (code: string, person: number): { laptop: Laptop; isMoved: boolean } | null => together(() => {
      const found = laptopOf(get("SELECT * FROM laptops WHERE code_hash = ? AND code_until > ? AND person IS NULL", hashOf(code), now()));
      if (!found) return null;
      const earlier = laptopOf(get("SELECT * FROM laptops WHERE person = ?", person));
      if (earlier) {
        run("UPDATE kept SET laptop = ? WHERE laptop = ?", found.id, earlier.id);
        run("UPDATE reminders SET laptop = ? WHERE laptop = ? AND ref LIKE 'm%'", found.id, earlier.id);
        const [theirs, own] = [lists(earlier.id).entries, lists(found.id)];
        if (theirs.length > 0) setLists(found.id, own.version + 1, [...theirs, ...own.entries].slice(0, 100));
        run("DELETE FROM laptops WHERE id = ?", earlier.id);
      }
      run("UPDATE laptops SET person = ?, code_hash = NULL, code_until = NULL WHERE id = ?", person, found.id);
      return { laptop: { ...found, person }, isMoved: earlier !== null };
    }),
    /** The laptop stays known, and can be connected again. */
    disconnect: (laptop: string) => together(() => {
      for (const table of ["kept", "lists", "reminders"]) run(`DELETE FROM ${table} WHERE laptop = ?`, laptop);
      run("UPDATE laptops SET person = NULL, note = NULL, made = ? WHERE id = ?", now(), laptop);
    }),
    /** The laptop is gone for good, with everything that waited for it. */
    forget: (laptop: string) => together(() => {
      run("DELETE FROM kept WHERE laptop = ?", laptop);
      run("DELETE FROM laptops WHERE id = ?", laptop);
    }),
    setNote: (laptop: string, note: number | null) => void run("UPDATE laptops SET note = ? WHERE id = ?", note, laptop),
    setHinglish: (laptop: string, isHinglish: boolean) => void run("UPDATE laptops SET hinglish = ? WHERE id = ?", isHinglish ? 1 : 0, laptop),

    /** The next update to ask Telegram for. */
    next: () => Number(get("SELECT next FROM progress")?.next ?? 0),
    setNext: (next: number) => void run("INSERT INTO progress (one, next) VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET next = excluded.next", next),
    together,

    /** False if it was kept already. */
    keep: (laptop: string, { id, sentAt, update }: Kept) => run("INSERT OR IGNORE INTO kept (id, laptop, sent_at, sealed) VALUES (?, ?, ?, ?)", id, laptop, sentAt, seal.close(update)) > 0,
    kept: (laptop: string, from = 0, most = 100) => all("SELECT * FROM kept WHERE laptop = ? AND id >= ? ORDER BY id LIMIT ?", laptop, from, most).map(keptOf),
    count: (laptop: string) => Number(get("SELECT count(*) AS n FROM kept WHERE laptop = ?", laptop)?.n),
    /** The laptop has dealt with everything before this one. */
    forgetBefore: (laptop: string, id: number) => { const count = run("DELETE FROM kept WHERE laptop = ? AND id < ?", laptop, id); if (count > 0) dropReminders(laptop); return count; },
    drop: (laptop: string, ids: readonly number[]) => together(() => { const count = ids.reduce((sum, id) => sum + run("DELETE FROM kept WHERE laptop = ? AND id = ?", laptop, id), 0); dropReminders(laptop); return count; }),

    /** Clears what nobody came for. Returns whose messages were too old, and how many. */
    sweep: (): { person: number; count: number }[] => together(() => {
      const limit = now() - KEPT_DAYS * 24 * HOUR;
      const old = all("SELECT person, count(*) AS count FROM kept JOIN laptops ON laptops.id = kept.laptop WHERE sent_at < ? AND person IS NOT NULL GROUP BY person", limit);
      run("DELETE FROM kept WHERE sent_at < ?", limit);
      // What a message still has to remind of goes with it, and what was told long ago too.
      run("DELETE FROM reminders WHERE ref LIKE 'm%' AND NOT EXISTS (SELECT 1 FROM kept WHERE kept.laptop = reminders.laptop AND 'm' || kept.id = reminders.ref)");
      run("DELETE FROM reminders WHERE state <> ? AND at < ?", WAITING, limit);
      run("DELETE FROM laptops WHERE person IS NULL AND made < ?", now() - UNUSED_MS);
      return old.map(({ person, count }) => ({ person, count }));
    }),
    close: () => database.close(),
  };
}
export type Store = ReturnType<typeof openStore>;
