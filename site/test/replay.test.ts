import { describe, expect, test } from "vitest";
import { coverOf, jobs } from "@/content/run";
import { type Job, START, advance, answer, clock, statusOf, viewOf } from "@/lib/replay";
import asking from "./asking-run.json";

const form: Job = { ...(asking as unknown as Omit<Job, "asks">), asks: [
  { at: 17, step: 8, text: "Tick “I confirm the details are correct”?" },
  { at: 24, step: 11, text: "Submit the form with “Submit application”?" },
] };
const train = jobs.find(({ id }) => id === "train")!;

describe("replaying a run", () => {
  test("stops at the first question until someone answers", () => {
    const later = advance(form, START, 500);
    expect(later.time).toBe(form.asks[0].at);
    expect(statusOf(form, later)).toBe("waiting");
    expect(advance(form, later, 500)).toBe(later);
  });
  test("hides the step that needs a yes until it gets one", () => {
    const waiting = advance(form, START, 500);
    expect(viewOf(form, waiting).steps.at(-1)?.text).toBe("Reading further down");
    expect(viewOf(form, answer(form, waiting, "yes")).steps.at(-1)?.text).toContain("I confirm");
  });
  test("finishes after both answers", () => {
    const first = answer(form, advance(form, START, 500), "yes");
    const second = answer(form, advance(form, first, 500), "yes");
    expect(statusOf(form, advance(form, second, 500))).toBe("done");
  });
  test("a no ends the job and the refused step never shows", () => {
    const refused = answer(form, advance(form, START, 500), "no");
    expect(statusOf(form, refused)).toBe("stopped");
    expect(viewOf(form, refused).steps.some(({ text }) => text.includes("I confirm"))).toBe(false);
    expect(advance(form, refused, 10)).toBe(refused);
  });
  test("an answer nobody asked for changes nothing", () => { expect(answer(train, START, "yes")).toBe(START); });
  test("a job without questions runs to its end", () => { expect(statusOf(train, advance(train, START, 500))).toBe("done"); });
  test("every job's data is in order and has its pictures", () => {
    for (const job of [...jobs, form]) {
      expect(job.steps.length).toBeGreaterThan(0);
      expect(job.steps.map(({ at }) => at)).toEqual(job.steps.map(({ at }) => at).toSorted((a, b) => a - b));
      expect(job.frames.every(([at]) => at <= job.seconds)).toBe(true);
      for (const { step, text } of job.asks) if (job.steps[step]) expect(text).toContain(/“(.*?)”/.exec(job.steps[step].text)?.[1]);
    }
  });
});
test("the internship form waits for a yes, and nothing in it was sent", () => {
  const real = jobs.find(({ id }) => id === "form")!;
  const waiting = advance(real, START, 500);
  expect(statusOf(real, waiting)).toBe("waiting");
  expect(statusOf(real, advance(real, answer(real, waiting, "yes"), 500))).toBe("done");
  expect(real.steps.some(({ kind, text }) => kind === "press" && /submit/i.test(text))).toBe(false);
});
test("every job has a cover picture", () => { for (const job of jobs) expect(job.frames.map(([, src]) => src)).toContain(coverOf(job)); });
test("writes times as minutes and seconds", () => { expect(clock(153)).toBe("2:33"); });
