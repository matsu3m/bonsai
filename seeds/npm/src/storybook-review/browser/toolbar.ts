import { element } from "./panels.ts";

const edges: Record<string, Partial<{ x: number; y: number }>> = {
  ArrowDown: { y: 1 },
  ArrowLeft: { x: 0 },
  ArrowRight: { x: 1 },
  ArrowUp: { y: 0 },
};

let position = { x: 1, y: 1 };

const fraction = (value: number, range: number) => Math.min(1, Math.max(0, value / Math.max(1, range)));

export const toolbar = (panel: HTMLElement, nav: HTMLElement, signal: AbortSignal) => {
  const frame = element("div", panel, nav);
  frame.className = "tools";
  const place = () => {
    const { x, y } = position;
    const range = frame.clientHeight - nav.offsetHeight;
    frame.style.setProperty("--x", `${x * 100}%`);
    nav.style.left = `${x * (frame.clientWidth - nav.offsetWidth)}px`;
    nav.style.top = `${y * range}px`;
    frame.classList.toggle("below", y < 0.5);
    frame.style.setProperty("--offset", `${Math.min(y, 1 - y) * range + nav.offsetHeight}px`);
  };
  const observer = new ResizeObserver(place);
  observer.observe(frame);
  observer.observe(nav);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });

  let start: { id: number; x: number; y: number; left: number; top: number } | undefined;
  let moved = false;
  nav.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) {
      return;
    }
    event.target.setPointerCapture(event.pointerId);
    start = { id: event.pointerId, left: nav.offsetLeft, top: nav.offsetTop, x: event.clientX, y: event.clientY };
    moved = false;
  });
  nav.addEventListener("pointermove", (event) => {
    if (!start || start.id !== event.pointerId) {
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 4) {
      return;
    }
    moved = true;
    position = {
      x: fraction(start.left + dx, frame.clientWidth - nav.offsetWidth),
      y: fraction(start.top + dy, frame.clientHeight - nav.offsetHeight),
    };
    place();
  });
  nav.addEventListener("lostpointercapture", () => {
    start = undefined;
  });
  nav.addEventListener(
    "click",
    (event) => {
      if (moved && event.detail > 0) {
        event.stopPropagation();
      }
    },
    true,
  );
  nav.addEventListener("keydown", (event) => {
    const edge = edges[event.key];
    if (!edge) {
      return;
    }
    position = { ...position, ...edge };
    event.preventDefault();
    event.stopPropagation();
    place();
  });
  return frame;
};
