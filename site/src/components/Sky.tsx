"use client";
import { useEffect, useRef } from "react";
import { drawSky } from "@/lib/sky";

export function Sky() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => (canvas.current ? drawSky(canvas.current) : undefined), []);
  return <canvas className="sky" ref={canvas} aria-hidden="true" />;
}
