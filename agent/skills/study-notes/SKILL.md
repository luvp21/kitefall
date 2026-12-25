---
name: study-notes
description: Turn a lecture, video, recording, PDF or chapter into notes to study from, with questions to test yourself.
---
1. Get the text. For a YouTube link use fetch_video and then transcribe. For a local recording use transcribe. For a PDF or Office file run `markitdown FILE`.
2. Read all of it before writing. Long transcripts are saved as a file: read the rest with commands.
3. Write the notes with python-docx (script in .scripts in the work folder) as a .docx in the work folder, in the language the user speaks to you in, keeping technical terms in English:
   - The whole thing in 3 lines
   - Each topic as a heading, with the time it starts at for recordings, then the idea in simple words, then formulas, definitions and the examples that were used
   - What is likely to be asked, only if the teacher said so
   - 8 questions to test yourself, with the answers at the end
4. Add nothing that wasn't said. Mark anything you couldn't make out.
5. Call show_file.
