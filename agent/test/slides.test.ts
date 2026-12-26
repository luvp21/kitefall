import assert from "node:assert/strict";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { SKILL_MOUNTS } from "../src/skills.ts";
import { run, writeFile } from "../src/sandbox.ts";
import { isMac } from "../src/system.ts";

const [[onDisk, mounted]] = SKILL_MOUNTS;
const maker = `${isMac ? onDisk : mounted}/slides/deck.py`;
const six = (text: string) => Array.from({ length: 6 }, (_, index) => ({ name: `Phase ${index + 1}`, text }));
let folder = "";
before(async () => { folder = await mkdtemp(join(tmpdir(), "kitefall-slides-")); });
after(() => rm(folder, { recursive: true, force: true }));

async function make(name: string, slides: unknown) {
  await writeFile(folder, `${name}.json`, JSON.stringify(slides));
  return run(folder, `python3 '${maker}' ${name}.json ${name}.pptx`);
}

/** Reads the finished file again: which texts it has, and whether any two of them share a place or leave the slide. */
const LOOK = `
import json, sys
from pptx import Presentation
deck, clashes, kinds, words = Presentation(sys.argv[1]), [], [], []
for number, slide in enumerate(deck.slides, 1):
    boxes = []
    for shape in slide.shapes:
        kinds += ["chart"] * shape.has_chart + ["table"] * shape.has_table
        if not shape.has_text_frame or not shape.text_frame.text: continue
        words.append(shape.text_frame.text)
        box = (shape.left, shape.top, shape.left + shape.width, shape.top + shape.height)
        if box[0] < 0 or box[1] < 0 or box[2] > deck.slide_width or box[3] > deck.slide_height: clashes.append([number, "off the slide", words[-1]])
        clashes += [[number, other[4], words[-1]] for other in boxes if box[0] < other[2] and other[0] < box[2] and box[1] < other[3] and other[1] < box[3]]
        boxes.append((*box, words[-1]))
print(json.dumps({"slides": len(deck.slides), "clashes": clashes, "kinds": kinds, "words": words, "notes": deck.slides[1].notes_slide.notes_text_frame.text}))
`;

test("every kind of slide is drawn, and no text touches another", async () => {
  const slides = [
    { kind: "title", title: "Principles of Compiler Design and everything around it", subtitle: "Unit 1" },
    { kind: "points", title: "Compilers bridge human code and machine execution, and that is why they matter", points: [{ head: "Speed", text: "Good translation makes programs fast and small" }, { head: "Safety", text: "Mistakes found while compiling are cheaper to fix than mistakes found by users" }], notes: "Say hello", source: "Source: the syllabus" },
    { kind: "points", title: "यह पहले गलतियाँ बताता है", points: ["फिर मशीन की भाषा में लिखता है", "નમસ્તે, આ ગુજરાતી છે"] },
    { kind: "compare", title: "Two halves", columns: [{ head: "Analysis", points: ["Breaks the source into pieces", "Checks grammar and meaning"] }, { head: "Synthesis", points: ["Builds the target program"] }] },
    { kind: "steps", title: "Six phases", steps: six("Characters become tokens and then a tree") },
    { kind: "table", title: "Compilers differ", head: ["Type", "What it does"], rows: [["Cross compiler", "Runs on one machine, writes for another"]] },
    { kind: "chart", title: "Hours", type: "bar", labels: ["Unit 1", "Unit 2"], series: [{ name: "Hours", values: [3, 8] }] },
    { kind: "number", title: "Small but first", number: "3 hours", text: "of the 45 in the course" },
    { kind: "code", title: "One line", code: "for x in y:\n    print(x)", text: "It repeats" },
    { kind: "statement", title: "Each phase does one thing well" },
    { kind: "closing", title: "What to remember", points: ["Six phases", "One symbol table"] },
  ];
  const made = await make("deck", { accent: "blue", slides });
  assert.equal(made.code, 0, made.output);
  await writeFile(folder, "look.py", LOOK);
  const seen = JSON.parse((await run(folder, "python3 look.py deck.pptx")).output);
  assert.equal(seen.slides, slides.length);
  assert.deepEqual(seen.clashes, []);
  assert.deepEqual(seen.kinds, ["table", "chart"], "they can be changed in PowerPoint");
  assert.equal(seen.notes, "Say hello");
});

test("says which slide has too much on it, and saves nothing", async () => {
  const made = await make("long", { slides: [
    { kind: "title", title: "Fine" },
    { kind: "steps", title: "Too much", steps: six("word ".repeat(60)) },
    { kind: "points", title: "Pneumonoultramicroscopicsilicovolcanoconiosis".repeat(3), points: ["a", "b"] },
    { kind: "nonsense" },
    { kind: "table", title: "Uneven", head: ["a", "b"], rows: [["only one"]] },
    { kind: "points", title: "No points" },
  ] });
  assert.notEqual(made.code, 0);
  for (const number of [2, 3, 4, 5, 6]) assert.match(made.output, new RegExp(`Slide ${number}\\b`));
  assert.doesNotMatch(made.output, /Slide 1\b|Traceback/);
  await assert.rejects(access(join(folder, "long.pptx")));
});

test("a file that isn't a list of slides is refused plainly", async () => {
  assert.match((await make("empty", { slides: [] })).output, /1 to 40 slides/);
  await writeFile(folder, "broken.json", '{"slides": [');
  const broken = await run(folder, `python3 '${maker}' broken.json broken.pptx`);
  assert.match(broken.output, /^broken\.json can't be read as JSON/);
  assert.doesNotMatch(broken.output, /Traceback/);
});
