import assert from "node:assert/strict";
import { test } from "node:test";
import { layOut } from "../src/lecture.ts";
import { longWords, pickCaptions, placesIn, readCaptions, videoId } from "../src/youtube.ts";

test("finds the video in every kind of YouTube link, and in nothing else", () => {
  for (const link of ["https://www.youtube.com/watch?v=VMj-3S1tku0&list=PLx&t=9s", "https://youtu.be/VMj-3S1tku0?si=a", "https://m.youtube.com/shorts/VMj-3S1tku0", "https://youtube.com/live/VMj-3S1tku0"]) assert.equal(videoId(link), "VMj-3S1tku0", link);
  for (const link of ["https://evil.example/watch?v=VMj-3S1tku0", "https://www.youtube.com/@AndrejKarpathy", "https://www.youtube.com/watch?v=--exec", "http://youtu.be/VMj-3S1tku0", "file:///etc/passwd", ""]) assert.equal(videoId(link), null, link);
});

test("looks inside a channel or a playlist, and nowhere outside YouTube", () => {
  assert.deepEqual(placesIn("@AndrejKarpathy", "neural nets"), ["https://www.youtube.com/@AndrejKarpathy/search?query=neural%20nets", "https://www.youtube.com/@AndrejKarpathy/playlists"]);
  assert.deepEqual(placesIn("https://www.youtube.com/channel/UCX/about", ""), ["https://www.youtube.com/channel/UCX/videos", "https://www.youtube.com/channel/UCX/playlists"]);
  assert.deepEqual(placesIn("https://www.youtube.com/watch?v=VMj-3S1tku0&list=PL_a-1", "x"), ["https://www.youtube.com/playlist?list=PL_a-1"]);
  assert.equal(placesIn("https://example.com/@a", ""), null);
});

test("says lengths the way people do", () => {
  assert.deepEqual([20, 250, 3600, 8752].map(longWords), ["1 min", "4 min", "1 h", "2 h 26 min"]);
});

const video = (rest: object) => JSON.stringify({ id: "a", ...rest });
test("trusts the maker's captions, and automatic ones only in English", () => {
  assert.equal(pickCaptions(video({ language: "hi", subtitles: { "hi-IN": [], en: [] }, automatic_captions: {} })), "hi-IN");
  assert.equal(pickCaptions(video({ language: "en", subtitles: {}, automatic_captions: { "en-orig": [], en: [], hi: [] } })), "en-orig");
  assert.equal(pickCaptions(video({ language: "en-US", automatic_captions: { en: [] } })), "en");
  // A translation is not what was said, so these are listened to.
  assert.equal(pickCaptions(video({ language: "hi", subtitles: { en: [] }, automatic_captions: { "hi-orig": [], en: [] } })), null);
  assert.equal(pickCaptions(video({ automatic_captions: { "hi-orig": [], en: [] } })), null);
  assert.equal(pickCaptions(video({ language: "en", subtitles: { live_chat: [] } })), null);
});

test("turns captions into lines with times, under the video's own chapters", () => {
  const event = (seconds: number, text: string) => ({ tStartMs: seconds * 1000, segs: [{ utf8: text }] });
  const lines = readCaptions({ events: [{ tStartMs: 0 }, event(0, "hello my"), event(2, "\n"), event(8, "name is"), event(21, "a dot\ngrad"), event(50, "bye")] });
  assert.deepEqual(lines, [{ at: 0, text: "hello my name is" }, { at: 21, text: "a dot grad" }, { at: 50, text: "bye" }]);
  assert.equal(layOut(lines, [{ title: "intro", at: 0 }, { title: "grads", at: 20.5 }]), "## intro (00:00:00)\n[00:00:00] hello my name is\n\n## grads (00:00:20)\n[00:00:21] a dot grad\n[00:00:50] bye");
  assert.deepEqual(readCaptions({ events: [] }), []);
});
