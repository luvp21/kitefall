import type { Details } from "../details.ts";
import type { Health } from "../machine.ts";
import type { Upcoming } from "../routines.ts";
import type { Learned, Lifter, Pair } from "../server.ts";
import type { Settings } from "../settings.ts";
import type { Task, Tasks } from "../tasks.ts";

/** Everything the board on the laptop can do, for the pages in the chat. */
export type Office = {
  tasks: Pick<Tasks, "list" | "answer" | "stop" | "again" | "carryOn" | "tickStep" | "tickListed" | "forget">;
  later: { list: () => readonly Upcoming[]; remove: (id: string) => void };
  settings: { get: () => Settings; set: (update: Partial<Settings>) => Promise<Settings> };
  mine: Pick<Details, "list" | "all" | "set" | "add">;
  learned: Learned;
  lift: Lifter & { startOn: (goal: string) => void };
  tandem: Pair;
  tell: (id: string, text: string) => boolean;
  openList: (task: Task) => Promise<boolean>;
  machine: () => Promise<Health>;
  /** The number of whoever the open reminder is about. */
  saveNumber: (number: string) => Promise<boolean>;
};
