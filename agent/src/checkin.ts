import { Cron } from "croner";
import type { Task } from "./tasks.ts";

/** Done by Kitefall, except for one small thing only the user can do. Nearest deadline first, then the oldest. */
export const openSteps = (tasks: readonly Task[]) =>
  tasks.filter(({ status, result, stepDoneAt }) => status === "done" && result?.yourStep && stepDoneAt === null).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.addedAt - b.addedAt);

/** Everything that would go nowhere without the user: small steps left to them, and questions they haven't answered. */
export const needsUser = (tasks: readonly Task[]) => [...tasks.filter(({ status }) => status === "waiting"), ...openSteps(tasks)];

/** Comes back once a day at a time the user picked. An empty time means never. */
export function createCheckIn(onTime: () => void) {
  let clock: Cron | null = null;
  return {
    setTime(time: string) {
      clock?.stop();
      const [hour, minute] = time.split(":").map(Number);
      clock = time ? new Cron(`${minute} ${hour} * * *`, { unref: true }, onTime) : null;
    },
    stop: () => clock?.stop(),
  };
}
