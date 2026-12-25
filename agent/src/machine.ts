import { readFile } from "node:fs/promises";
import { cpus, totalmem } from "node:os";

export type Machine = { cpu: number; memoryGb: number; totalGb: number; cores: number };
/** What the control page shows once a second. */
export type Health = Machine & { canRunCommands: boolean };
const GB = 1024 ** 3;

const times = () => cpus().reduce((sum, { times: { user, nice, sys, idle, irq } }) => ({ busy: sum.busy + user + nice + sys + irq, all: sum.all + user + nice + sys + irq + idle }), { busy: 0, all: 0 });

/** Reads how hard the laptop is working since the last call. */
export function watchMachine(): () => Promise<Machine> {
  let last = times();
  return async () => {
    const now = times();
    const cpu = now.all > last.all ? (now.busy - last.busy) / (now.all - last.all) : 0;
    last = now;
    const available = Number(/MemAvailable:\s+(\d+)/.exec(await readFile("/proc/meminfo", "utf8"))?.[1] ?? 0) * 1024;
    return { cpu: Math.round(cpu * 100), memoryGb: Number(((totalmem() - available) / GB).toFixed(1)), totalGb: Math.round(totalmem() / GB), cores: cpus().length };
  };
}
