import { setTimeout } from "node:timers/promises";
import { type Bench, describeChange, lastLines, readChecks } from "./bench.ts";
import { deletesFiles, describeDelete, isOwnCleanup, isPrivateField, isPublicUrl, needsYes } from "./gate.ts";
import { readVideo, writeTranscript } from "./lecture.ts";
import { type Listed, createLinks } from "./links.ts";
import { type Language, withoutDashes } from "./language.ts";
import type { PluginTool } from "./plugins.ts";
import { canPreview, makePreview } from "./preview.ts";
import { type Details, canKeep, carriesDetails } from "./details.ts";
import { type Message, type Move, WORK_MODEL, nextMove } from "./sarvam.ts";
import { search } from "./search.ts";
import { inPlainPlaces, readText, run, workPath, writeFile } from "./sandbox.ts";
import type { Surface } from "./surface.ts";
import type { Skill } from "./skills.ts";
import type { StepKind } from "./tasks.ts";
import { NEEDS_SANDBOX, TOOLS, instructions } from "./tools.ts";
import { type Video, describe, findVideos, readDetails, videoId } from "./youtube.ts";

const MAX_STEPS = 45;
const WRAP_UP_AFTER = 18;
const MAX_TOKENS = 3_000_000;
const SETTLE_MS = 600;
const MAX_OUTPUT = 6000;
const SHOW_OUTPUT_EVERY_MS = 250;
const MAX_PAGES_AT_ONCE = 5;
const ENOUGH_LOOKUPS = 4;
const MAX_LOOKUPS = 9;

/** `canSkip` marks tidying up, which can be left undone. */
export type Question = { kind: "approve" | "question" | "takeover"; text: string; detail?: string; canSkip?: boolean };
export type Reporter = {
  step: (kind: StepKind, text: string, detail?: string) => void;
  /** Puts a file change, a test result or a command's output where the user can see it. */
  show: (part: Partial<Bench>) => void;
  /** Keeps pages in the order the user should look at them. */
  list: (pages: Listed[]) => void;
  /** Resolves with the user's answer. For approvals, "yes" is the only yes. */
  ask: (question: Question) => Promise<string>;
};
export type Result = { isDone: boolean; summary: string; details: string; files: string[]; yourStep?: { text: string; minutes: number } | null };
type Context = { folder: string; language: Language; canRunCommands: boolean; isHandedOver: boolean; openSurface: () => Promise<Surface>; allowedLocal: readonly string[]; report: Reporter; signal: AbortSignal; skills: readonly Skill[]; plugins: readonly PluginTool[]; details: Details; readPages: (urls: string[]) => Promise<string>; savePages: (pages: Buffer[]) => Promise<void>; /** False if the user is busy, so nothing was opened. */ openTabs: (urls: string[]) => Promise<boolean> };

const words = (value: unknown) => (typeof value === "string" ? value : "");
const told = (value: unknown) => withoutDashes(words(value));
const short = (value: string, length = 70) => (value.length > length ? `${value.slice(0, length - 1)}…` : value);
const KEEP_PRIVATE = "Not done: that has the user's own details in it. Leave them out.";
const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");
const REFUSED = "The user said NO. It was not done. Do not try it another way. Finish, or carry on with the rest.";

const MAX_STEP_MINUTES = 60;
function readYourStep({ your_step: text, your_minutes: minutes }: Record<string, unknown>): Result["yourStep"] {
  if (!told(text)) return null;
  return { text: told(text), minutes: Math.min(MAX_STEP_MINUTES, Math.max(1, Math.round(Number(minutes)) || 1)) };
}

export async function doTask(task: string, { folder, language, canRunCommands, isHandedOver, openSurface, allowedLocal, report, signal, skills, plugins, details, readPages, savePages, openTabs }: Context): Promise<Result> {
  // With the sandbox blocked, offering these would only waste steps on certain failures.
  const ownTools = canRunCommands ? TOOLS : TOOLS.filter((tool) => !NEEDS_SANDBOX.includes(tool.function.name));
  const tools = [...ownTools, ...plugins.map(({ tool }) => tool)];
  // Their saved details may be typed into forms, which wait for a yes, but never put in an address, a search or a plugin.
  const isCarrying = (value: unknown) => carriesDetails(typeof value === "string" ? value : JSON.stringify(value) ?? "", details.list());
  const nameOf = (path: string) => inPlainPlaces(folder, path).replace(/^\/work\//, "");
  let lookups = 0;
  /** More reading rarely changes the answer, but it always makes the user wait. */
  async function lookUp(find: () => Promise<string>): Promise<string> {
    lookups += 1;
    if (lookups > MAX_LOOKUPS) return "No more searching or reading for this task. Finish with what you have, and say what you could not confirm.";
    const found = await find();
    return lookups > ENOUGH_LOOKUPS ? `${found}\n\n(You have read enough. Decide now unless something essential is missing.)` : found;
  }
  const lookUpVideo = async (id: string) => { const video = await readDetails(id, signal); links.trustVideos([video]); return video; };
  const links = createLinks({ said: task, allowedLocal, lookUpVideo });
  let hasOpenedTabs = false;
  let isSureOfLinks = false;
  let isShown = false;
  let ownFiles: ReadonlySet<string> = new Set();
  /** A video's page says little as text, so YouTube is asked about it instead. */
  async function readAll(addresses: string[]): Promise<string> {
    const ids = addresses.flatMap((url) => videoId(url) ?? []);
    const pages = addresses.filter((url) => !videoId(url));
    const videos = ids.map((id) => readDetails(id, signal).then((video) => { links.trustVideos([video]); return describe(video); }, (cause: Error) => `## ${id}\n(${cause.message})`));
    return (await Promise.all([...videos, ...(pages.length > 0 ? [readPages(pages)] : [])])).join("\n\n");
  }
  let surface: Surface | null = null;
  const getSurface = async () => (surface ??= await openSurface());
  const isApproved = async (what: string, detail?: string, canSkip = false) => (await report.ask({ kind: "approve", text: what, ...(detail ? { detail } : {}), ...(canSkip ? { canSkip } : {}) })) === "yes";
  const elementNumber = (value: unknown) => { if (typeof value !== "number" || !Number.isInteger(value)) throw new Error("Give the element's number"); return value; };

  async function press(action: "click" | "enter", element: unknown): Promise<string> {
    const page = await getSurface();
    const number = elementNumber(element);
    const facts = await page.facts(number);
    const name = short(facts.label || "this button", 50);
    const reason = needsYes(action, facts);
    if (reason && !(await isApproved(reason))) return REFUSED;
    report.step("press", action === "click" ? `Pressing “${name}”` : "Pressing Enter");
    if (await page.press(action, number, Boolean(reason) || Boolean(facts.form?.isSearch))) return "Done.";
    if (!(await isApproved(`Send this form with “${name}”`))) return REFUSED;
    await page.press(action, number, true);
    return "Done, with the user's yes.";
  }

  async function save(path: string, before: string | null, after: string): Promise<string> {
    const name = short(nameOf(path), 60);
    report.step("file", `${before === null ? "Writing" : "Changing"} ${name}`);
    const { code, output } = await writeFile(folder, path, after, signal);
    if (code !== 0) return `Could not write it: ${output}`;
    if (before === null) ownFiles = new Set([...ownFiles, nameOf(path).replace(/^\.\//, "")]);
    const change = describeChange(name, before, after);
    if (change) report.show({ change });
    return "Written.";
  }

  async function show(path: string) {
    const pages = await makePreview(folder, path, signal);
    await savePages(pages);
    report.show({ pages: { count: pages.length, at: Date.now() } });
    isShown = true;
  }

  /** Plugins work outside the sandbox with the user's accounts, so whatever isn't marked as only reading needs a yes. */
  async function usePlugin({ plugin, label, isReadOnly, call }: PluginTool, args: Record<string, unknown>): Promise<string> {
    const what = `${plugin}: ${label}`;
    if ((!isReadOnly || isCarrying(args)) && !(await isApproved(`Use ${what}`, short(JSON.stringify(args, null, 2), 2000)))) return REFUSED;
    report.step("plugin", what, short(JSON.stringify(args), 300));
    return call(args, signal);
  }

  const actions: Record<string, (args: Record<string, unknown>) => Promise<string>> = {
    async search({ query, kind }) {
      if (isCarrying(query)) return KEEP_PRIVATE;
      report.step("search", `Searching for “${short(words(query), 60)}”`);
      return lookUp(async () => { const found = await search(words(query), kind === "products" ? "products" : "web", signal); links.trust(found); return found; });
    },
    async find_videos({ query, inside }) {
      if (isCarrying(query) || isCarrying(inside)) return KEEP_PRIVATE;
      report.step("search", words(query).trim() ? `Looking on YouTube for “${short(words(query), 60)}”` : "Looking through a YouTube channel");
      return lookUp(async () => { const { text: found, videos } = await findVideos(words(query), words(inside), signal); links.trustVideos(videos); return found; });
    },
    async read_pages({ urls }) {
      const addresses = (Array.isArray(urls) ? urls : []).map(words).filter((url) => isPublicUrl(url, allowedLocal)).slice(0, MAX_PAGES_AT_ONCE);
      if (addresses.some(isCarrying)) return KEEP_PRIVATE;
      if (addresses.length === 0) return "Give the addresses of public websites.";
      report.step("web", addresses.length === 1 ? `Reading ${siteOf(addresses[0])}` : `Reading ${addresses.length} pages at once`, addresses.map(siteOf).join(", "));
      return lookUp(() => readAll(addresses));
    },
    async open_url({ url }) {
      if (!isPublicUrl(words(url), allowedLocal)) return "Not allowed. Only public websites can be opened.";
      if (isCarrying(url)) return KEEP_PRIVATE;
      report.step("web", `Opening ${siteOf(words(url))}`);
      await (await getSurface()).open(words(url));
      return "Opened.";
    },
    click: ({ element }) => press("click", element),
    press_enter: ({ element }) => press("enter", element),
    async type_text({ element, text: value }) {
      const page = await getSurface();
      const facts = await page.facts(elementNumber(element));
      if (isPrivateField(facts)) return "This field is private. Use hand_over so the user can fill it in.";
      report.step("type", `${short(facts.label || "Field", 40)}: ${short(words(value), 40)}`);
      await page.fill(elementNumber(element), words(value));
      return "Typed.";
    },
    async choose({ element, option }) {
      const page = await getSurface();
      const { label } = await page.facts(elementNumber(element));
      report.step("type", `${short(label || "Option", 40)}: ${short(words(option), 40)}`);
      await page.choose(elementNumber(element), words(option));
      return "Chosen.";
    },
    async scroll_down() {
      report.step("web", "Reading further down");
      await (await getSurface()).scroll();
      return "Scrolled.";
    },
    async run_command({ command, purpose }) {
      const line = words(command);
      if (deletesFiles(line) && !isOwnCleanup(inPlainPlaces(folder, line), ownFiles) && !(await isApproved(describeDelete(inPlainPlaces(folder, line)), line, true))) return REFUSED;
      report.step("command", short(words(purpose).trim() || "Running a command", 60), short(line, 1000));
      let shownAt = 0;
      const onOutput = (soFar: string) => {
        if (Date.now() - shownAt < SHOW_OUTPUT_EVERY_MS) return;
        shownAt = Date.now();
        report.show({ output: lastLines(soFar) });
      };
      const { code, output, timedOut } = await run(folder, line, { signal, onOutput });
      const checks = readChecks(output);
      report.show({ output: lastLines(output), ...(checks ? { checks } : {}) });
      return `${timedOut ? "Stopped: it took too long" : `Exit code ${code}`}\n${output.slice(-MAX_OUTPUT)}`;
    },
    async edit_file({ path, find, replace }) {
      const before = await readText(folder, words(path), signal);
      if (before === null) return "There is no such file.";
      const parts = words(find) ? before.split(words(find)) : [];
      if (parts.length !== 2) return parts.length > 2 ? "That text appears more than once. Give more of the text around it." : "That text isn't in the file. Read the file again.";
      return save(words(path), before, parts.join(words(replace)));
    },
    async write_file({ path, content }) {
      return save(words(path), await readText(folder, words(path), signal).catch(() => ""), words(content));
    },
    async transcribe({ path }) {
      report.step("file", `Listening to ${short(nameOf(words(path)), 50)}`);
      const onProgress = (done: number, all: number) => report.show({ output: `Heard ${done} of ${all} parts` });
      const { file, text: said } = await writeTranscript(folder, words(path), { signal, onProgress });
      report.show({ output: lastLines(said) });
      return `Saved as ${file}:\n${said}`;
    },
    async read_video({ url }) {
      const id = videoId(words(url));
      if (!id) return "Give the link of one YouTube video.";
      report.step("file", "Reading everything said in the video");
      const onProgress = (done: number, all: number) => report.show({ output: `Heard ${done} of ${all} parts` });
      const { file, text: said } = await readVideo(folder, id, { signal, onProgress });
      return `Saved as ${file}:\n${said}`;
    },
    async open_tabs({ tabs }) {
      if (isCarrying(tabs)) return KEEP_PRIVATE;
      const { list, unsure } = await links.read(tabs);
      if (unsure.length > 0 && !isSureOfLinks) {
        // The agent gets one chance to use real links, so the user isn't asked about ones it made up.
        isSureOfLinks = true;
        return `Nothing was opened, because these links didn't come from a search or from the user: ${unsure.join(" ")}\nSearch for the exact pages (kind products has shop links) and call open_tabs with those. Only if the user truly needs these ones, call it again as it is, and they will be asked.`;
      }
      const needsAnswer = isHandedOver ? list.map(({ url }) => url) : unsure;
      if (needsAnswer.length > 0 && !(await isApproved(`Open ${needsAnswer.length === 1 ? "this page" : `these ${needsAnswer.length} pages`} in your browser`, needsAnswer.join("\n")))) return REFUSED;
      report.list(list);
      if (hasOpenedTabs) return "The list is changed. The tabs were open already, so nothing was opened again.";
      report.step("web", list.length === 1 ? `Opening ${short(list[0].title, 50)} for you` : `Opening ${list.length} tabs for you, in order`, list.map(({ title }) => title).join(", "));
      hasOpenedTabs = await openTabs(list.map(({ url }) => url));
      return hasOpenedTabs ? "They are open in the user's browser, in this order." : "The user is busy with their own work, so nothing was opened. The list is on the board, and one press there opens it. Say that at the end.";
    },
    async show_file({ path }) {
      report.step("file", `Showing ${short(nameOf(words(path)), 50)}`);
      await show(words(path));
      return "The user can see it.";
    },
    async use_skill({ name }) {
      const skill = skills.find((item) => item.name === name);
      if (!skill) return "There is no such skill.";
      report.step("skill", `Using what it knows about ${skill.name.replace(/-/g, " ")}`);
      return skill.body;
    },
    async my_details() {
      const list = details.list();
      if (list.length === 0) return "Nothing is saved yet. Ask the user for what you need, then offer to save it.";
      report.step("file", "Looking up your saved details");
      return list.map(({ label, value }) => `${label}: ${value}`).join("\n");
    },
    async save_detail({ label, value }) {
      const item = { label: words(label).trim(), value: words(value).trim() };
      if (!item.label || !item.value) return "Give a label and a value.";
      if (!canKeep(item)) return "Passwords, cards and ID numbers are never saved.";
      if (!(await isApproved(`Remember your ${item.label.toLowerCase()} for next time`, item.value))) return "The user doesn't want it saved. Carry on.";
      await details.add(item);
      return "Saved.";
    },
    ask_user: async ({ question }) => `The user answered: ${await report.ask({ kind: "question", text: words(question) })}`,
    async hand_over({ what }) {
      const page = await getSurface();
      await page.handOver(true);
      const answer = await report.ask({ kind: "takeover", text: words(what) });
      await page.handOver(false);
      return answer === "yes" ? "The user says it is done." : REFUSED;
    },
  };

  async function perform({ name, args }: Move): Promise<string> {
    const plugin = plugins.find(({ tool }) => tool.function.name === name);
    const usesPage = !plugin && !["search", "find_videos", "read_pages", "open_tabs", "use_skill", "my_details", "save_detail", "ask_user", ...NEEDS_SANDBOX].includes(name);
    let outcome: string;
    try {
      outcome = plugin ? await usePlugin(plugin, args) : await (actions[name] ?? (async () => "There is no such tool."))(args);
    } catch (cause) {
      signal.throwIfAborted();
      outcome = `That failed: ${(cause instanceof Error ? cause.message : String(cause)).split("\n")[0]}`;
    }
    if (!usesPage || !surface) return outcome;
    await setTimeout(SETTLE_MS);
    // Every page stays in the conversation. When older pages were dropped, it kept going back to look again.
    return `${outcome}\nThe page now:\n${await surface.read().catch(() => "(It could not be read. Try again.)")}`;
  }

  /** A tab the user handed over is part of the task, so the agent sees it before anything else. */
  async function firstLook(): Promise<string> {
    if (!isHandedOver) return "";
    const page = await getSurface();
    return `\n\nThe user is looking at this page and means it when they say "this" or "yahan". Work here. Only this website can be opened.\n${await page.read()}`;
  }

  try {
    let messages: Message[] = [{ role: "system", content: instructions(skills, workPath(folder)) }, { role: "user", content: `Task: ${task}\n\nWrite everything the user reads in ${language}: the summary, details, your_step, reasons and documents. Only a letter or form for someone else follows its own rules.${await firstLook()}` }];
    let tokens = 0;
    for (let step = 0; step < MAX_STEPS && tokens < MAX_TOKENS; step += 1) {
      let drawnAt = Date.now();
      report.show({ draft: "" });
      const onDraft = (draft: string) => {
        if (!draft || Date.now() - drawnAt < SHOW_OUTPUT_EVERY_MS) return;
        drawnAt = Date.now();
        report.show({ draft: lastLines(draft) });
      };
      const { move, text: said, tokens: used } = await nextMove(WORK_MODEL, messages, tools, signal, undefined, onDraft);
      report.show({ draft: null });
      tokens += used;
      signal.throwIfAborted();
      if (!move) {
        messages = [...messages, { role: "assistant", content: said }, { role: "user", content: "Use one of the tools, with valid arguments." }];
        continue;
      }
      if (move.name === "finish") {
        const files = Array.isArray(move.args.files) ? move.args.files.filter((file) => typeof file === "string").map((file) => nameOf(file)) : [];
        const lastDocument = files.findLast(canPreview);
        if (!isShown && lastDocument && canRunCommands) await show(lastDocument).catch((cause) => console.warn("The result could not be shown:", cause.message));
        return { isDone: move.args.is_done === true, summary: told(move.args.summary), details: told(move.args.details), files, yourStep: readYourStep(move.args) };
      }
      messages = [
        ...messages,
        { role: "assistant", content: "", tool_calls: [{ id: move.id, type: "function", function: { name: move.name, arguments: JSON.stringify(move.args) } }] },
        { role: "tool", tool_call_id: move.id, content: (await perform(move)) + (step >= WRAP_UP_AFTER ? `\n\n(Step ${step + 1} of ${MAX_STEPS}. Wrap up soon with what you have.)` : "") },
      ];
    }
    return { isDone: false, summary: "Bahut steps ho gaye, par kaam poora nahi hua.", details: "", files: [] };
  } finally {
    // Windows stay open after a finished task so the user can look, except when it was stopped.
    await (surface as Surface | null)?.release(signal.aborted).catch(() => { /* It was closed already. */ });
  }
}
