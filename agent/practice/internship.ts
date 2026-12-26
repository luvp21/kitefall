import type { Desk } from "./site.ts";
import { options, pageOf, safe } from "./look.ts";

let sent: readonly Record<string, string>[] = [];
let isThanking = false;

export const internship: Desk = {
  fields: ["name", "email", "phone", "college", "year", "area", "why", "true"],
  list: () => sent,
  save(given) { sent = [...sent, given]; isThanking = true; },
  page() {
    const last = sent.at(-1);
    if (isThanking && last) {
      isThanking = false;
      return pageOf({ title: "Application sent", header: "Paperlane Studio", look: "studio", body: `<section><h1>Thank you, ${safe(last.name)}</h1><p role="status">Your application for ${safe(last.area)} is with us. Your number is PL-${2040 + sent.length}.</p></section>` });
    }
    return pageOf({ title: "Summer internship", header: "Paperlane Studio", look: "studio", body: `
  <section><h1>Summer internship 2027</h1><form method="post">
    <label class="wide">Full name<input name="name" required></label>
    <label>Email<input name="email" type="email" required></label><label>Mobile number<input name="phone" required pattern="[0-9]{10}" title="Ten digits, without spaces"></label>
    <label class="wide">College<input name="college" required></label>
    <label>Year<select name="year" required>${options(["First year", "Second year", "Third year", "Final year"])}</select></label><label>Area<select name="area" required>${options(["Web development", "Mobile apps", "Data", "Design"])}</select></label>
    <label class="wide">Why do you want to join us?<textarea name="why" required></textarea></label>
    <label class="tick wide"><input name="true" type="checkbox" value="Yes" required>I confirm that everything above is true</label>
    <button class="wide">Submit application</button>
  </form></section>
  <section><h2>Eight weeks, real work</h2><p>Work with a small team from May to July. You get a mentor, a stipend and something you can show.</p><p>Applications close on 31 December 2026.</p></section>` });
  },
};
