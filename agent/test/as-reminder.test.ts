import assert from "node:assert/strict";
import { test } from "node:test";
import { asReminder } from "../src/split.ts";

const job = { is_reminder: false, repeat: "now" as const, date: "", due: null as string | null, time: "", in_minutes: 0, opens: "" };

test("who asks to be reminded on a day gets a reminder, also if the model called it work", () => {
  assert.deepEqual(asReminder("remind me on 5 january to pay the fee", [{ ...job, due: "2027-01-05" }]), [{ ...job, due: "2027-01-05", is_reminder: true, repeat: "once", date: "2027-01-05" }]);
  assert.equal(asReminder("5 january ko fees bharna yaad dilana", [{ ...job, date: "2027-01-05" }])[0].is_reminder, true);
});

test("work stays work without those words, without a time, or next to other work", () => {
  for (const [said, jobs] of [["pay the fee by 5 january", [{ ...job, due: "2027-01-05" }]], ["remind me to pay the fee", [job]], ["remind me at 8 and find a train", [{ ...job, time: "20:00" }, job]]] as const) assert.deepEqual(asReminder(said, jobs), jobs);
});
