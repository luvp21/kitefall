import assert from "node:assert/strict";
import { test } from "node:test";
import { type ElementFacts, deletesFiles, describeDelete, isOwnCleanup, isPayment, isPrivateField, isPublicUrl, isSimple, isUnclear, fillsCart, mayLeadOn, needsYes, signsIn } from "../src/gate.ts";

const element = (given: Partial<ElementFacts>): ElementFacts => ({ tag: "button", type: "button", label: "", form: null, ...given });
const form = { isSearch: false, fields: 5 };
const search = { isSearch: true, fields: 1 };

test("asks before anything final", () => {
  for (const label of ["Submit application", "Send", "Pay ₹499", "Buy now", "Delete repository", "Post", "Checkout", "जमा करें"]) {
    assert.ok(needsYes("click", element({ label })), label);
  }
  assert.ok(needsYes("click", element({ type: "submit", label: "Okay", form })), "an innocent label still submits a form");
  assert.ok(needsYes("enter", element({ tag: "input", type: "text", label: "Email", form })), "Enter submits forms too");
});

test("asks before ticking a promise for the user", () => {
  assert.ok(needsYes("click", element({ tag: "input", type: "checkbox", label: "I confirm the details are correct" })));
  assert.equal(needsYes("click", element({ tag: "input", type: "radio", label: "Remote" })), null);
});

test("does not interrupt ordinary browsing", () => {
  assert.equal(needsYes("click", element({ tag: "a", label: "How to send money abroad" })), null);
  assert.equal(needsYes("click", element({ label: "Show more" })), null);
  assert.equal(needsYes("enter", element({ tag: "input", type: "search", label: "Search", form: search })), null);
  assert.equal(needsYes("click", element({ type: "submit", label: "Search", form: search })), null);
  assert.equal(needsYes("enter", element({ tag: "textarea", type: "textarea", label: "Message", form })), null);
});

test("finding out, saving a file and going to the next page need no yes, but sending something off does, whatever the button says first", () => {
  const press = (label: string, fields = 1) => element({ type: "submit", label, form: { isSearch: false, fields } });
  for (const label of ["Search Dues", "Search Paid", "Show bill", "View status", "Track", "Check dues", "Go", "Get details", "Download", "Download receipt", "Print", "Export to Excel", "Save as PDF", "Next", "Next page »", "Back", "डाउनलोड", "શોધો"]) {
    assert.equal(needsYes("click", press(label)), null, label);
    assert.ok(isSimple("click", press(label)), `the page may send its form for “${label}”`);
  }
  assert.equal(needsYes("click", press("Search trains", 6)), null, "from, to, day and class");
  for (const label of ["Modify Search", "Edit search", "Refine results", "Change search", "New search"]) assert.equal(needsYes("click", press(label, 6)), null, label);
  for (const label of ["Modify booking", "Change password", "New search and pay", "Edit details", "Update"]) assert.ok(needsYes("click", press(label, 6)), label);
  assert.ok(needsYes("click", press("Search", 12)), "a form this long is about the user");
  for (const label of ["Check and pay", "View and confirm", "Show my interest", "Check in", "Go live", "Continue", "Submit", "Download and pay ₹50", "Next: I agree", "Search Dues and agree to the terms", "Getaway"]) {
    assert.ok(needsYes("click", press(label)), label);
    assert.ok(!isSimple("click", press(label)), label);
  }
});

test("Enter in a field does what the form's own button says", () => {
  const field = (submit: string) => element({ tag: "input", type: "text", label: "Tenement number", form: { isSearch: false, fields: 1, submit } });
  assert.equal(needsYes("enter", field("Search Dues")), null);
  assert.ok(needsYes("enter", field("Send")));
  assert.ok(needsYes("enter", field("")));
});

test("leaves passwords, cards and IDs to the user", () => {
  for (const label of ["Enter OTP", "Card number", "CVV", "Aadhaar number", "PAN", "ATM PIN"]) assert.ok(isPrivateField({ type: "text", label }), label);
  assert.ok(isPrivateField({ type: "password", label: "" }));
  for (const label of ["Full name", "Company", "Spin the wheel", "PIN code", "Pincode"]) assert.ok(!isPrivateField({ type: "text", label }), label);
});

test("notices commands that delete files", () => {
  for (const command of ["rm -rf build", "ls && rm a.txt", "find . -name '*.log' -delete", "python3 -c 'import shutil; shutil.rmtree(\"x\")'", "git reset --hard"]) {
    assert.ok(deletesFiles(command), command);
  }
  for (const command of ["ls -la", "npm run format", "python3 -m unittest", "grep -rm1 term ."]) assert.ok(!deletesFiles(command), command);
});

test("only opens public websites", () => {
  for (const url of ["https://github.com/sarvamai", "http://example.com", "https://8.8.8.8/"]) assert.ok(isPublicUrl(url), url);
  for (const url of ["http://localhost:4747/api", "http://127.0.0.1:4747", "http://2130706433/", "http://0x7f.1/", "http://192.168.1.1", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "file:///etc/passwd", "javascript:alert(1)", "http://router/", "http://a.localhost", "nonsense"]) {
    assert.ok(!isPublicUrl(url), url);
  }
  assert.ok(isPublicUrl("http://127.0.0.1:3223/form.html", ["127.0.0.1:3223"]));
});

test("names what is deleted only when that is certain", () => {
  assert.equal(describeDelete("cd /work && rm -f a.txt"), "Delete a.txt");
  assert.equal(describeDelete("rm a b c d"), "Delete 4 files or folders");
  for (const command of ["rm *.txt", "rm \"$FILE\"", "rm a.txt; find . -delete", "python3 -c 'import os; os.remove(\"a\")'"]) assert.equal(describeDelete(command), "Run a command that deletes files", command);
});

test("clears away its own files without asking, and nothing else", () => {
  const own = new Set([".scripts/deck.py"]);
  for (const command of ["rm -rf /tmp/deck && ls", "cd /work && rm .scripts/deck.py", "rm /work/.scripts/deck.py"]) assert.ok(isOwnCleanup(command, own), command);
  for (const command of ["rm sales.csv", "rm -rf /tmp/x sales.csv", "rm -rf /tmp/../work", "rm -rf /tmp", "cd cart-app && rm .scripts/deck.py", "ln -s /work /tmp/x; rm -rf /tmp/x/", "rm -rf /tmp/*", "rm /tmp/a; find . -delete"]) assert.ok(!isOwnCleanup(command, own), command);
});

test("lets it clear its own things in /tmp, but only in the one form that can't mean anywhere else", () => {
  const none = new Set<string>();
  for (const command of ["cd /tmp && rm -rf xl_check && mkdir xl_check && cd xl_check && unzip -q /work/a.xlsx", "cd /tmp && rm -rf a b.txt", "cd /tmp && rm out.pdf; ls"]) assert.ok(isOwnCleanup(command, none), command);
  for (const command of [
    "(cd /tmp) && rm -rf data", "cd /tmp | rm -rf data", "cd /tmp || rm -rf data", "cd /tmp; rm -rf data", "cd /tmp & rm -rf data", "echo hi && cd /tmp && rm -rf data", "cd /tmp && rm -rf ../work", "cd /tmp && rm -rf /work/data",
    "cd /tmp && rm -rf a/../../work", "cd /tmp && rm -rf *", "cd /tmp && rm -rf $X", "cd /tmp && rm -rf a && rm -rf /work/data", "cd /tmp && rm -rf a && cd /work && find . -delete", "cd /tmp/x && rm -rf data", "cd /tmp && rm a | rm b", "cd /tmp && rm a & rm b",
  ]) assert.ok(!isOwnCleanup(command, none), command);
});

test("filling a cart needs no yes, but paying, or sending something along with it, does", () => {
  const cart = { isSearch: false, fields: 1, empty: [], written: 0 };
  const button = (label: string, form: typeof cart | null = cart) => ({ tag: "button", type: "submit", label, form });
  for (const label of ["Add to cart", "Add Moong dal 1 kg to cart", "Add to your basket"]) assert.equal(needsYes("click", button(label)), null);
  assert.ok(needsYes("click", button("Add to cart and pay now")));
  assert.ok(needsYes("click", button("Place order")));
  assert.ok(needsYes("click", button("Add to cart", { ...cart, written: 1 })), "a name or note was typed in");
  assert.ok(needsYes("click", button("Add to cart", { isSearch: false, fields: 2 } as typeof cart)), "a page that doesn't say what is typed in");
});

test("a cart button is known however long the product's name is", () => {
  for (const label of ["Add to cart", "Add Coffee powder 50 g to cart", "Add to cart, Sony WH-1000XM5 wireless headphones"]) assert.equal(fillsCart(label), true);
  assert.equal(fillsCart("Add a note to the order"), false);
});

test("a button that takes money is the user's, and one that only leads there is not", () => {
  const button = (label: string, tag = "button") => ({ tag, type: tag === "a" ? "" : "submit", label, form: { isSearch: false, fields: 1 } }) as ElementFacts;
  for (const label of ["Pay ₹1,240", "Pay Rs. 1240", "Pay now", "PAY", "Pay securely", "Confirm and pay", "Make payment", "Place order & pay ₹499", "भुगतान करें"]) assert.ok(isPayment(button(label)), label);
  for (const label of ["Pay bill", "Payment history", "Proceed to payment", "Place order", "Payslip", "Pay later", "Submit"]) assert.ok(!isPayment(button(label)), label);
  assert.ok(!isPayment(button("Pay now", "a")), "a link only opens a page");
  assert.ok(isPrivateField({ type: "text", label: "Enter the 6-digit code" }) && isPrivateField({ type: "text", label: "Verification code" }));
  assert.ok(!isPrivateField({ type: "text", label: "Course code" }));
});

test("a model may only be asked about a button that no rule settles, on a form with nothing personal in it", () => {
  const press = (label: string, asks = ["Seat number (text)"], about = "Results 2026") => element({ type: "submit", label, form: { isSearch: false, fields: asks.length, about, asks } });
  for (const label of ["Proceed", "Continue", "OK", "PNR status", "આગળ વધો"]) assert.ok(isUnclear("click", press(label)), label);
  for (const label of ["Submit", "Pay now", "Confirm", "Book", "I agree", "Send", "Delete", "जमा करें", ""]) assert.ok(!isUnclear("click", press(label)), `“${label}” is always asked about`);
  for (const field of ["Your name (text)", "Mobile number (tel)", "Contact (email)", "Your reply (textarea)", "Paper (file)", "Amount (text)", "To account (text)", "Password (password)", "नाम (text)"]) assert.ok(!isUnclear("click", press("Continue", ["Course (text)", field])), field);
  assert.ok(!isUnclear("click", press("Continue", Array.from({ length: 12 }, () => "Course (text)"))), "a long form is about the user");
  assert.ok(!isUnclear("click", press("Continue", ["Course (text)"], "")), "nothing is known about the page");
  assert.ok(!isUnclear("click", element({ type: "submit", label: "Continue", form: { isSearch: false, fields: 1 } })), "an older extension doesn't tell what the fields are");
  assert.ok(needsYes("click", press("Proceed")), "without the model it still asks");
});

test("a password goes off by the user's own hand only", () => {
  const signIn = { isSearch: false, fields: 3, submit: "SIGN IN", asks: ["User Name (text)", "Password (password)", "Send me a code instead (checkbox)"] };
  assert.ok(signsIn("click", element({ type: "submit", label: "SIGN IN", form: signIn })));
  assert.ok(signsIn("click", element({ label: "Log in", form: signIn })), "a button that is pressed by script");
  assert.ok(signsIn("enter", element({ tag: "input", type: "text", label: "User Name", form: signIn })));
  assert.ok(!signsIn("click", element({ label: "Show password", form: signIn })));
  assert.ok(!signsIn("click", element({ type: "submit", label: "Search", form: { isSearch: false, fields: 30, asks: signIn.asks } })), "one form around a whole page");
  assert.ok(!signsIn("click", element({ label: "Login", form: null })), "a button that only opens the sign-in");
});

test("only a button that starts the booking they asked for may go on without them", () => {
  const said = "Book a train ticket to Surat on 24 February";
  for (const label of ["Book Now", "Book", "BOOK TICKETS", "Reserve seats"]) assert.ok(mayLeadOn("click", element({ label }), said), label);
  assert.ok(!mayLeadOn("click", element({ label: "Book Now" }), "Which trains go to Surat?"), "nobody asked for a booking");
  assert.ok(!mayLeadOn("click", element({ label: "Book Now" }), "Book a table for two"), "a table is booked with one press");
  assert.ok(!mayLeadOn("click", element({ label: "Confirm booking" }), said));
  assert.ok(!mayLeadOn("click", element({ label: "Book Now", form: { ...form, asks: ["Passenger name (text)"] } }), said), "a form about the user");
  assert.ok(!mayLeadOn("enter", element({ label: "Book Now" }), said));
});

test("the keys in the name of a button change nothing about what it does", () => {
  const cart = { ...form, fields: 3, written: 0 };
  assert.equal(needsYes("click", element({ type: "submit", label: "Add to cart, shift, alt, K", form: cart })), null);
  assert.ok(isSimple("click", element({ type: "submit", label: "Add to cart, shift, alt, K", form: cart })));
  assert.ok(needsYes("click", element({ type: "submit", label: "Buy now, shift, alt, B", form: cart })));
  assert.ok(needsYes("click", element({ type: "submit", label: "Add to cart and pay, shift, alt, K", form: cart })));
});

test("buying once instead of every month is a choice, not an order", () => {
  assert.equal(needsYes("click", element({ tag: "button", label: "One-time purchase ₹442.00" })), null);
  assert.ok(needsYes("click", element({ tag: "button", label: "Purchase" })));
  assert.ok(needsYes("click", element({ type: "submit", label: "One-time purchase", form: { ...form, fields: 3, written: 0 } })));
});

test("searching is never taken for a sign-in, and choosing from a list sends nothing", () => {
  const form = { isSearch: false, fields: 5, asks: ["From", "To", "Date", "Email (email)", "Password (password)"] };
  assert.ok(!signsIn("click", element({ type: "submit", label: "Search Bus", form })));
  assert.equal(needsYes("click", element({ type: "submit", label: "Search Bus", form })), null);
  assert.ok(signsIn("click", element({ type: "submit", label: "Continue", form })));
  assert.equal(needsYes("enter", element({ tag: "select", type: "select-one", label: "---Select State Name--- Assam Bihar", form: { isSearch: false, fields: 1, asks: ["State"] } })), null);
});

test("a form with only a search box needs no yes, also when its button has no name", () => {
  const form = { isSearch: false, fields: 1, about: "", asks: ["Search Product, Category, Brand..."] };
  const box = element({ tag: "input", type: "text", label: "Search Product, Category, Brand...", form });
  assert.equal(needsYes("enter", box), null);
  assert.equal(needsYes("click", element({ type: "submit", label: "", form })), null);
  assert.ok(needsYes("click", element({ type: "submit", label: "Subscribe", form })), "what the button says counts more");
  assert.ok(needsYes("enter", element({ tag: "input", type: "text", label: "Search", form: { ...form, submit: "Send" } })));
  assert.ok(needsYes("enter", element({ tag: "input", type: "text", label: "Your name", form: { ...form, asks: ["Your name"] } })));
  assert.ok(needsYes("enter", { ...box, form: { ...form, fields: 2, asks: [...form.asks, "Email (email)"] } }));
});
