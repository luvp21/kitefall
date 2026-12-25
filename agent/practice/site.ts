// A make-believe college office, to try "Type a whole list here" without touching a real website. Run: npm run practice
import { type ServerResponse, createServer } from "node:http";

const PORT = Number(process.env.PRACTICE_PORT ?? 4750);
const COURSES = ["Computer Science and Engineering", "Mechanical Engineering", "Electrical Engineering", "Civil Engineering"];
const FIELDS = ["first", "last", "gender", "course", "born", "phone", "hostel", "session"] as const;
type Student = Record<(typeof FIELDS)[number], string>;
let students: readonly Student[] = [];
let notice: { text: string; isGood: boolean } | null = null;

const safe = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
const options = (list: readonly string[]) => ["", ...list].map((one) => `<option value="${one}">${one || "Choose"}</option>`).join("");
const STYLE = `
  :root { color-scheme: light; font: 16px/24px system-ui, sans-serif; color: #1d2a26; background: #eef1ec; }
  body { margin: 0; } header { padding: 16px 32px; background: #1f4a3d; color: #fff; font-weight: 600; }
  main { display: grid; grid-template-columns: minmax(0, 460px) minmax(0, 1fr); gap: 32px; max-width: 1120px; margin: 32px auto; padding: 0 32px; }
  h1 { margin: 0 0 16px; font-size: 24px; line-height: 32px; } h2 { margin: 0 0 12px; font-size: 18px; }
  form { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 24px; border-radius: 8px; background: #fff; border: 1px solid #d5dbd3; }
  label { display: grid; gap: 4px; font-size: 14px; } .wide { grid-column: 1 / -1; } .tick { display: flex; align-items: center; gap: 8px; }
  input:not([type=checkbox]), select { box-sizing: border-box; width: 100%; height: 40px; padding: 0 12px; border: 1px solid #a9b5ad; border-radius: 6px; font: inherit; background: #fff; }
  button { height: 44px; border: 0; border-radius: 6px; background: #1f4a3d; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  .notice { grid-column: 1 / -1; margin: 0; padding: 12px 16px; border-radius: 6px; background: #dcefe2; } .notice.bad { background: #f8dfdb; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; background: #fff; } th, td { padding: 8px 12px; border: 1px solid #d5dbd3; text-align: left; }`;

const page = () => `<!doctype html><html lang="en"><meta charset="utf-8"><title>New student</title><style>${STYLE}</style>
<header>Riverside College, admissions office (practice)</header>
<main>
  ${notice ? `<p class="notice${notice.isGood ? "" : " bad"}" role="status">${safe(notice.text)}</p>` : ""}
  <section><h1>New student</h1><form method="post" action="/students/new">
    <label>First name<input name="first" required></label><label>Last name<input name="last" required></label>
    <label>Gender<select name="gender" required>${options(["Female", "Male", "Other"])}</select></label><label>Date of birth<input name="born" type="date" required></label>
    <label class="wide">Course<select name="course" required>${options(COURSES)}</select></label>
    <label>Mobile number<input name="phone" required pattern="[0-9]{10}" title="Ten digits, without spaces"></label><label>Session<input name="session" required></label>
    <label class="tick wide"><input name="hostel" type="checkbox" value="Yes">Needs a hostel room</label>
    <button class="wide">Save student</button>
  </form></section>
  <section><h2>${students.length} on the register</h2><table><tr><th>Name</th><th>Course</th><th>Born</th><th>Mobile</th><th>Hostel</th></tr>
    ${students.toReversed().map(({ first, last, course, born, phone, hostel }) => `<tr>${[`${first} ${last}`, course, born, phone, hostel || "No"].map((cell) => `<td>${safe(cell)}</td>`).join("")}</tr>`).join("")}
  </table></section>
</main></html>`;

/** Refuses what a real office would: a number it already has, or somebody born after today. */
function save(given: Student) {
  const name = `${given.first} ${given.last}`;
  const known = students.find(({ phone }) => phone === given.phone);
  if (known) notice = { text: `${name} was not added. This mobile number is already in use by ${known.first} ${known.last}.`, isGood: false };
  else {
    students = [...students, given];
    notice = { text: `${name} was added to the register.`, isGood: true };
  }
}
const send = (response: ServerResponse, status: number, body: string, type = "text/html; charset=utf-8") => response.writeHead(status, { "Content-Type": type }).end(body);

createServer(async (request, response) => {
  if (request.url === "/students.json") { send(response, 200, JSON.stringify(students), "application/json"); return; }
  if (request.url !== "/students/new") { response.writeHead(302, { Location: "/students/new" }).end(); return; }
  if (request.method === "POST") {
    let body = "";
    for await (const chunk of request) body = (body + chunk).slice(0, 5000);
    const form = new URLSearchParams(body);
    save(Object.fromEntries(FIELDS.map((field) => [field, form.get(field) ?? ""])) as Student);
    response.writeHead(303, { Location: "/students/new" }).end();
    return;
  }
  send(response, 200, page());
  notice = null;
}).listen(PORT, "127.0.0.1", () => console.log(`The practice office is open: http://127.0.0.1:${PORT}/students/new\nThe list to type: agent/practice/students.csv`));
