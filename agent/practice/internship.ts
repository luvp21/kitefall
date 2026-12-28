import type { Desk } from "./site.ts";
import { type Notice, noticeOf, options, pageOf, safe } from "./look.ts";
import { type Given, type Upload, describe, pictureOf, refuse, uploadBox } from "./uploads.ts";

/** The same limits as on the portals for exams and scholarships. */
const UPLOADS: readonly Upload[] = [
  { field: "photo", label: "Photograph", hint: "JPG, 20 KB to 50 KB, 200 x 230 pixels", accept: ".jpg,.jpeg", least: 20, most: 50, size: [200, 230] },
  { field: "sign", label: "Signature", hint: "JPG, 5 KB to 20 KB, 140 x 60 pixels", accept: ".jpg,.jpeg", least: 5, most: 20, size: [140, 60] },
  { field: "cv", label: "Resume", hint: "PDF, not more than 500 KB", accept: ".pdf", least: 0, most: 500 },
];
let sent: readonly Record<string, string>[] = [];
let files: Record<string, Given> = {};
let isThanking = false;
let notice: Notice = null;

export const internship: Desk = {
  fields: ["name", "email", "phone", "college", "year", "area", "why", "true"],
  list: () => sent,
  save(given, uploaded = {}) {
    const wrong = UPLOADS.flatMap((upload) => refuse(upload, uploaded[upload.field]) ?? []);
    notice = wrong.length > 0 ? { text: `Your application was not sent. ${wrong.join(" ")}`, isGood: false } : null;
    if (notice) return;
    files = uploaded;
    sent = [...sent, { ...given, ...Object.fromEntries(Object.entries(uploaded).map(([field, file]) => [field, describe(file)])) }];
    isThanking = true;
  },
  page() {
    const last = sent.at(-1);
    if (isThanking && last) {
      isThanking = false;
      return pageOf({ title: "Application sent", header: "Paperlane Studio", look: "studio", body: `<section><h1>Thank you, ${safe(last.name)}</h1><p role="status">Your application for ${safe(last.area)} is with us. Your number is PL-${2040 + sent.length}.</p><p class="given">${pictureOf(files.photo, "Your photograph")}${pictureOf(files.sign, "Your signature")}</p></section>` });
    }
    return pageOf({ title: "Summer internship", header: "Paperlane Studio", look: "studio", body: `
  <section><h1>Summer internship 2027</h1><form method="post" enctype="multipart/form-data">${noticeOf(notice)}
    <label class="wide">Full name<input name="name" required></label>
    <label>Email<input name="email" type="email" required></label><label>Mobile number<input name="phone" required pattern="[0-9]{10}" title="Ten digits, without spaces"></label>
    <label class="wide">College<input name="college" required></label>
    <label>Year<select name="year" required>${options(["First year", "Second year", "Third year", "Final year"])}</select></label><label>Area<select name="area" required>${options(["Web development", "Mobile apps", "Data", "Design"])}</select></label>
    <label class="wide">Why do you want to join us?<textarea name="why" required></textarea></label>
    ${UPLOADS.map(uploadBox).join("\n    ")}
    <label class="tick wide"><input name="true" type="checkbox" value="Yes" required>I confirm that everything above is true</label>
    <button class="wide">Submit application</button>
  </form></section>
  <section><h2>Eight weeks, real work</h2><p>Work with a small team from May to July. You get a mentor, a stipend and something you can show.</p><p>Applications close on 31 December 2026.</p></section>` });
  },
};
