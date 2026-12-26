import font from "@fontsource-variable/anek-latin/files/anek-latin-latin-wght-normal.woff2?url";
import { SIDE } from "./Poster";

const SCALE = 2;
const VARIABLE = /var\((--[\w-]+)\)/g;

/** A picture can't reach the page's colours and letters, so both go into it. */
async function standAlone(poster: SVGSVGElement): Promise<string> {
  const styles = getComputedStyle(poster);
  const probe = document.createElement("i");
  poster.parentElement?.append(probe);
  // A light-dark() colour is only worked out once something is painted with it.
  const colour = (name: string) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
  const copy = poster.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("width", `${SIDE * SCALE}`);
  copy.setAttribute("height", `${SIDE * SCALE}`);
  const text = new XMLSerializer().serializeToString(copy).replace(VARIABLE, (_, name) => (styles.getPropertyValue(name) ? colour(name) : "none"));
  probe.remove();
  const letters = await (await fetch(font)).blob();
  const data = await new Promise<string>((done, fail) => { const reader = new FileReader(); reader.onload = () => done(String(reader.result)); reader.onerror = () => fail(reader.error); reader.readAsDataURL(letters); });
  return text.replace(/(<svg[^>]*>)/, `$1<style>@font-face{font-family:"Anek Latin Variable";src:url(${data}) format("woff2");font-weight:100 800}</style>`);
}

/** Saves what is on the page as a PNG, where Chrome keeps downloads. Nothing is sent anywhere. */
export async function savePicture(poster: SVGSVGElement, name: string): Promise<void> {
  const address = URL.createObjectURL(new Blob([await standAlone(poster)], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: SIDE * SCALE, height: SIDE * SCALE });
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    if (!picture) throw new Error("The picture could not be made.");
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(picture), download: name });
    link.click();
    URL.revokeObjectURL(link.href);
  } finally { URL.revokeObjectURL(address); }
}
