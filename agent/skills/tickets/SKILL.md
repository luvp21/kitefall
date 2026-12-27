---
name: tickets
description: Book a ticket on a website for a train, bus, flight, film or event, with the travellers' details, up to the payment.
when: \b(book|reserve|buy|get)\b.{0,60}\b(tickets?|seats?|berths?)\b
---
1. Know from, to and the date before you open the website. If one is missing, ask for it. For the travellers, look in what they said and in my_details. If an age, a gender or a name is still missing, go on anyway, and ask for it once you are at that field, with the field's name and element, so that they can answer right there. Never guess an age or a gender.
2. On the search page type one station or city, press the suggestion that fits, then do the next one. Then the date, then search.
3. Look only at the class they asked for. Take the train, bus or flight they named: call scroll_down with only its number in to, or its name if you have no number, and the page goes straight there. If they named none, press the class they want on at most four that leave at a sensible time, take the first one with seats, and say at the end which one and why.
4. Classes and dates are often boxes. Press the class, look again, press the day with seats, then Book. If Book does nothing, the class or the day isn't chosen yet. If the site asks whether to go on because this train stops at another station of the same city, say yes, and name that station at the end. RAC and WL are not seats: RAC is a shared place, WL is a waiting list.
   If there are no seats, stop looking and ask them right there with ask_user, before you try anything else. First what is full, in one short sentence, then the two or three best choices, each on its own line with a number and in at most 10 words, then "Which one?", such as:
   3A on 20 January is full.
   1. Gujarat Mail, 20 January, waiting list 5
   2. Gujarat Mail, 21 January, RAC 36
   Which one?
   Never finish over this, never start the search again before they answered, and never call something full that you did not look at.
5. When it asks to sign in, call hand_over once for all of it, also if everything is filled in already. Then go on where it stopped, without searching again.
6. Put in all travellers with one fill_fields: name, age, gender and the berth or seat they like. A phone number or email that is there already is right. Take no insurance, meals or other extras that cost money, unless they asked for them: choose the No, and then leave the Yes beside it alone, also if it speaks of terms and conditions. Those are only the terms of the insurance.
7. On the review page compare the train, day, class, names and ages with what they asked for. If something is wrong, go back and correct it. Only then hand over the CAPTCHA, if there is one, and go on.
8. The payment is theirs. On the page with the payment, call hand_over and say the full price and what it is for. If they said they would pay later or not at all, don't hand it over: finish there.
9. In the summary: the train, day, class, travellers and the full price, and that no seat is held until it is paid. still_to_do is buy.
