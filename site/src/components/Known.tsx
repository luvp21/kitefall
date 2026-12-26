import { KNOWN } from "@/content/known";
import css from "./Known.module.css";

const REMEMBERED = new RegExp(`(${KNOWN.remembered.join("|")})`, "i");
/** Every second part is something that was told before. */
const marked = (line: string) => line.split(REMEMBERED).map((part, index) => (index % 2 === 1 ? <mark key={index}>{part}</mark> : part));

/** What the user said once, what they ask weeks later, and the email that comes back with nothing left to fill in. */
export function Known() {
  return (
    <figure className={css.known}>
      <div className={css.said}>
        <div><h3>You said once</h3><blockquote>“{KNOWN.told}”</blockquote></div>
        <div><h3>Now this is enough</h3><blockquote>“{KNOWN.asked}”</blockquote></div>
      </div>
      <div className={css.sheet}>
        <p className={css.subject}>{marked(KNOWN.subject)}</p>
        {KNOWN.letter.map((line) => <p key={line}>{marked(line)}</p>)}
      </div>
      <figcaption className="note">From a real run. Marked is what Kitefall remembered. The student is made up.</figcaption>
    </figure>
  );
}
