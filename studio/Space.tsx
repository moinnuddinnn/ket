import { useRef, useEffect } from "react";
import { Vector3, PerspectiveCamera } from "three";
import { animate } from "animejs";

export type Item = { id: number; title: string; tag: string; xyz: number[] };
export function Space({
  items,
  select,
}: {
  items: Item[];
  select: (id: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    const camera = new PerspectiveCamera(42, 1, 0.01, 50);
    let yaw = 0.65,
      pitch = 0.48,
      pressed = false,
      x = 0,
      y = 0,
      moved = false;
    const state = { zoom: 1 };
    let dots: { x: number; y: number; item: Item }[] = [];
    function draw() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      ctx.scale(ratio, ratio);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.position.setFromSphericalCoords(
        3.25 / state.zoom,
        Math.PI / 2 - pitch,
        yaw,
      );
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      function project(a: number, b: number, c: number) {
        const p = new Vector3(a, b, c).project(camera);
        return { x: ((1 + p.x) * w) / 2, y: ((1 - p.y) * h) / 2 };
      }
      type P = ReturnType<typeof project>;
      function line(a: P, b: P, color: string) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      for (let i = -16; i <= 16; i++) {
        const n = i / 10,
          col = i ? "#27342e" : "#53705f";
        line(project(n, 0, -1.6), project(n, 0, 1.6), col);
        line(project(-1.6, 0, n), project(1.6, 0, n), col);
      }
      const zero = project(0, 0, 0);
      line(project(0, -1, 0), project(0, 1, 0), "#53705f");
      ctx.font = "11px monospace";
      ctx.fillStyle = "#93a99e";
      [project(1, 0, 0), project(0, 1, 0), project(0, 0, 1)].forEach((p, i) =>
        ctx.fillText("XYZ"[i], p.x + 5, p.y),
      );
      dots = items.map((item) => {
        const [a, b, c] = item.xyz,
          p = project(a, b, c);
        line(zero, p, "#bdff572a");
        line(project(a, 0, c), p, "#bdff5766");
        ctx.fillStyle = "#bbff56";
        ctx.shadowColor = "#aaff50";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, 2 * Math.PI);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (items.length < 12) ctx.fillText("#" + item.id, p.x + 8, p.y);
        return { ...p, item };
      });
    }
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    const intro = animate(state, {
      zoom: [0.8, 1],
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 500,
      onUpdate: draw,
    });
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      pressed = true;
      moved = false;
      x = e.clientX;
      y = e.clientY;
    };
    canvas.onpointermove = (e) => {
      if (!pressed) return;
      if (Math.abs(e.clientX - x) + Math.abs(e.clientY - y) < 3 && !moved)
        return;
      moved = true;
      yaw -= (e.clientX - x) * 0.01;
      pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - y) * 0.01));
      x = e.clientX;
      y = e.clientY;
      draw();
    };
    canvas.onpointerup = (e) => {
      pressed = false;
      const dot = dots.find(
        (p) => Math.hypot(e.offsetX - p.x, e.offsetY - p.y) < 12,
      );
      if (!moved && dot) select(dot.item.id);
    };
    canvas.onpointercancel = () => {
      pressed = false;
    };
    return () => {
      observer.disconnect();
      intro.pause();
    };
  }, [items, select]);
  return (
    <canvas
      aria-label="3D view of this page. Drag to rotate or select a point."
      ref={ref}
    />
  );
}
