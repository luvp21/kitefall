import { Pause, Play } from "lucide-react";
import css from "./PlayButton.module.css";

/** Sits in the corner of a film. */
export function PlayButton({ isPaused, onPress }: { isPaused: boolean; onPress: () => void }) {
  return <button className={css.play} type="button" onClick={onPress} aria-label={isPaused ? "Play" : "Pause"}>{isPaused ? <Play size={18} strokeWidth={1.75} /> : <Pause size={18} strokeWidth={1.75} />}</button>;
}
