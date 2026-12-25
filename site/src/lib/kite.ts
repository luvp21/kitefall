/** The kite and its string. Move near it and the air pushes it. Press it and you let go. */
const POINTS = 30;
const SOLVE_TIMES = 18;
const GONE_MS = 5200;
const STEP_MS = 16;
const PHONE_WIDTH = 640;
const SLACK = 1.09;
type Point = { x: number; y: number; oldX: number; oldY: number };

export function flyKite(area: HTMLElement): () => void {
  const kite = area.querySelector<HTMLButtonElement>("[data-kite]");
  const canvas = area.querySelector<HTMLCanvasElement>("[data-string]");
  const knot = area.querySelector<HTMLElement>("[data-knot]");
  const pen = canvas?.getContext("2d");
  if (!kite || !canvas || !knot || !pen) return () => {};
  const colour = getComputedStyle(canvas).color;
  const isStill = matchMedia("(prefers-reduced-motion: reduce)");
  const air = { x: 0, y: 0 };
  const place = { x: 0, y: 0, turn: 0 };
  let points: Point[] = [];
  let letGoAt: number | null = null;
  let isSeen = false;
  let frame = 0;
  let steppedAt = 0;

  function measure() {
    const box = area.getBoundingClientRect();
    const isPhone = box.width < PHONE_WIDTH;
    const end = knot!.getBoundingClientRect();
    return { width: box.width, height: box.height, homeX: box.width * (isPhone ? 0.84 : 0.85), homeY: isPhone ? 108 : 184, endX: end.left - box.left, endY: end.top - box.top };
  }
  function start() {
    const { homeX, homeY, endX, endY } = measure();
    Object.assign(place, { x: homeX, y: homeY, turn: 0 });
    points = Array.from({ length: POINTS }, (_, index) => { const part = index / (POINTS - 1); const [x, y] = [homeX + (endX - homeX) * part, homeY + (endY - homeY) * part]; return { x, y, oldX: x, oldY: y }; });
  }

  function step(now: number) {
    const { homeX, homeY, endX, endY, width } = measure();
    const gone = letGoAt === null ? 0 : now - letGoAt;
    const drift = isStill.matches ? 0 : 1;
    air.x *= 0.95; air.y *= 0.95;
    const aimX = homeX + (Math.sin(now / 2300) * 20 + Math.sin(now / 1370) * 7) * drift + air.x + (gone > 0 ? (gone / 1000) ** 2 * width * 0.05 : 0);
    const aimY = homeY + (Math.sin(now / 1900 + 1) * 13 + Math.sin(now / 1100) * 5) * drift + air.y - (gone > 0 ? (gone / 1000) ** 2 * 95 : 0);
    const [dx, dy] = [aimX - place.x, aimY - place.y];
    place.x += dx * 0.06; place.y += dy * 0.06;
    place.turn += (dx * 0.35 + Math.sin(now / 1700) * 4 * drift - place.turn) * 0.08;
    const link = (Math.hypot(homeX - endX, homeY - endY) * SLACK) / (POINTS - 1);
    points.forEach((point, index) => {
      const [vx, vy] = [(point.x - point.oldX) * 0.975, (point.y - point.oldY) * 0.975];
      [point.oldX, point.oldY] = [point.x, point.y];
      point.x += vx + Math.sin(now / 1000 + index * 0.25) * 0.03 * drift;
      point.y += vy + 0.13;
    });
    for (let turn = 0; turn < SOLVE_TIMES; turn += 1) {
      if (letGoAt === null) [points[0].x, points[0].y] = [place.x, place.y];
      [points[POINTS - 1].x, points[POINTS - 1].y] = [endX, endY];
      for (let index = 0; index < POINTS - 1; index += 1) {
        const [a, b] = [points[index], points[index + 1]];
        const [lx, ly] = [b.x - a.x, b.y - a.y];
        const length = Math.hypot(lx, ly) || 1;
        const push = (length - link) / length / 2;
        a.x += lx * push; a.y += ly * push; b.x -= lx * push; b.y -= ly * push;
      }
    }
    if (gone > GONE_MS) { letGoAt = null; start(); kite!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700 }); }
  }

  function draw(now: number) {
    const scale = Math.min(devicePixelRatio, 2);
    const [width, height] = [canvas!.clientWidth, canvas!.clientHeight];
    if (canvas!.width !== Math.round(width * scale) || canvas!.height !== Math.round(height * scale)) [canvas!.width, canvas!.height] = [Math.round(width * scale), Math.round(height * scale)];
    const gone = letGoAt === null ? 0 : (now - letGoAt) / GONE_MS;
    pen!.setTransform(scale, 0, 0, scale, 0, 0);
    pen!.clearRect(0, 0, width, height);
    pen!.globalAlpha = Math.max(0, 1 - gone * 1.6);
    pen!.strokeStyle = colour;
    pen!.lineWidth = 1.25;
    pen!.beginPath();
    pen!.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < POINTS - 1; index += 1) pen!.quadraticCurveTo(points[index].x, points[index].y, (points[index].x + points[index + 1].x) / 2, (points[index].y + points[index + 1].y) / 2);
    pen!.lineTo(points[POINTS - 1].x, points[POINTS - 1].y);
    pen!.stroke();
    kite!.style.transform = `translate(${place.x}px, ${place.y}px) rotate(${place.turn}deg)`;
    kite!.style.opacity = String(Math.max(0, 1 - gone * 1.5));
  }

  function tick(now: number) {
    if (now - steppedAt > 100) steppedAt = now - STEP_MS;
    while (now - steppedAt >= STEP_MS) { step(now); steppedAt += STEP_MS; }
    draw(now);
    frame = isSeen ? requestAnimationFrame(tick) : 0;
  }
  start();
  for (let warm = 0; warm < 240; warm += 1) step(performance.now());
  kite.dataset.ready = "";
  const letGo = () => { letGoAt ??= performance.now(); };
  const blow = (event: PointerEvent) => {
    if (isStill.matches) return;
    const box = area.getBoundingClientRect();
    const [dx, dy] = [place.x - (event.clientX - box.left), place.y - (event.clientY - box.top)];
    const near = Math.max(0, 1 - Math.hypot(dx, dy) / 260);
    air.x += Math.sign(dx) * near * 5; air.y += Math.sign(dy) * near * 3;
  };
  const watcher = new IntersectionObserver(([entry]) => { isSeen = entry.isIntersecting; if (isSeen && !frame) frame = requestAnimationFrame(tick); });
  kite.addEventListener("click", letGo);
  area.addEventListener("pointermove", blow);
  watcher.observe(area);
  return () => { watcher.disconnect(); kite.removeEventListener("click", letGo); area.removeEventListener("pointermove", blow); cancelAnimationFrame(frame); isSeen = false; };
}
