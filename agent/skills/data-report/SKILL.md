---
name: data-report
description: Study a spreadsheet or CSV and make a short report with charts. Use for sales, marks, expenses, surveys or any table of data.
---
1. Look at the columns, types, row count, empty cells and duplicates with pandas. Decide what counts: for example, leave out cancelled or refunded rows for revenue, and say that you did.
2. Find the 3 to 5 things that matter most. Check each number a second way before you use it.
3. Draw at most 4 charts with matplotlib (Agg): bars for comparing, lines for time. One accent colour and grey for the rest, a title that says the finding, values written on the bars, no box around the chart, 200 dpi.
4. Put it in a .docx with python-docx, using a script in .scripts in the work folder: the answer in the first lines, then each finding with its chart, then how it was worked out. Write rupees the Indian way (₹1,25,000).
5. Call show_file.
