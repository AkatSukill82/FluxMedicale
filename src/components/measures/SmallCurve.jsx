import React from 'react';
import { cn } from '@/lib/utils';

const [WIDTH, HEIGHT, MARGIN] = [240, 64, 5];
const COLORS = ['text-sky-600', 'text-purple-500'];
const time = (point) => new Date(point.date).getTime();

/** L'allure d'une mesure ; les chiffres sont dans la courbe en grand. */
export default function SmallCurve({ row, className = 'h-16' }) {
  const lines = row.lines.map((line) => line.points).filter((points) => points.length > 1);
  const all = lines.flat();
  const [start, end] = [Math.min(...all.map(time)), Math.max(...all.map(time))];
  const [min, max] = [Math.min(...all.map((p) => p.number)), Math.max(...all.map((p) => p.number))];
  const x = (p) => MARGIN + ((time(p) - start) / (end - start || 1)) * (WIDTH - 2 * MARGIN);
  const y = (p) => (max === min ? HEIGHT / 2 : HEIGHT - MARGIN - ((p.number - min) / (max - min)) * (HEIGHT - 2 * MARGIN));
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" className={cn('block w-full', className)}>
      {lines.map((points, index) => {
        const path = points.map((p) => `${x(p)},${y(p)}`).join(' ');
        const latest = points.reduce((a, b) => (time(b) > time(a) ? b : a));
        return (
          <g key={row.lines[index].key} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" className={COLORS[index]}>
            {index === 0 && <polygon points={`${x(points[0])},${HEIGHT} ${path} ${x(points[points.length - 1])},${HEIGHT}`} fill="currentColor" stroke="none" opacity="0.14" />}
            <polyline points={path} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            {/* Un trait sans longueur à bouts ronds reste un rond quand le dessin s'étire. */}
            <path d={`M${x(latest)} ${y(latest)}h0.01`} strokeWidth="8" vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </svg>
  );
}
