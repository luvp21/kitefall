import type { Desk } from "./site.ts";
import { type Notice, noticeOf, options, pageOf, tableOf } from "./look.ts";

const COURSES = ["Computer Science and Engineering", "Mechanical Engineering", "Electrical Engineering", "Civil Engineering"];
let students: readonly Record<string, string>[] = [];
let notice: Notice = null;

export const admissions: Desk = {
  fields: ["first", "last", "gender", "course", "born", "phone", "hostel", "session"],
  list: () => students,
  /** Refuses what a real office would: a number it already has. */
  save(given) {
    const name = `${given.first} ${given.last}`;
    const known = students.find(({ phone }) => phone === given.phone);
    if (known) { notice = { text: `${name} was not added. This mobile number is already in use by ${known.first} ${known.last}.`, isGood: false }; return; }
    students = [...students, given];
    notice = { text: `${name} was added to the register.`, isGood: true };
  },
  page() {
    const told = noticeOf(notice);
    notice = null;
    return pageOf({ title: "New student", header: "Riverside College, admissions office", body: `${told}
  <section><h1>New student</h1><form method="post">
    <label>First name<input name="first" required></label><label>Last name<input name="last" required></label>
    <label>Gender<select name="gender" required>${options(["Female", "Male", "Other"])}</select></label><label>Date of birth<input name="born" type="date" required></label>
    <label class="wide">Course<select name="course" required>${options(COURSES)}</select></label>
    <label>Mobile number<input name="phone" required pattern="[0-9]{10}" title="Ten digits, without spaces"></label><label>Session<input name="session" required></label>
    <label class="tick wide"><input name="hostel" type="checkbox" value="Yes">Needs a hostel room</label>
    <button class="wide">Save student</button>
  </form></section>
  <section><h2>${students.length} on the register</h2>${tableOf(["Name", "Course", "Born", "Mobile", "Hostel"], students.toReversed().map(({ first, last, course, born, phone, hostel }) => [`${first} ${last}`, course, born, phone, hostel || "No"]))}</section>` });
  },
};
