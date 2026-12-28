import { DatabaseSync } from "node:sqlite";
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

const TABLES = `
  CREATE TABLE IF NOT EXISTS laptops (
    id TEXT PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, person INTEGER UNIQUE, code_hash TEXT UNIQUE, code_until INTEGER, made INTEGER NOT NULL,
    note INTEGER, hinglish INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS kept (id INTEGER PRIMARY KEY, laptop TEXT NOT NULL REFERENCES laptops(id) ON DELETE CASCADE, sent_at INTEGER NOT NULL, sealed BLOB NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS kept_by_laptop ON kept (laptop, id);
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

  return {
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
        run("DELETE FROM laptops WHERE id = ?", earlier.id);
      }
      run("UPDATE laptops SET person = ?, code_hash = NULL, code_until = NULL WHERE id = ?", person, found.id);
      return { laptop: { ...found, person }, isMoved: earlier !== null };
    }),
    /** The laptop stays known, and can be connected again. */
    disconnect: (laptop: string) => together(() => {
      run("DELETE FROM kept WHERE laptop = ?", laptop);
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
    forgetBefore: (laptop: string, id: number) => run("DELETE FROM kept WHERE laptop = ? AND id < ?", laptop, id),
    drop: (laptop: string, ids: readonly number[]) => together(() => ids.reduce((sum, id) => sum + run("DELETE FROM kept WHERE laptop = ? AND id = ?", laptop, id), 0)),

    /** Clears what nobody came for. Returns whose messages were too old, and how many. */
    sweep: (): { person: number; count: number }[] => together(() => {
      const limit = now() - KEPT_DAYS * 24 * HOUR;
      const old = all("SELECT person, count(*) AS count FROM kept JOIN laptops ON laptops.id = kept.laptop WHERE sent_at < ? AND person IS NOT NULL GROUP BY person", limit);
      run("DELETE FROM kept WHERE sent_at < ?", limit);
      run("DELETE FROM laptops WHERE person IS NULL AND made < ?", now() - UNUSED_MS);
      return old.map(({ person, count }) => ({ person, count }));
    }),
    close: () => database.close(),
  };
}
export type Store = ReturnType<typeof openStore>;
