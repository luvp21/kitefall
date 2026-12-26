import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Table, pixel, proportional } from "@astryxdesign/core/Table";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Settle } from "@lucasmarkes/hairline/react";
import { Bell, X } from "lucide-react";
import { useMemo } from "react";
import { useNow } from "../shared/agent";
import { YourStep } from "../shared/YourStep";
import { clock, comingUp, longTime, putOff, timeTaken, waitsFor, when } from "../shared/format";
import { Ask, State, StepLine } from "../shared/parts";
import { type Later, type Task, hasOpenStep, isLeftToUser, isOver, shownStatus } from "../shared/types";
import type { Act } from "./App";
import type { Place } from "./usePlace";
import { readyWords } from "../../../agent/src/left-to";

const WEEK_MS = 7 * 86_400_000;
type Filter = "all" | "done" | "unfinished";
const FILTERS: Record<Filter, (task: Task) => boolean> = { all: () => true, done: ({ status }) => status === "done", unfinished: ({ status }) => status === "failed" || status === "stopped" };
const matches = (task: Task, words: string) => `${task.title} ${task.note.text} ${task.result?.summary ?? ""}`.toLowerCase().includes(words.toLowerCase());

function Current({ task, act, onOpen }: { task: Task; act: Act; onOpen: () => void }) {
  const now = useNow(true);
  const step = task.steps.at(-1);
  return (
    <li data-status={task.status}>
      <div className="row"><button className="title" type="button" onClick={onOpen}>{task.title}</button>{step && <StepLine step={step} isOneLine />}<State status={shownStatus(task)} ready={readyWords(task).short} time={task.startedAt ? clock(timeTaken(task, now)) : undefined} /></div>
      {task.question && <Ask key={task.question.text} question={task.question} onAnswer={(answer) => act("/api/answer", { id: task.id, answer })} />}
    </li>
  );
}

export function Tasks({ tasks, later, place, act }: { tasks: Task[]; later: Later[]; place: Place; act: Act }) {
  const words = place.get("q") ?? "";
  const filter = (place.get("show") ?? "all") as Filter;
  const open = (id: string) => place.set("task", id);
  const current = tasks.filter((task) => !isOver(task));
  const past = useMemo(() => tasks.filter(isOver).reverse(), [tasks]);
  const rows = past.filter((task) => (FILTERS[filter] ?? FILTERS.all)(task) && matches(task, words));
  const week = past.filter((task) => shownStatus(task) === "done" && Date.now() - (task.endedAt ?? 0) < WEEK_MS);

  const left = tasks.filter(hasOpenStep);
  const daysPutOff = week.reduce((sum, task) => sum + task.putOffDays, 0);

  if (tasks.length + later.length === 0) {
    return (
      <main className="page none">
        <Settle className="figure" theme="auto" />
        <h1>Nothing here yet</h1>
        <p>Every job you hand over is kept here, with what was done and when.</p>
        <button className="btn yes" type="button" onClick={() => place.go("/")}>Hand something over</button>
      </main>
    );
  }
  return (
    <main className="page">
      <h1>{week.length > 0 ? `${week.length} ${week.length === 1 ? "thing" : "things"} off your mind this week` : "Your tasks"}</h1>
      {week.length > 0 && <p className="lead">{daysPutOff > 0 && `You had put them off for ${putOff(daysPutOff)} in all. `}Kitefall took {longTime(week.reduce((sum, task) => sum + timeTaken(task), 0))}.</p>}
      {left.length > 0 && <section className="left"><h2>Only these need you</h2><div>{left.map((task) => <YourStep key={task.id} task={task} hasTitle onTick={(isDone) => void act("/api/step", { id: task.id, isDone })} />)}</div></section>}
      {current.length > 0 && <section className="now"><h2>Now</h2><ul>{current.map((task) => <Current key={task.id} task={task} act={act} onOpen={() => open(task.id)} />)}</ul></section>}
      {later.length > 0 && (
        <section className="now"><h2>Later</h2><ul>{later.map((item) => (
          <li key={item.id}><div className="row">
            <span className="name">{item.reminder && <Bell size={14} strokeWidth={1.75} role="img" aria-label="Reminder" />} {item.title}</span><span className="muted name">{item.details}</span>
            <span className="time num">{item.moment ? waitsFor(item.moment, item.isOnce) : <>{item.next ? comingUp(item.next) : ""}{!item.isOnce && ", repeats"}</>}<button className="round small" type="button" onClick={() => void act("/api/not-later", { id: item.id })} aria-label={`Don’t do “${item.title}” later`} title="Remove"><X size={14} strokeWidth={1.75} /></button></span>
          </div></li>
        ))}</ul></section>
      )}
      <section>
        <div className="tools">
          <h2>Earlier</h2>
          <SegmentedControl label="Show" value={filter} onChange={(value) => place.set("show", value === "all" ? null : value, true)}>
            <SegmentedControlItem value="all" label="All" /><SegmentedControlItem value="done" label="Done" /><SegmentedControlItem value="unfinished" label="Not finished" />
          </SegmentedControl>
          <TextInput label="Search tasks" isLabelHidden type="search" placeholder="Search tasks" startIcon="search" value={words} onChange={(value) => place.set("q", value, true)} hasClear width={240} />
        </div>
        <Table
          data={rows} idKey="id" hasHover textOverflow="truncate" density="spacious"
          emptyState={<p className="muted empty">{past.length === 0 ? "Finished tasks land here" : "No task matches that"}</p>}
          columns={[
            { key: "title", header: "Task", width: proportional(5), renderCell: (task: Task) => <button className="title" type="button" onClick={() => open(task.id)}>{task.title}</button> },
            { key: "result", header: "Result", width: proportional(8), renderCell: (task: Task) => <span className="muted">{task.result?.summary || (isLeftToUser(task) ? task.result?.yourStep?.text : "Stopped before it was done")}</span> },
            { key: "status", header: "Status", width: pixel(160), renderCell: (task: Task) => <State status={shownStatus(task)} ready={readyWords(task).short} /> },
            { key: "took", header: "Took", width: pixel(72), align: "end", renderCell: (task: Task) => <span className="num muted">{task.startedAt ? clock(timeTaken(task)) : ""}</span> },
            { key: "when", header: "When", width: pixel(168), align: "end", renderCell: (task: Task) => <span className="num muted">{when(task.addedAt)}</span> },
          ]}
        />
      </section>
    </main>
  );
}
