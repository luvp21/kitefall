/** Real strings: points joined by short links that gravity and a little wind act on. One runs from what you said to each window. */
const POINTS = 22;
const SOLVE_TIMES = 14;
const GRAVITY = 0.16;
const FALL_MS = 1500;
const KNOT = 4.5;
const COLOURS_LAST_MS = 1000;

type Colours = { rest: number[]; pulled: number[] };
/** The canvas wears both colours in its style, so the strings follow the look of the page. */
function readColours(canvas: HTMLCanvasElement): Colours {
  const { color, outlineColor } = getComputedStyle(canvas);
  const toNumbers = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  return { rest: toNumbers(color), pulled: toNumbers(outlineColor) };
}

export type Anchor = { id: string; x: number; y: number; fromX: number; fromY: number; lane: Lane | null; state: "working" | "waiting" | "queued" | "over" };
/** The gap between the windows. Strings stay inside it, so they are never lost behind a window. */
export type Lane = { left: number; right: number; bottom: number };
type Point = { x: number; y: number; oldX: number; oldY: number };
type Line = { points: Point[]; anchor: Anchor; fellAt: number | null; heat: number };

const makePoints = ({ fromX, fromY, x, y }: Anchor): Point[] => Array.from({ length: POINTS }, (_, index) => {
  const part = index / (POINTS - 1);
  const [px, py] = [fromX + (x - fromX) * part, fromY + (y - fromY) * part];
  return { x: px, y: py, oldX: px, oldY: py };
});

function move(line: Line, now: number) {
  const { points, anchor, fellAt } = line;
  const isFalling = fellAt !== null;
  // A string that needs you is pulled tight. The others have a little slack.
  const slack = anchor.state === "waiting" ? 1.004 : 1.03;
  const link = (Math.hypot(anchor.x - anchor.fromX, anchor.y - anchor.fromY) * slack) / (POINTS - 1);
  points.forEach((point, index) => {
    const wind = Math.sin(now / 900 + index * 0.35 + anchor.x) * 0.035;
    const [dx, dy] = [(point.x - point.oldX) * 0.97, (point.y - point.oldY) * 0.97];
    [point.oldX, point.oldY] = [point.x, point.y];
    point.x += dx + wind;
    point.y += dy + (isFalling ? GRAVITY * 1.6 : GRAVITY);
  });
  for (let turn = 0; turn < SOLVE_TIMES; turn += 1) {
    [points[0].x, points[0].y] = [anchor.fromX, anchor.fromY];
    // Once a job is over its end is let go, and the string falls.
    if (!isFalling) [points[POINTS - 1].x, points[POINTS - 1].y] = [anchor.x, anchor.y];
    for (let index = 0; index < POINTS - 1; index += 1) {
      const [a, b] = [points[index], points[index + 1]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const length = Math.hypot(dx, dy) || 1;
      const push = (length - link) / length / 2;
      a.x += dx * push; a.y += dy * push; b.x -= dx * push; b.y -= dy * push;
    }
    if (anchor.lane && !isFalling) for (const point of points) if (point.y < anchor.lane.bottom) point.x = Math.min(anchor.lane.right, Math.max(anchor.lane.left, point.x));
  }
}

function draw(pen: CanvasRenderingContext2D, line: Line, now: number, { rest, pulled }: Colours) {
  const { points, anchor, fellAt } = line;
  const left = fellAt === null ? 1 : Math.max(0, 1 - (now - fellAt) / FALL_MS);
  line.heat += ((anchor.state === "waiting" ? 1 : 0) - line.heat) * 0.08;
  const colour = rest.map((value, index) => Math.round(value + (pulled[index] - value) * line.heat)).join(" ");
  pen.strokeStyle = `rgb(${colour} / ${left})`;
  pen.lineWidth = 1.5 + line.heat * 0.5;
  pen.beginPath();
  pen.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < POINTS - 1; index += 1) pen.quadraticCurveTo(points[index].x, points[index].y, (points[index].x + points[index + 1].x) / 2, (points[index].y + points[index + 1].y) / 2);
  pen.lineTo(points[POINTS - 1].x, points[POINTS - 1].y);
  pen.stroke();
  if (fellAt !== null) return;
  // The knot is a small kite.
  const { x, y } = points[POINTS - 1];
  pen.fillStyle = `rgb(${colour})`;
  pen.beginPath();
  pen.moveTo(x, y - KNOT);
  pen.lineTo(x + KNOT, y);
  pen.lineTo(x, y + KNOT * 1.25);
  pen.lineTo(x - KNOT, y);
  pen.fill();
}

export function flyStrings(canvas: HTMLCanvasElement, readAnchors: () => Anchor[]): () => void {
  const pen = canvas.getContext("2d");
  if (!pen) return () => {};
  const isStill = matchMedia("(prefers-reduced-motion: reduce)");
  const lines = new Map<string, Line>();
  let frame = 0;
  let steppedAt = 0;
  let colours = readColours(canvas);
  let colouredAt = 0;

  function update(now: number) {
    const anchors = readAnchors();
    for (const anchor of anchors) {
      const line = lines.get(anchor.id);
      if (!line && anchor.state !== "over") lines.set(anchor.id, { points: makePoints(anchor), anchor, fellAt: null, heat: 0 });
      else if (line) {
        if (anchor.state === "over") line.fellAt ??= now;
        // A falling string keeps the length it had, so only its start follows the composer.
        line.anchor = line.fellAt === null ? anchor : { ...line.anchor, fromX: anchor.fromX, fromY: anchor.fromY };
      }
    }
    const seen = new Set(anchors.map(({ id }) => id));
    for (const [id, line] of lines) if (!seen.has(id) || (line.fellAt !== null && now - line.fellAt > (isStill.matches ? 0 : FALL_MS))) lines.delete(id);
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const { clientWidth: width, clientHeight: height } = canvas;
    const scale = devicePixelRatio;
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) [canvas.width, canvas.height] = [Math.round(width * scale), Math.round(height * scale)];
    update(now);
    if (now - colouredAt > COLOURS_LAST_MS) [colours, colouredAt] = [readColours(canvas), now];
    // Steps are a fixed 60 a second, so the strings behave the same on every screen.
    if (now - steppedAt > 100) steppedAt = now - 17;
    while (now - steppedAt >= 16) { for (const line of lines.values()) move(line, isStill.matches ? 0 : now); steppedAt += 16; }
    pen!.setTransform(scale, 0, 0, scale, 0, 0);
    pen!.clearRect(0, 0, width, height);
    pen!.lineCap = "round";
    for (const line of lines.values()) draw(pen!, line, now, colours);
  }
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
