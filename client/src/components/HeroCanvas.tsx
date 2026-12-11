import { useEffect, useRef } from 'react';

interface NodeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hue: string;
}

export function HeroCanvas({ theme }: { theme: 'dark' | 'light' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = 0;
    let height = 0;

    const palette =
      theme === 'dark'
        ? ['rgba(129, 140, 248, 0.7)', 'rgba(167, 139, 250, 0.65)', 'rgba(34, 211, 238, 0.7)']
        : ['rgba(79, 70, 229, 0.45)', 'rgba(124, 58, 237, 0.4)', 'rgba(8, 145, 178, 0.45)'];

    const particles: NodeParticle[] = Array.from({ length: 28 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.00045,
      vy: (Math.random() - 0.5) * 0.00045,
      r: (i % 3) + 1.5,
      hue: palette[i % palette.length]!,
    }));

    function resize() {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawFrame(advance: boolean) {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;
        if (advance) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > 1) p.vx *= -1;
          if (p.y < 0 || p.y > 1) p.vy *= -1;
        }

        const px = p.x * width;
        const py = p.y * height;

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j]!;
          const dx = px - q.x * width;
          const dy = py - q.y * height;
          const dist = Math.hypot(dx, dy);
          if (dist < 140) {
            ctx.strokeStyle =
              theme === 'dark'
                ? `rgba(129, 140, 248, ${(1 - dist / 140) * 0.2})`
                : `rgba(79, 70, 229, ${(1 - dist / 140) * 0.14})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(q.x * width, q.y * height);
            ctx.stroke();
          }
        }

        ctx.fillStyle = p.hue;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    resize();
    drawFrame(false);

    if (reducedMotion) {
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }

    function loop() {
      if (!document.hidden) {
        drawFrame(true);
      }
      rafId = requestAnimationFrame(loop);
    }

    rafId = requestAnimationFrame(loop);
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full opacity-90"
    />
  );
}
export default HeroCanvas;
