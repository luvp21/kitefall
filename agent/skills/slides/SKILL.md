---
name: slides
description: Make a good-looking PowerPoint presentation (.pptx). Use for any request for slides, a PPT, a deck or a presentation.
---
`deck.py` in this skill's folder draws the slides, measures every text and refuses what doesn't fit. You only write what the slides say. Everything it can do is on this page, so don't read its code, and never write python-pptx code or pick fonts, sizes and positions yourself.

1. Plan first: one message per slide, 6 to 10 slides unless told otherwise. A title says the point ("Sales doubled in March"), not the topic ("Sales"), in at most 10 words.
2. Write `.scripts/slides.json` with write_file, then run `python3 <this skill's folder>/deck.py .scripts/slides.json "Clear name.pptx"`.
3. If it names slides that don't fit, shorten those texts with edit_file and run it again. When it says "Saved", the layout is right: don't convert, measure or open the file. Call show_file and finish.

Mix the kinds, so that no two slides in a row look the same. Use steps for anything in order, compare for two or three sides, table for the same facts about several things, chart whenever there are numbers. Points are for what fits nothing else.

```json
{"accent": "blue", "slides": [
  {"kind": "title", "title": "Principles of Compiler Design", "subtitle": "Unit 1, Introduction", "notes": "What to say here"},
  {"kind": "points", "title": "Good translation pays off three times", "points": ["Programs run faster", "Mistakes show up early", "One program runs on many machines"]},
  {"kind": "points", "title": "...", "points": [{"head": "Speed", "text": "Programs run faster"}, {"head": "Safety", "text": "Mistakes show up early"}]},
  {"kind": "compare", "title": "...", "columns": [{"head": "Analysis", "points": ["...", "..."]}, {"head": "Synthesis", "points": ["...", "..."]}]},
  {"kind": "steps", "title": "...", "steps": [{"name": "Lexical analysis", "text": "Characters become tokens"}, {"name": "...", "text": "..."}, {"name": "...", "text": "..."}]},
  {"kind": "table", "title": "...", "head": ["Type", "What it does"], "rows": [["Cross compiler", "Writes for another machine"]]},
  {"kind": "chart", "title": "...", "type": "bar", "labels": ["Unit 1", "Unit 2"], "series": [{"name": "Hours", "values": [3, 8]}], "source": "Source: ..."},
  {"kind": "number", "title": "...", "number": "3 hours", "text": "What this number means"},
  {"kind": "code", "title": "...", "code": "x = a + b * 60", "text": "What to notice"},
  {"kind": "picture", "title": "...", "image": "photo.jpg", "text": "What it shows"},
  {"kind": "statement", "title": "One sentence that matters", "text": "One more, if needed"},
  {"kind": "closing", "title": "What to remember", "points": ["...", "...", "..."]}
]}
```

- accent: orange, blue, green, red, violet, teal or ink. Pick what suits the subject. Chart types: bar, column, line, with up to 4 series and an optional "format" for the numbers, such as "0%".
- points 2 to 6, steps 3 to 8, columns 2 or 3, rows up to 9. At most 14 words in a point and 8 in a cell.
- Give every slide except the title "notes" with what the speaker says, 2 to 4 sentences. What doesn't fit on the slide belongs there.
- Use only facts you were given or found. "source" stands at the bottom of the slide where a fact or number comes from. Never invent a number for a chart.
- Hindi, Gujarati and other Indian languages work in every text.
- To change a deck later, edit its slides.json and run it again. For a presentation the user gave you, change that file itself with python-pptx and keep its look.
