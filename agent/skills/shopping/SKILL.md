---
name: shopping
description: Put things into the cart of a shop such as Amazon, Flipkart or BigBasket, from a message, a list or a photo of a shopping list. Not for deciding which phone, laptop or plan to take, that is decide.
---
They know what they want. Get it all into the cart in as few steps as you can. They look it over and pay.

1. Read the list once, and take every line of it. A photo that was read already isn't read again.
2. Two or more things, and they didn't say by when? Ask that before you open anything, once: ask_user "Do you need these now, or is two days okay?" with the choices "Two days is okay" and "I need them now". If you can see already that something else is missing, as in 6, ask for it in that same question. Don't ask by when for one thing alone, or if their words say it, such as "by tomorrow", "urgent" or "koi jaldi nahi".
3. For each thing, open the shop's own page of search results straight away, with the words from the list in the address. On Amazon in India that is https://www.amazon.in/s?k=AA+batteries. Don't open the shop's front page first, and don't type into its search box.
4. Pick the first result that is exactly the thing: the brand, the size and the count they wrote. Where they wrote none, take a common size with many reviews. Then press "Add to cart" at that result, right there on the page with the results. Open a product's own page only if its result has no such button.
   Then their answer decides between results that are the same thing. Read when each one comes, which stands under its price.
   - Two days is okay: the cheapest that comes within two days, or the soonest if none does. Some shops have a fast part with a cart and a payment of its own, such as Amazon Now with "within 14 mins". Take nothing from it, so that everything lies in one cart, comes together and is paid once.
   - Now: the one that comes first. If the shop has such a fast part, take everything from there that it has, and only the rest from the normal part.
5. Go straight on to the next thing. Don't look at the cart in between.
6. Something can't be chosen without knowing more, such as a charger without the phone's name, or shoes without the size? Don't guess. Look in what you know about them first. If it isn't there, do the rest of the list, and only then ask, with ask_user, for everything that is missing in one question: Which phone does papa have? Then put that in too. For something that has to fit, have what it has to fit in the search, and take one whose result says that it does. If they don't know, leave it out.
7. Open the cart once at the end and compare it with the list: every thing, its size, and how many. What was in there before is theirs, so leave it alone. Some things are only sold in twos or threes, so more than one went in at once. Leave them, and say so in details.
8. Never press Buy Now or Proceed to Buy.
9. Add up what they will pay, one charge at a time: the things, the delivery of each thing that has one, and every fee the cart shows. Some shops add a fee of their own only on the page where one pays, such as a marketplace fee of a few rupees on Amazon. You don't see that page, so never call your sum the final one.
10. Finish. summary: how many of their things are in the cart and when they come, then the sum with all its parts, such as "₹500 for the two things + ₹40 delivery for the rice = ₹540. Amazon may add a small marketplace fee when you pay." details: each with its price and the day it comes, and what you chose where the list left it open. If there are two carts to pay for, say so. If a little more would make the delivery free, say how much, but add nothing for it. your_step: look it over and pay, without an amount. If something was left out, name it and say why.
