import type { Desk } from "./site.ts";
import { type Notice, noticeOf, options, pageOf, tableOf } from "./look.ts";

const SUBJECTS = ["Database Systems", "Operating Systems", "Computer Networks"];
const MOST = { internal: 30, exam: 70 };
let marks: readonly Record<string, string>[] = [];
let notice: Notice = null;

const whyNot = ({ roll, internal, exam }: Record<string, string>) =>
  marks.some((one) => one.roll === roll) ? `Roll number ${roll} already has marks.`
    : Number(internal) > MOST.internal ? `Internal marks can’t be more than ${MOST.internal}.`
    : Number(exam) > MOST.exam ? `Exam marks can’t be more than ${MOST.exam}.` : null;

export const marksOffice: Desk = {
  fields: ["roll", "name", "subject", "internal", "exam"],
  list: () => marks,
  save(given) {
    const why = whyNot(given);
    if (!why) marks = [...marks, given];
    notice = why ? { text: `${given.name} was not saved. ${why}`, isGood: false } : { text: `Marks of ${given.name} were saved.`, isGood: true };
  },
  page() {
    const told = noticeOf(notice);
    notice = null;
    return pageOf({ title: "Enter marks", header: "Riverside College, exam office", body: `${told}
  <section><h1>Enter marks</h1><form method="post">
    <label>Roll number<input name="roll" required inputmode="numeric" pattern="[0-9]+"></label><label>Student name<input name="name" required></label>
    <label class="wide">Subject<select name="subject" required>${options(SUBJECTS)}</select></label>
    <label>Internal marks, out of ${MOST.internal}<input name="internal" required inputmode="numeric" pattern="[0-9]+"></label><label>Exam marks, out of ${MOST.exam}<input name="exam" required inputmode="numeric" pattern="[0-9]+"></label>
    <button class="wide">Save marks</button>
  </form></section>
  <section><h2>${marks.length} saved</h2>${tableOf(["Roll", "Name", "Internal", "Exam", "Total"], marks.toReversed().map(({ roll, name, internal, exam }) => [roll, name, internal, exam, String(Number(internal) + Number(exam))]))}</section>` });
  },
};
