import React, { useEffect, useRef } from 'react';
import { useTheme } from '../contexts/ThemeContext';

interface LiveWaveformProps {
  isPlaying: boolean;
  barCount?: number;
  className?: string;
}

export const LiveWaveform: React.FC<LiveWaveformProps> = ({
  isPlaying,
  barCount = 24,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { theme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;

    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      const gap = 3;
      const totalGaps = gap * (barCount - 1);
      const barWidth = Math.max(2, (width - totalGaps) / barCount);
      const fillActive = theme === 'dark' ? '#2dd4bf' : '#0f766e';
      const fillIdle = theme === 'dark' ? '#334155' : '#cbd5e1';

      phase += 0.14;

      for (let i = 0; i < barCount; i++) {
        let ratio = 0.14;
        if (isPlaying && !prefersReduced) {
          const wave =
            0.46 +
            0.3 * Math.sin(phase + i * 0.58) +
            0.2 * Math.cos(phase * 1.45 - i * 0.37);
          ratio = Math.max(0.16, Math.min(0.96, wave));
        } else if (isPlaying) {
          ratio = 0.52;
        }

        const barHeight = Math.max(3, Math.round(ratio * (height - 4)));
        const x = i * (barWidth + gap);
        const y = Math.round((height - barHeight) / 2);

        ctx.fillStyle = isPlaying ? fillActive : fillIdle;
        ctx.beginPath();
        const r = Math.min(barWidth / 2, 2);
        ctx.roundRect(x, y, barWidth, barHeight, r);
        ctx.fill();
      }

      if (isPlaying && !prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, barCount, theme]);

  return (
    <canvas
      ref={canvasRef}
      width={124}
      height={28}
      aria-hidden="true"
      className={className}
    />
  );
};
