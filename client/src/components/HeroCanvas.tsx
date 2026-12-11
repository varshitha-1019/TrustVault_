import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

interface HeroCanvasProps {
  theme: 'dark' | 'light';
}

interface NodePoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  kind: 'node' | 'lock' | 'doc';
  hue: string;
}

export function HeroCanvas({ theme }: HeroCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const palette =
      theme === 'dark'
        ? ['#818cf8', '#a78bfa', '#22d3ee', '#f472b6']
        : ['#4f46e5', '#7c3aed', '#0891b2', '#db2777'];

    const nodes: NodePoint[] = Array.from({ length: 34 }, (_, i) => ({
      x: ((i * 197) % 1000) / 1000,
      y: ((i * 313) % 1000) / 1000,
      vx: ((i % 7) - 3) * 0.00018,
      vy: (((i + 3) % 7) - 3) * 0.00016,
      r: i % 5 === 0 ? 3.2 : 1.9,
      kind: i % 9 === 0 ? 'lock' : i % 7 === 0 ? 'doc' : 'node',
      hue: palette[i % palette.length]!,
    }));

    function resize() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    function drawFrame(stepMotion: boolean) {
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const lineColor = theme === 'dark' ? 'rgba(129, 140, 248, 0.14)' : 'rgba(79, 70, 229, 0.11)';
      const maxDist = Math.min(180, Math.max(110, width * 0.14));

      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i]!;
        if (stepMotion) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0.02 || n.x > 0.98) n.vx *= -1;
          if (n.y < 0.02 || n.y > 0.98) n.vy *= -1;
        }
      }

      // Connect nearby nodes
      ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i += 1) {
        const a = nodes[i]!;
        const ax = a.x * width;
        const ay = a.y * height;
        for (let j = i + 1; j < nodes.length; j += 1) {
          const b = nodes[j]!;
          const bx = b.x * width;
          const by = b.y * height;
          const dist = Math.hypot(ax - bx, ay - by);
          if (dist < maxDist) {
            ctx.globalAlpha = (1 - dist / maxDist) * 0.7;
            ctx.strokeStyle = lineColor;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
        }
      }

      // Draw particles & subtle glyphs
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i]!;
        const px = n.x * width;
        const py = n.y * height;
        ctx.globalAlpha = theme === 'dark' ? 0.55 : 0.45;
        ctx.fillStyle = n.hue;
        ctx.strokeStyle = n.hue;

        if (n.kind === 'lock') {
          ctx.lineWidth = 1.3;
          ctx.strokeRect(px - 5, py - 2, 10, 8);
          ctx.beginPath();
          ctx.arc(px, py - 2, 3.2, Math.PI, 0);
          ctx.stroke();
        } else if (n.kind === 'doc') {
          ctx.lineWidth = 1.2;
          ctx.strokeRect(px - 4.5, py - 6, 9, 12);
          ctx.beginPath();
          ctx.moveTo(px - 2.2, py - 1);
          ctx.lineTo(px + 2.2, py - 1);
          ctx.moveTo(px - 2.2, py + 2.5);
          ctx.lineTo(px + 1.5, py + 2.5);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, n.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    resize();
    drawFrame(false);

    if (reducedMotion) {
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }

    let running = document.visibilityState !== 'hidden';

    const loop = () => {
      if (!running) return;
      drawFrame(true);
      animId = requestAnimationFrame(loop);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        running = false;
        cancelAnimationFrame(animId);
      } else {
        running = true;
        animId = requestAnimationFrame(loop);
      }
    };

    const onResize = () => {
      resize();
      drawFrame(false);
    };

    if (running) {
      animId = requestAnimationFrame(loop);
    }
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      running = false;
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [theme, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full opacity-80"
    />
  );
}

export default HeroCanvas;
