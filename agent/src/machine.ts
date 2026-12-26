import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { cpus, totalmem } from "node:os";
import { promisify } from "node:util";
import { SYSTEM, isMac, readVmStat } from "./system.ts";

export type Machine = { cpu: number; memoryGb: number; totalGb: number; cores: number };
/** What the control page shows once a second. */
export type Health = Machine & { /** The chat the user can write from while they are out. */ phone: string | null; canRunCommands: boolean; system: typeof SYSTEM; /** Chrome goes on with the extension it loaded, also after Kitefall was updated. */ isExtensionOld: boolean };
const GB = 1024 ** 3;

const times = () => cpus().reduce((sum, { times: { user, nice, sys, idle, irq } }) => ({ busy: sum.busy + user + nice + sys + irq, all: sum.all + user + nice + sys + irq + idle }), { busy: 0, all: 0 });

async function usedMemory(): Promise<number> {
  if (isMac) return readVmStat((await promisify(execFile)("/usr/bin/vm_stat", { timeout: 2000 })).stdout);
  return totalmem() - Number(/MemAvailable:\s+(\d+)/.exec(await readFile("/proc/meminfo", "utf8"))?.[1] ?? 0) * 1024;
}

/** Reads how hard the laptop is working since the last call. */
export function watchMachine(): () => Promise<Machine> {
  let last = times();
  return async () => {
    const now = times();
    const cpu = now.all > last.all ? (now.busy - last.busy) / (now.all - last.all) : 0;
    last = now;
    return { cpu: Math.round(cpu * 100), memoryGb: Number(((await usedMemory()) / GB).toFixed(1)), totalGb: Math.round(totalmem() / GB), cores: cpus().length };
  };
}
