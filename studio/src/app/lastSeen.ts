import { type RefObject, useLayoutEffect, useRef } from "react";

/** Where each kite was last seen, so that it falls from there once it is cut. */
export const lastSeen = new Map<string, { x: number; y: number; size: number }>();

export function useLastSeen(id: string, size: number): RefObject<HTMLSpanElement | null> {
  const cloth = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = cloth.current?.getBoundingClientRect();
    if (box?.width) lastSeen.set(id, { x: box.left + box.width / 2, y: box.top, size });
  });
  return cloth;
}
