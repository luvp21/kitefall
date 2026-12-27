// Make-believe websites to try Kitefall on, without touching a real one. Run: npm run practice
import { type ServerResponse, createServer } from "node:http";
import { bill } from "./bill.ts";
import { internship } from "./internship.ts";
import { marksOffice } from "./marks.ts";
import { admissions } from "./students.ts";

/** One page with a form, and what it has taken so far. */
export type Desk = { fields: readonly string[]; list: () => readonly Record<string, string>[]; save: (given: Record<string, string>) => void; page: () => string };

const PORT = Number(process.env.PRACTICE_PORT ?? 4750);
const MOST_SENT = 5000;
const DESKS: Record<string, Desk> = { "/students/new": admissions, "/marks/new": marksOffice, "/internship": internship, "/bill": bill };
const LISTS: Record<string, Desk> = { "/students.json": admissions, "/marks.json": marksOffice, "/internship.json": internship, "/bill.json": bill };

const send = (response: ServerResponse, status: number, body: string, type = "text/html; charset=utf-8") => response.writeHead(status, { "Content-Type": type }).end(body);

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://practice");
  if (LISTS[pathname]) { send(response, 200, JSON.stringify(LISTS[pathname].list()), "application/json"); return; }
  const desk = DESKS[pathname];
  if (!desk) { response.writeHead(302, { Location: "/students/new" }).end(); return; }
  if (request.method !== "POST") { send(response, 200, desk.page()); return; }
  let body = "";
  for await (const chunk of request) body = (body + chunk).slice(0, MOST_SENT);
  const form = new URLSearchParams(body);
  desk.save(Object.fromEntries(desk.fields.map((field) => [field, form.get(field) ?? ""])));
  response.writeHead(303, { Location: pathname }).end();
}).listen(PORT, "127.0.0.1", () => console.log(`Four practice sites are open on http://127.0.0.1:${PORT}
  ${"/students/new"}  the list for it is practice/students.csv
  ${"/marks/new"}     the list for it is practice/marks.csv
  ${"/internship"}    a form to apply with
  ${"/bill"}          a bill to pay, with made-up card details`));
