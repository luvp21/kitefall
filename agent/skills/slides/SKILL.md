---
name: slides
description: Make a good-looking PowerPoint presentation (.pptx). Use for any request for slides, a PPT, a deck or a presentation.
---
Write one python-pptx script with write_file in .scripts in the work folder and run it. Save the .pptx in the work folder. Decide quickly and write it in one go: a short set of helper functions, then one call per slide. Available fonts: Lato, Open Sans or Noto Sans if `fc-list` has them, otherwise Liberation Sans.

1. Plan first: one message per slide, 6 to 10 slides unless told otherwise. The title says the point ("Sales doubled in March"), not the topic ("Sales").
2. Set 13.333 x 7.5 inches and build every slide on the blank layout (index 6) with your own text boxes, so nothing looks like a default template.
3. Pick one background, one text colour and one accent that suit the subject. Titles 32 to 40 pt, body 18 to 22 pt, never under 14 pt. Keep 0.7 inch margins on every side.
4. At most 4 short points on a slide, and at most 12 words in each. Put the rest in the speaker notes.
5. Vary the slides: a title slide, a big number, two columns, a native chart (`shapes.add_chart`), a table, a closing slide. Use a real chart whenever there are numbers.
6. Turn on word wrap and give text boxes enough height, so no text runs over another box or off the slide. For Hindi text use the font "Noto Sans Devanagari".
7. Use only facts you were given or found. Put the source of each number in small text at the bottom of its slide.
8. In one command, convert it to PDF in /tmp with soffice, run `pdftotext` on it and check that the page count and all the text are right. You cannot see pictures, so do not make any to check your work. One check is enough. Then call show_file and finish.
