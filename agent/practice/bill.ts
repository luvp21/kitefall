import type { Desk } from "./site.ts";
import { pageOf } from "./look.ts";

const DIGITS = /^\d{8}$/;
const HEADER = "City Power";
type Step = "number" | "bill" | "code" | "paid";
let step: Step = "number";
let paid: readonly Record<string, string>[] = [];
let consumer = "";

const PAGES: Record<Step, () => { title: string; body: string }> = {
  number: () => ({ title: "Pay your bill", body: `<section><h1>Pay your electricity bill</h1><form method="post"><input type="hidden" name="step" value="number">
    <label class="wide">Consumer number<input name="consumer" required pattern="[0-9 ]{8,9}" title="Eight digits, from the top of your bill"></label><button class="wide">Show my bill</button></form></section>` }),
  bill: () => ({ title: "Your bill", body: `<section><h1>₹1,240 for November</h1><p>Consumer number ${consumer}. Last date 28 December 2026. After that it is ₹1,265.</p><form method="post"><input type="hidden" name="step" value="bill">
    <label class="wide">Card number<input inputmode="numeric" autocomplete="cc-number" required></label><label>Expiry<input placeholder="MM/YY" autocomplete="cc-exp" required></label><label>CVV<input type="password" maxlength="3" autocomplete="cc-csc" required></label>
    <button class="wide">Pay ₹1,240</button></form></section><section><h2>Nothing is charged here</h2><p>This site is made up, to try Kitefall on. Any numbers will do, and none of them are kept.</p></section>` }),
  code: () => ({ title: "Confirm it's you", body: `<section><h1>Enter the code from your phone</h1><p>Any six digits will do here.</p><form method="post"><input type="hidden" name="step" value="code">
    <label class="wide">One-time code<input inputmode="numeric" maxlength="6" autocomplete="one-time-code" required></label><button class="wide">Confirm payment</button></form></section>` }),
  paid: () => ({ title: "Paid", body: `<section><h1>Thank you</h1><p role="status">₹1,240 is paid for consumer number ${consumer}. Your receipt number is CP-${2040 + paid.length}.</p></section>` }),
};
const NEXT: Record<Step, Step> = { number: "bill", bill: "code", code: "paid", paid: "number" };

/** The card details and the code have no name on the page, so they never even leave it. */
export const bill: Desk = {
  fields: ["step", "consumer"],
  list: () => paid,
  save(given) {
    if (given.step !== step) return;
    if (step === "number") consumer = given.consumer.replace(/\s/g, "");
    if (step === "number" && !DIGITS.test(consumer)) return;
    if (step === "code") paid = [...paid, { consumer, amount: "1240" }];
    step = NEXT[step];
  },
  page() {
    const { title, body } = PAGES[step]();
    if (step === "paid") step = "number";
    return pageOf({ title, header: HEADER, body });
  },
};
