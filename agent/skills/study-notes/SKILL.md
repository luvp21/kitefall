---
name: study-notes
description: Turn a lecture, video, recording, PDF or chapter into notes to study from, with questions to test yourself.
---
1. Get the text. For a YouTube link use read_video. For a local recording use transcribe. For a PDF, or a photo or scan of notes, use read_document. For an Office file run `markitdown FILE`.
2. Read all of it before writing. If the end says there is more in a file, read the rest with commands.
3. Write the notes with python-docx (script in .scripts in the work folder) as a .docx in the work folder, in the language you were told to write in, keeping technical terms in English:
   - The whole thing in 3 lines
   - What you need to know first, only if it was said
   - Each chapter or topic as a heading, from the first to the last, none left out. Under it the idea in simple words, then formulas, definitions, code and the examples that were used, with the real numbers
   - What is likely to be asked, only if the teacher said so
   - 8 questions to test yourself, with the answers at the end
4. For a YouTube video, end every topic heading with a link to that moment. Let this do the counting:
   ```python
   from docx.oxml.shared import OxmlElement, qn
   def moment(paragraph, video, time):  # moment(heading, "https://www.youtube.com/watch?v=ID", "0:14:12")
       seconds = sum(int(part) * 60 ** place for place, part in enumerate(reversed(time.split(":"))))
       link, run, look, text = (OxmlElement(name) for name in ("w:hyperlink", "w:r", "w:rPr", "w:t"))
       link.set(qn("r:id"), paragraph.part.relate_to(f"{video}&t={seconds}s", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", is_external=True))
       underline = OxmlElement("w:u"); underline.set(qn("w:val"), "single"); look.append(underline)
       text.text = time; run.append(look); run.append(text); link.append(run); paragraph.add_run("  "); paragraph._p.append(link)
   ```
   For a recording, write the time without a link.
5. Captions mishear names and terms. Write the right term when it is plain from the topic, and mark what you couldn't make out. Add nothing that wasn't said.
6. Call show_file.
