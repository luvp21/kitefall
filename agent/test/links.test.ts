import assert from "node:assert/strict";
import { test } from "node:test";
import { createLinks } from "../src/links.ts";
import { launchesFor, withoutKeys } from "../src/open-tabs.ts";
import { linkTo } from "../src/youtube.ts";

const video = { id: "VMj-3S1tku0", url: linkTo("VMj-3S1tku0"), title: "Building micrograd", channel: "Andrej Karpathy", seconds: 8752 };
const make = (said = "") => createLinks({ said, allowedLocal: [], lookUpVideo: async (id) => { if (id !== video.id) throw new Error("This video is unavailable"); return video; } });
const tab = (url: string, title = "") => ({ url, title, why: "Start here" });

test("a video keeps YouTube's own name and length, whatever the agent calls it", async () => {
  const { list, unsure } = await make().read([tab("https://youtu.be/VMj-3S1tku0?t=5", "Wrong name")]);
  assert.deepEqual(list, [{ url: video.url, title: video.title, by: "Andrej Karpathy", seconds: 8752, why: "Start here", doneAt: null }]);
  assert.deepEqual(unsure, []);
});
test("a made-up video link is caught", async () => {
  await assert.rejects(make().read([tab("https://www.youtube.com/watch?v=AAAAAAAAAAA")]), /unavailable/);
});
test("only links from a search or from the user open without a question", async () => {
  const links = make("Open https://user.example/a, please");
  links.trust("- Shop\n  https://shop.example/laptop?id=1\n  A snippet");
  const { list, unsure } = await links.read([tab("https://user.example/a", "A"), tab("https://shop.example/laptop?id=1#top", "B — ₹56,990"), tab("https://shop.example/laptop?id=2", "C")]);
  assert.deepEqual(list.map(({ title }) => title), ["A", "B, ₹56,990", "C"]);
  assert.deepEqual(unsure, ["https://shop.example/laptop?id=2"]);
});
test("nothing on this laptop or at home can be opened, and a repeat is dropped", async () => {
  await assert.rejects(make("http://127.0.0.1:4747/you").read([tab("http://127.0.0.1:4747/you")]), /public websites/);
  await assert.rejects(make().read([tab("javascript:alert(1)")]), /public websites/);
  await assert.rejects(make().read("https://a.example"), /url, title and why/);
  assert.equal((await make().read([tab("https://youtu.be/VMj-3S1tku0"), tab(video.url)])).list.length, 1);
});

test("tabs open in one new window where the browser can do that", () => {
  const urls = ["https://a.example/", "https://b.example/"];
  assert.deepEqual(launchesFor(urls, "google-chrome.desktop", false), [{ program: "google-chrome", args: ["--new-window", ...urls] }]);
  assert.deepEqual(launchesFor(urls, "firefox_firefox.desktop", false), [{ program: "firefox", args: urls }]);
  assert.deepEqual(launchesFor(urls, "", false), urls.map((url) => ({ program: "xdg-open", args: [url] })));
  assert.equal(launchesFor(urls, "", true)[0].args.at(-1), urls[1]);
});
test("the user's browser never gets Kitefall's keys", () => {
  assert.deepEqual(withoutKeys({ PATH: "/bin", SARVAM_API_KEY: "x", TWILIO_AUTH_TOKEN: "y", SERPAPI_API_KEY: "z" }), { PATH: "/bin" });
});
