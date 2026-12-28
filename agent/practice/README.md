# For our own tests

To try it without touching a real website, run `npm run practice` in the `agent` folder. It opens four make-believe sites: a college
admissions office, an exam office for marks, an internship form that is strict about its uploads, and an electricity bill to pay with made-up card details. The lists are `practice/students.csv` and `practice/marks.csv`, with a few
rows that are wrong on purpose. Jobs in Kitefall's own Chrome can't open pages on your laptop, so allow these for the trial: start it with
`KITEFALL_ALLOW_LOCAL=127.0.0.1:4750 npm start`.
