import { useEffect, useRef } from "react";

export function AuthFlowCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stop: (() => void) | undefined;

    const syncMotion = () => {
      stop?.();
      stop = motion.matches ? undefined : startFlow(canvas);
    };

    syncMotion();
    motion.addEventListener("change", syncMotion);
    return () => {
      motion.removeEventListener("change", syncMotion);
      stop?.();
    };
  }, []);

  return <canvas ref={canvasRef} className="auth-flow-canvas" aria-hidden="true" />;
}

type Point = { x: number; y: number };

const palettes = {
  light: { gold: "138 90 18", slate: "51 65 85", opacity: 0.78 },
  dark: { gold: "226 184 107", slate: "207 216 227", opacity: 0.68 },
};

function startFlow(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const root = document.documentElement;
  const particles = Array.from({ length: 104 }, (_, index) => ({
    x: Math.random(), y: Math.random(), gold: index % 3 === 0, trail: [] as Point[],
  }));
  let palette = palettes.dark;
  let width = 1;
  let height = 1;
  let frame = 0;
  let previousTime = 0;
  let lastSample = -Infinity;
  let pointer: PointerEvent | undefined;

  const syncTheme = () => { palette = root.dataset.theme === "light" ? palettes.light : palettes.dark; };
  const themeObserver = new MutationObserver(syncTheme);
  const resize = () => {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.lineWidth = 1.65;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const particle of particles) particle.trail.length = 0;
  };
  const move = (event: PointerEvent) => { pointer = event.pointerType === "mouse" ? event : undefined; };
  const leave = () => { pointer = undefined; };

  const tick = (time: number) => {
    const step = previousTime ? Math.min((time - previousTime) / 16.67, 2) : 1;
    previousTime = time;
    const sample = time - lastSample >= 32;
    if (sample) lastSample = time;
    context.clearRect(0, 0, width, height);

    for (const particle of particles) {
      const x = particle.x * width;
      const y = particle.y * height;
      const angle = Math.sin(x * 0.003 + time * 0.00025) * 1.8 + Math.cos(y * 0.003 - time * 0.0002) * 1.8;
      let vx = Math.cos(angle) * 1.65;
      let vy = Math.sin(angle) * 1.65;
      let proximity = 0;
      if (pointer) {
        const dx = x - pointer.clientX;
        const dy = y - pointer.clientY;
        const distance = Math.hypot(dx, dy);
        if (distance > 1 && distance < 168) {
          proximity = 1 - distance / 168;
          const ripple = proximity * (4 + Math.cos(distance / 15 - time / 140)) / distance;
          vx += dx * ripple;
          vy += dy * ripple;
        }
      }

      const { trail } = particle;
      if (sample || !trail.length) {
        trail.push({ x, y });
        if (trail.length > 9) trail.shift();
      }
      const color = particle.gold ? palette.gold : palette.slate;
      const opacity = palette.opacity + proximity * 0.14;
      const tail = trail[0];
      if (trail.length > 1) {
        const gradient = context.createLinearGradient(tail.x, tail.y, x, y);
        gradient.addColorStop(0, `rgb(${color} / 0)`);
        gradient.addColorStop(1, `rgb(${color} / ${opacity})`);
        context.strokeStyle = gradient;
        context.beginPath();
        context.moveTo(tail.x, tail.y);
        for (let index = 1; index < trail.length - 1; index++) {
          const point = trail[index];
          const next = trail[index + 1];
          context.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
        }
        const head = trail[trail.length - 1];
        context.quadraticCurveTo(head.x, head.y, x, y);
        context.stroke();
      }

      context.beginPath();
      context.arc(x, y, 3 + proximity, 0, Math.PI * 2);
      context.fillStyle = `rgb(${color} / ${opacity * 0.14})`;
      context.fill();
      context.beginPath();
      context.arc(x, y, 1.35, 0, Math.PI * 2);
      context.fillStyle = `rgb(${color} / ${opacity})`;
      context.fill();

      const nextX = particle.x + vx * step / width;
      const nextY = particle.y + vy * step / height;
      if (nextX < 0 || nextX >= 1 || nextY < 0 || nextY >= 1) trail.length = 0;
      particle.x = (nextX % 1 + 1) % 1;
      particle.y = (nextY % 1 + 1) % 1;
    }
    frame = requestAnimationFrame(tick);
  };

  syncTheme();
  themeObserver.observe(root, { attributeFilter: ["data-theme"] });
  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", move);
  root.addEventListener("pointerleave", leave);
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    context.clearRect(0, 0, width, height);
    themeObserver.disconnect();
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", move);
    root.removeEventListener("pointerleave", leave);
  };
}
