import { useCallback, useEffect, useRef, useState } from "react";
import { post } from "./agent";

/** The longest recording Sarvam turns into text in one go is 30 seconds. */
const MAX_RECORDING_MS = 28_000;
const LEVEL_EVERY_MS = 60;
const BARS = 90;

type Session = { recorder: MediaRecorder; stop: () => void; cancel: () => void };

/** Press to talk, press again to send. The levels are the real loudness of the microphone. */
export function useMic({ onHeard, onProblem }: { onHeard: (text: string) => Promise<void>; onProblem: (text: string) => void }) {
  const [phase, setPhase] = useState<"idle" | "listening" | "reading">("idle");
  const [levels, setLevels] = useState<number[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const session = useRef<Session | null>(null);
  const isStarting = useRef(false);
  const calls = useRef({ onHeard, onProblem });
  calls.current = { onHeard, onProblem };

  const start = useCallback(async () => {
    if (session.current || isStarting.current) return;
    isStarting.current = true;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).finally(() => { isStarting.current = false; });
    const audio = new AudioContext();
    const meter = audio.createAnalyser();
    meter.fftSize = 512;
    audio.createMediaStreamSource(stream).connect(meter);
    const samples = new Float32Array(meter.fftSize);
    const parts: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    let isCancelled = false;

    const measuring = setInterval(() => {
      meter.getFloatTimeDomainData(samples);
      const loudness = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
      setLevels((old) => [...old, Math.min(1, loudness * 7)].slice(-BARS));
    }, LEVEL_EVERY_MS);
    const limit = setTimeout(() => recorder.stop(), MAX_RECORDING_MS);

    recorder.addEventListener("dataavailable", ({ data }) => parts.push(data));
    recorder.addEventListener("stop", async () => {
      clearInterval(measuring);
      clearTimeout(limit);
      stream.getTracks().forEach((track) => track.stop());
      void audio.close();
      session.current = null;
      setLevels([]);
      if (isCancelled) { setPhase("idle"); return; }
      setPhase("reading");
      const type = recorder.mimeType.split(";")[0];
      try {
        const { heard } = await post<{ heard: string }>("/api/listen", new Blob(parts, { type }), type);
        if (heard) await calls.current.onHeard(heard);
        else calls.current.onProblem("Nothing was heard. Try again, a little closer to the mic.");
      } catch (cause) {
        calls.current.onProblem((cause as Error).message);
      } finally {
        setPhase("idle");
      }
    });
    session.current = { recorder, stop: () => recorder.stop(), cancel: () => { isCancelled = true; recorder.stop(); } };
    recorder.start();
    setStartedAt(Date.now());
    setPhase("listening");
  }, []);

  useEffect(() => () => session.current?.cancel(), []);
  return { phase, levels, startedAt, start, stop: () => session.current?.stop(), cancel: () => session.current?.cancel(), isListening: () => Boolean(session.current) };
}
export type Mic = ReturnType<typeof useMic>;
