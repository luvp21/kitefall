/** Upload boxes the way websites really build them: most hide the real one, and some only make it when a button is pressed. */
export const UPLOADS = `<title>Apply</title><style>.off{position:absolute;opacity:0;width:1px;height:1px}</style><h1>Application</h1><p id="out"></p>
<form method="post" action="/sent"><p><label>Full name <input name="name"></label></p>
<div><label for="photo">Photograph *</label><input type="file" id="photo" accept=".jpg,.jpeg" onchange="out.textContent = 'Photo is ' + this.files[0].name + ', ' + this.files[0].size + ' bytes, ' + this.files[0].type"><small>JPG, 20 KB to 50 KB, 200 x 230 px</small></div>
<div><h4>Signature</h4><p>JPG, max 20 KB</p><button type="button" onclick="this.nextElementSibling.click()">Choose file</button><input type="file" hidden></div>
<label style="display:block">Drag and drop or browse<br>Resume (PDF up to 2 MB)<input type="file" accept="application/pdf" style="display:none"></label>
<table><tr><td>10th marksheet</td><td><input type="file" name="ten" class="off"><label for="none">Browse</label></td><td>Max 300 KB</td></tr><tr><td>12th marksheet</td><td><input type="file" name="twelve"></td><td>Max 300 KB</td></tr></table>
<p>Any letters (you may send several)</p><input type="file" name="letters" multiple><p>Your work, as one PDF</p><input type="file" name="work" onchange="out.textContent = 'Took ' + this.files[0].name; this.value = ''">
<button type="button" id="more" onclick="const box = document.createElement('input'); box.type = 'file'; box.accept = '.pdf'; box.onchange = () => { out.textContent = 'Certificate is ' + box.files[0].name; }; box.click()">Add a certificate</button>
<button>Submit application</button></form><div style="height:0;overflow:hidden"><input type="file" name="unseen" style="display:none"></div>`;

const LINES = [
  /^\[2\] upload Photograph \* \(has: ""\) \(takes: \.jpg,\.jpeg\) \(says: JPG, 20 KB to 50 KB, 200 x 230 px\)$/m,
  /^\[(\d+)\] upload Signature \(has: ""\) \(says: JPG, max 20 KB, Choose file\)$/m,
  /^\[(\d+)\] upload Resume \(PDF up to 2 MB\) \(has: ""\) \(takes: application\/pdf\) \(says: Drag and drop or browse\)$/m,
  /^\[(\d+)\] upload 10th marksheet \(has: ""\) \(says: Browse, Max 300 KB\)$/m,
  /^\[(\d+)\] upload 12th marksheet \(has: ""\) \(says: Max 300 KB\)$/m,
  /^\[(\d+)\] upload Any letters \(you may send several\) \(has: ""\) \(several files\)$/m,
  /^\[(\d+)\] upload Your work, as one PDF \(has: ""\)$/m,
];
/** What the agent has to see of that page. */
export const missingLines = (page: string) => LINES.filter((line) => !line.test(page)).map(String);
export const numberOf = (page: string, name: string) => Number(new RegExp(`^\\[(\\d+)\\] \\S+ ${name}`, "m").exec(page)?.[1]);
export const PDF = { type: "application/pdf", data: Buffer.from("%PDF-1.4 made up").toString("base64"), isMore: false };
