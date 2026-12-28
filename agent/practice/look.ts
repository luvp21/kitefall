export const safe = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
export const options = (list: readonly string[]) => ["", ...list].map((one) => `<option value="${one}">${one || "Choose"}</option>`).join("");
export type Notice = { text: string; isGood: boolean } | null;
export const noticeOf = (notice: Notice) => (notice ? `<p class="notice${notice.isGood ? "" : " bad"}" role="status">${safe(notice.text)}</p>` : "");
export const tableOf = (heads: readonly string[], rows: readonly (readonly string[])[]) => `<table><tr>${heads.map((head) => `<th>${head}</th>`).join("")}</tr>${rows.map((row) => `<tr>${row.map((cell) => `<td>${safe(cell)}</td>`).join("")}</tr>`).join("")}</table>`;

const STYLE = `
  :root { color-scheme: light; font: 16px/24px system-ui, sans-serif; color: #1d2a26; background: #eef1ec; --main: #1f4a3d; --line: #d5dbd3; }
  :root[data-look="studio"] { color: #221d2e; background: #f3f1ee; --main: #3b2f63; --line: #ddd8d0; }
  body { margin: 0; } header { padding: 16px 32px; background: var(--main); color: #fff; font-weight: 600; }
  main { display: grid; grid-template-columns: minmax(0, 460px) minmax(0, 1fr); gap: 32px; max-width: 1120px; margin: 32px auto; padding: 0 32px; }
  h1 { margin: 0 0 16px; font-size: 24px; line-height: 32px; } h2 { margin: 0 0 12px; font-size: 18px; } p { margin: 0 0 16px; }
  form { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 24px; border-radius: 8px; background: #fff; border: 1px solid var(--line); }
  label { display: grid; gap: 4px; font-size: 14px; } .wide { grid-column: 1 / -1; } .tick { display: flex; align-items: center; gap: 8px; }
  input:not([type=checkbox]), select, textarea { box-sizing: border-box; width: 100%; height: 40px; padding: 0 12px; border: 1px solid #a9b5ad; border-radius: 6px; font: inherit; background: #fff; }
  textarea { height: 96px; padding: 8px 12px; }
  button { height: 44px; border: 0; border-radius: 6px; background: var(--main); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  .upload { display: grid; grid-template-columns: 1fr auto; gap: 0 16px; padding: 12px 16px; border: 1px solid var(--line); border-radius: 6px; font-size: 14px; } .upload small { grid-row: 2; }
  .upload input { display: none; } .pick { grid-row: 1 / 3; grid-column: 2; align-self: center; padding: 6px 12px; border: 1px solid #a9b5ad; border-radius: 6px; cursor: pointer; } .upload output { grid-column: 1 / -1; font-weight: 600; }
  .given { display: flex; align-items: center; gap: 24px; } .given img { border: 1px solid var(--line); }
  .notice { grid-column: 1 / -1; margin: 0; padding: 12px 16px; border-radius: 6px; background: #dcefe2; } .notice.bad { background: #f8dfdb; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; background: #fff; } th, td { padding: 8px 12px; border: 1px solid var(--line); text-align: left; }`;

export const pageOf = ({ title, header, look = "college", body }: { title: string; header: string; look?: "college" | "studio"; body: string }) =>
  `<!doctype html><html lang="en" data-look="${look}"><meta charset="utf-8"><title>${title}</title><style>${STYLE}</style><header>${header} (practice)</header><main>${body}</main></html>`;
