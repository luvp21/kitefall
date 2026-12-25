"use client";

import { useEffect, useRef, useState } from "react";
import { post } from "./post";

const MAX_RECORDING_MS = 28_000;
const MIN_RECORDING_MS = 500;
const TYPES = ["audio/webm", "audio/mp4", "audio/ogg"] as const;
/** A silent clip. Playing it on a tap lets browsers play the real reply later. */
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

export type VoiceState = "idle" | "recording" | "listening";

async function toBase64(blob: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

/** Tap to talk, tap again to finish. Bada Bhai speaks back once the shopper has used the mic. */
export function useVoice(onHeard: (text: string) => void, onProblem: (message: string) => void, speaksFirst = false) {
  const [state, setState] = useState<VoiceState>("idle");
  const [isSpeakerOn, setIsSpeakerOn] = useState(speaksFirst);
  const recorder = useRef<MediaRecorder | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const latestSpeech = useRef(0);
  const canSpeak = useRef(speaksFirst);
  const wasMuted = useRef(false);
  /** Only the latest recording counts. Cancelling or starting again makes older ones stale. */
  const latestTake = useRef(0);
  /** A recording outlives the render it began in, so it must call the newest handler. */
  const heard = useRef(onHeard);
  useEffect(() => { heard.current = onHeard; });

  function hush() {
    latestSpeech.current += 1;
    player.current?.pause();
  }

  function setSpeaker(isOn: boolean) {
    canSpeak.current = isOn;
    setIsSpeakerOn(isOn);
  }

  /** Stops talking and throws away any recording in progress. */
  function cancel() {
    hush();
    latestTake.current += 1;
    if (recorder.current?.state === "recording") recorder.current.stop();
    setState("idle");
  }

  useEffect(() => () => {
    latestTake.current += 1;
    latestSpeech.current += 1;
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
    player.current?.pause();
  }, []);

  function unlockSpeaker() {
    player.current ??= new Audio();
    player.current.src = SILENCE;
    player.current.play().catch(() => undefined); // Only means the reply may need a tap to play.
    setSpeaker(true);
  }

  async function understand(take: number, chunks: Blob[], type: string, lengthMs: number) {
    if (lengthMs < MIN_RECORDING_MS) {
      setState("idle");
      onProblem("Mic dabao, bolo, phir dobara dabao.");
      return;
    }
    setState("listening");
    try {
      const { text } = await post<{ text: string }>("listen", { audio: await toBase64(new Blob(chunks, { type })), type });
      if (take !== latestTake.current) return;
      if (text.trim()) heard.current(text);
      else onProblem("Kuch sunai nahi diya. Thoda zor se bolo.");
    } catch (cause) {
      if (take === latestTake.current) onProblem(cause instanceof Error ? cause.message : "Awaaz samajh nahi aayi.");
    } finally {
      if (take === latestTake.current) setState("idle");
    }
  }

  async function start() {
    hush();
    if (!wasMuted.current) unlockSpeaker();
    const type = TYPES.find((option) => globalThis.MediaRecorder?.isTypeSupported(option));
    if (!type || !navigator.mediaDevices) return onProblem("Is browser mein mic nahi chalega. Likh ke bata do.");
    const take = ++latestTake.current;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } });
    } catch {
      return onProblem("Mic ki permission do, ya likh ke bata do.");
    }
    if (take !== latestTake.current) return stream.getTracks().forEach((track) => track.stop());
    const active = new MediaRecorder(stream, { mimeType: type });
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    const limit = setTimeout(() => active.state === "recording" && active.stop(), MAX_RECORDING_MS);
    active.ondataavailable = ({ data }) => chunks.push(data);
    active.onstop = () => {
      clearTimeout(limit);
      stream.getTracks().forEach((track) => track.stop());
      if (take === latestTake.current) void understand(take, chunks, type, Date.now() - startedAt);
    };
    recorder.current = active;
    active.start();
    setState("recording");
  }

  function toggleMic() {
    if (state === "recording") recorder.current?.stop();
    else if (state === "idle") void start();
  }

  function toggleSpeaker() {
    wasMuted.current = isSpeakerOn;
    if (isSpeakerOn) {
      hush();
      setSpeaker(false);
    } else unlockSpeaker();
  }

  async function say(text: string) {
    if (!canSpeak.current) return;
    const speech = ++latestSpeech.current;
    try {
      const { audio } = await post<{ audio: string }>("speak", { text: text.slice(0, 500) });
      if (speech !== latestSpeech.current) return;
      player.current ??= new Audio();
      player.current.src = `data:audio/mpeg;base64,${audio}`;
      await player.current.play();
    } catch (cause) {
      console.warn("Could not speak the reply:", cause); // The text is already on screen.
    }
  }

  return { state, isSpeakerOn, toggleMic, toggleSpeaker, say, hush, cancel };
}
