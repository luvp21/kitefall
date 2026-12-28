import { safe } from "./look.ts";

/** A file as it came with the form. */
export type Given = { name: string; data: Buffer };
/** What the desk takes in one upload box, with the words the page has for it. */
export type Upload = { field: string; label: string; hint: string; accept: string; least: number; most: number; size?: readonly [number, number] };

const KB = 1024;
/** Every part of a JPEG says how long it is. The one that starts like this has the size of the picture. */
const HAS_SIZE = (mark: number) => mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark);

export function sizeOfJpeg(data: Buffer): readonly [number, number] | null {
  if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8) return null;
  for (let at = 2; at + 9 < data.length && data[at] === 0xff; at += 2 + data.readUInt16BE(at + 2)) if (HAS_SIZE(data[at + 1])) return [data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)];
  return null;
}

/** Why the desk sends a file back, the way real portals do, or null if it takes it. */
export function refuse({ label, accept, least, most, size }: Upload, file: Given | undefined): string | null {
  if (!file || file.data.length === 0) return `${label} is missing.`;
  const isPdf = file.data.toString("latin1", 0, 4) === "%PDF";
  const across = sizeOfJpeg(file.data);
  if (accept === ".pdf" ? !isPdf : !across) return `${label} must be a ${accept === ".pdf" ? "PDF" : "JPG"} file.`;
  if (file.data.length < least * KB || file.data.length > most * KB) return `${label} must be ${least > 0 ? `between ${least} KB and ${most} KB` : `at most ${most} KB`}. This file has ${Math.round(file.data.length / KB)} KB.`;
  return size && across && (across[0] !== size[0] || across[1] !== size[1]) ? `${label} must be ${size[0]} x ${size[1]} pixels. This one has ${across[0]} x ${across[1]}.` : null;
}

export const uploadBox = ({ field, label, hint, accept }: Upload) => `<div class="wide upload"><strong>${label}</strong><small>${hint}</small><label class="pick">Choose file<input type="file" name="${field}" accept="${accept}" onchange="this.closest('.upload').querySelector('output').textContent = this.files[0] ? this.files[0].name : ''"></label><output></output></div>`;
export const pictureOf = (file: Given | undefined, about: string) => (file ? `<img alt="${safe(about)}" src="data:image/jpeg;base64,${file.data.toString("base64")}">` : "");
export const describe = ({ name, data }: Given) => [name, `${Math.round(data.length / KB)} KB`, sizeOfJpeg(data)?.join(" x ")].filter(Boolean).join(", ");
