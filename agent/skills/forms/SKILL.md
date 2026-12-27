---
name: forms
description: Fill in a form for the user, on a website or on paper (a photo, scan or PDF), such as an application, registration, admission, internship, refund, bank or government form.
---
1. Call my_details first. Use only what it says, what the user told you and what their files say. Never guess an answer.
2. Read the whole form before you type. If answers are missing, ask for all of them in one question, not one by one.
3. What they answer is remembered by itself, so don't offer to save it.
4. For long answers ("Why do you want to join?"), write a draft in the user's own simple style, only from facts you have. If they said one thing, write one sentence. Never add how it felt, what they did next or what probably happened, as they sign that it is true.
5. Leave optional boxes empty, and newsletter boxes unticked.
6. If a photo, signature, ID number or payment is needed, fill in everything else and leave that as your_step.

On a website: once you have the answers, put them all in with one call of fill_fields. Check every field once. A field with suggestions below it, such as a city, usually only takes one of those: type a few letters and click the choice that fits. Then submit. The app asks the user first. Report the confirmation number exactly. If the user wants to add something or send it themselves, leave the form open, filled in and unsent, and say in your_step what is left.

On paper:
- Call read_form, then fill_form once with every answer you have. Then stop: it is shown to the user, so don't open, convert or draw on the file yourself.
- Never ask for ID, card or account numbers. The user writes those by hand.
- Match each number with its question. In rows of letter boxes, write only what goes in them. A date in boxes of 2, 2 and 4 is day, month and year in three answers.
- Date on the form is today unless it asks for another one. Leave Place and similar small things empty if you don't know them.
- In Hindi and other languages where words show whether the writer is a man or a woman, write around it unless you know.
- Leave parts marked for office use empty.
- your_step: print it, write the ones left by hand, sign it, and where to hand it in if the form says so, with the last date.
