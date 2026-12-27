import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import { TOOLBOX } from "./paths.ts";
import { LANGUAGE, PROGRAMS } from "./system.ts";

const HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];
const VIDEO_ID = /^[\w-]{11}$/;
const FIND_LIMIT_MS = 40_000;
/** The sound of a long lecture, on a slow connection. */
const FETCH_LIMIT_MS = 15 * 60_000;
const MAX_SIZE = "300M";
const FOUND = 10;
const MAX_IN_LIST = 40;
const MAX_ABOUT = 700;
export const NO_VIDEO_TOOLS = "The video tools aren't installed. There is no other way to do this: tell the user to run npm run tools, and go on with the rest";

export type Video = { id: string; url: string; title: string; channel: string; seconds: number | null };
export type Chapter = { title: string; at: number };
export type VideoDetails = Video & { date: string; views: number | null; about: string; chapters: Chapter[]; language: string; raw: string };
export type Line = { at: number; text: string };

const entry = z.object({ id: z.string(), title: z.string().nullish(), url: z.string().nullish(), ie_key: z.string().nullish(), channel: z.string().nullish(), channel_url: z.string().nullish(), duration: z.number().nullish(), view_count: z.number().nullish(), playlist_count: z.number().nullish() });
type Entry = z.infer<typeof entry>;
const listed = z.object({ title: z.string().nullish(), channel: z.string().nullish(), entries: z.array(z.unknown()).default([]) });
const tracks = z.record(z.string(), z.unknown()).nullish();
const full = entry.extend({ upload_date: z.string().nullish(), description: z.string().nullish(), language: z.string().nullish(), subtitles: tracks, automatic_captions: tracks, chapters: z.array(z.object({ title: z.string(), start_time: z.number() })).nullish() });
const captionFile = z.object({ events: z.array(z.object({ tStartMs: z.number().default(0), segs: z.array(z.object({ utf8: z.string().default("") })).nullish() })) });

/** The video in a YouTube link, or null if it isn't one. */
export function videoId(address: string): string | null {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" || !HOSTS.includes(url.hostname)) return null;
  const [, first, second] = url.pathname.split("/");
  const id = url.hostname === "youtu.be" ? first : first === "watch" ? url.searchParams.get("v") : ["shorts", "live", "embed"].includes(first) ? second : null;
  return id && VIDEO_ID.test(id) ? id : null;
}
export const linkTo = (id: string, seconds?: number) => `https://www.youtube.com/watch?v=${id}${seconds ? `&t=${Math.floor(seconds)}s` : ""}`;

/** Where to look inside YouTube: a playlist, or a channel with its videos and playlists. Null if the link is neither. */
export function placesIn(address: string, query: string): string[] | null {
  const url = URL.parse(/^@[\w.-]+$/.test(address) ? `https://www.youtube.com/${address}` : address);
  if (url?.protocol !== "https:" || !HOSTS.includes(url.hostname)) return null;
  const list = url.searchParams.get("list");
  if (list && /^[\w-]+$/.test(list)) return [`https://www.youtube.com/playlist?list=${list}`];
  const channel = /^\/(@[\w.%-]+|(?:channel|c|user)\/[\w.%-]+)/.exec(url.pathname)?.[1];
  if (!channel) return null;
  const home = `https://www.youtube.com/${channel}`;
  return [query.trim() ? `${home}/search?query=${encodeURIComponent(query.trim())}` : `${home}/videos`, `${home}/playlists`];
}

export function longWords(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return hours === 0 ? `${minutes} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

type Work = { signal: AbortSignal; limit?: number; folder?: string };
/** Runs yt-dlp. It works on the open internet, so it gets no keys and none of the user's settings. */
function ask(args: readonly string[], { signal, limit = FIND_LIMIT_MS, folder = tmpdir() }: Work): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn(join(TOOLBOX, "bin/yt-dlp"), ["--ignore-config", "--no-progress", "--js-runtimes", `node:${process.execPath}`, ...args], {
      cwd: folder, env: { PATH: `${dirname(process.execPath)}:${PROGRAMS}`, HOME: folder, LANG: LANGUAGE }, stdio: ["ignore", "pipe", "pipe"], signal, timeout: limit,
    });
    const said: Buffer[] = [];
    let problem = "";
    child.stdout.on("data", (chunk) => said.push(chunk));
    child.stderr.on("data", (chunk) => { problem = (problem + chunk).slice(-400); });
    child.on("error", (cause) => fail(new Error(NO_VIDEO_TOOLS, { cause })));
    child.on("close", (code) => (code === 0 ? done(Buffer.concat(said).toString("utf8")) : fail(new Error(`YouTube didn't give it: ${problem.trim().split("\n").at(-1) || "it took too long"}`))));
  });
}

async function withFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "kitefall-video-"));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const toVideo = ({ id, title, channel, duration }: Entry): Video => ({ id, url: linkTo(id), title: title?.trim() || "Untitled video", channel: channel?.trim() ?? "", seconds: duration ?? null });
const viewWords = (views: number | null | undefined) => (views ? `${new Intl.NumberFormat("en", { notation: "compact" }).format(views)} views` : "");
const line = (parts: readonly (string | null | undefined)[]) => parts.filter(Boolean).join(" | ");

async function readList(address: string, signal: AbortSignal) {
  const { title, channel, entries } = listed.parse(JSON.parse(await ask(["--flat-playlist", "--playlist-end", String(MAX_IN_LIST), "-J", "--", address], { signal })));
  const items = entries.flatMap((item) => { const parsed = entry.safeParse(item); return parsed.success ? [parsed.data] : []; });
  const videos = items.filter(({ id }) => VIDEO_ID.test(id)).map((item) => ({ ...toVideo({ ...item, channel: item.channel ?? channel }), views: item.view_count, home: item.channel_url }));
  const playlists = items.filter(({ ie_key: kind, url }) => kind === "YoutubeTab" && url?.includes("list=")).map((item) => `- PLAYLIST ${item.title ?? "Untitled"}: ${item.url}`);
  return { title: title ?? address, videos, playlists };
}

/** Looks through YouTube, or through one channel or playlist. Every link in the answer is a real one. */
export async function findVideos(query: string, place: string, signal: AbortSignal): Promise<{ text: string; videos: Video[] }> {
  const places = place.trim() ? placesIn(place.trim(), query) : [`ytsearch${FOUND}:${query}`];
  if (!places) throw new Error("Give the link of a YouTube channel or playlist, or leave it empty to look everywhere");
  const lists = await Promise.allSettled(places.map((address) => readList(address, signal)));
  signal.throwIfAborted();
  const found = lists.flatMap((list) => (list.status === "fulfilled" ? [list.value] : []));
  if (found.length === 0) throw (lists[0] as PromiseRejectedResult).reason;
  const text = found.map(({ title, videos, playlists }) => [`## ${title}`, ...videos.map(({ title: name, url, channel, seconds, views, home }) => `- ${line([name, channel && `by ${channel}`, home, seconds ? longWords(seconds) : null, viewWords(views)])}\n  ${url}`), ...new Set(playlists)].join("\n")).join("\n\n");
  return { text, videos: found.flatMap(({ videos }) => videos) };
}

const dateWords = (date: string | null | undefined) => (/^\d{8}$/.test(date ?? "") ? `${date!.slice(0, 4)}-${date!.slice(4, 6)}-${date!.slice(6)}` : "");

export async function readDetails(id: string, signal: AbortSignal): Promise<VideoDetails> {
  const raw = await ask(["--no-playlist", "--skip-download", "-J", "--", linkTo(id)], { signal });
  const found = full.parse(JSON.parse(raw));
  return { ...toVideo(found), date: dateWords(found.upload_date), views: found.view_count ?? null, about: found.description?.trim() ?? "", language: found.language ?? "", chapters: (found.chapters ?? []).map(({ title, start_time: at }) => ({ title, at })), raw };
}

export function describe({ title, channel, url, seconds, date, views, about, chapters }: VideoDetails): string {
  return [`## ${title}`, url, line([channel && `by ${channel}`, seconds ? longWords(seconds) : null, date, viewWords(views)]), about.slice(0, MAX_ABOUT), chapters.length > 0 ? `Chapters: ${chapters.map(({ title: name }) => name).join("; ")}` : ""].filter(Boolean).join("\n");
}

/** Which captions to trust. The maker's own come first. Automatic ones are only good enough in English, so other languages are listened to instead. */
export function pickCaptions(raw: string): string | null {
  const { language, subtitles, automatic_captions: automatic } = full.parse(JSON.parse(raw));
  const own = Object.keys(subtitles ?? {}).filter((name) => name !== "live_chat");
  const spoken = language?.split("-")[0];
  const ofMaker = own.find((name) => name === language) ?? own.find((name) => spoken && name.split("-")[0] === spoken) ?? (spoken ? undefined : own.find((name) => name.startsWith("en")));
  if (ofMaker) return ofMaker;
  if (spoken && spoken !== "en") return null;
  return ["en-orig", ...(spoken ? ["en"] : [])].find((name) => automatic?.[name]) ?? null;
}

const LINE_SECONDS = 20;
/** Captions come a few words at a time. This makes lines of about 20 seconds, each with the time it starts. */
export function readCaptions(file: unknown): Line[] {
  const pieces = captionFile.parse(file).events.flatMap(({ tStartMs, segs }) => { const text = (segs ?? []).map(({ utf8 }) => utf8).join("").replace(/\s+/g, " ").trim(); return text ? [{ at: Math.floor(tStartMs / 1000), text }] : []; });
  const starts: number[] = [];
  pieces.forEach(({ at }, index) => { if (index === 0 || at - pieces[starts.at(-1)!].at >= LINE_SECONDS) starts.push(index); });
  return starts.map((start, index) => ({ at: pieces[start].at, text: pieces.slice(start, starts[index + 1]).map(({ text }) => text).join(" ") }));
}

/** What is said in a video, from its captions. Null if there are none worth trusting. */
export async function fetchCaptions({ id, raw }: VideoDetails, signal: AbortSignal): Promise<Line[] | null> {
  const language = pickCaptions(raw);
  if (!language) return null;
  return withFolder(async (folder) => {
    await writeFile(join(folder, "video.json"), raw);
    const args = ["--load-info-json", "video.json", "--skip-download", "--write-subs", "--write-auto-subs", "--sub-langs", language, "--sub-format", "json3", "-o", `${id}.%(ext)s`];
    await ask(args, { signal, folder });
    const name = (await readdir(folder)).find((file) => file.endsWith(".json3"));
    const lines = name ? readCaptions(JSON.parse(await readFile(join(folder, name), "utf8"))) : [];
    return lines.length > 0 ? lines : null;
  });
}

/** Downloads the sound of one video into the work folder, and returns the file's name. */
export async function fetchSound(folder: string, id: string, signal: AbortSignal): Promise<string> {
  return withFolder(async (temporary) => {
    await ask(["--no-playlist", "--restrict-filenames", "--trim-filenames", "80", "--max-filesize", MAX_SIZE, "-f", "bestaudio[ext=m4a]/bestaudio", "-o", join(temporary, "%(title)s.%(ext)s"), "--", linkTo(id)], { signal, limit: FETCH_LIMIT_MS, folder: temporary });
    const [name] = (await readdir(temporary)).filter((file) => !file.startsWith("."));
    if (!name) throw new Error("The video is too big or has no sound");
    // Never written over or through something that is already there.
    await copyFile(join(temporary, name), join(folder, name), constants.COPYFILE_EXCL).catch((cause) => { if (cause.code !== "EEXIST") throw cause; });
    return name;
  });
}
