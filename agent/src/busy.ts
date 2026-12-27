import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isMac } from "./system.ts";

const run = promisify(execFile);
const WITHIN_MS = 3000;
/** With S, a program that has ended still counts for the one that started it. */
const LIST = isMac ? ["-S", "-A", "-o", "pid=,ppid=,time="] : ["S", "-A", "-o", "pid=,ppid=,time="];

/** Reads times such as 1-02:03:04, 00:01:20 and 1:20.53. */
export function readSeconds(time: string): number {
  const [clock, days = "0"] = time.split("-").reverse();
  return clock.split(":").reduce((sum, part) => sum * 60 + Number(part), 0) + Number(days) * 86_400;
}

/** How long the processor has worked for a program and everything it started. Null if that can't be told. */
export async function busySeconds(pid: number): Promise<number | null> {
  const listed = await run("ps", LIST, { timeout: WITHIN_MS }).catch(() => null);
  if (!listed) return null;
  const rows = listed.stdout.trim().split("\n").map((line) => line.trim().split(/\s+/)).map(([id, parent, time]) => ({ id: Number(id), parent: Number(parent), seconds: readSeconds(time) }));
  const family = new Set([pid]);
  for (let size = 0; size !== family.size;) {
    size = family.size;
    for (const { id, parent } of rows) if (family.has(parent)) family.add(id);
  }
  return rows.filter(({ id }) => family.has(id)).reduce((sum, { seconds }) => sum + seconds, 0);
}
