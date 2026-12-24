import React from 'react';
import { format } from 'date-fns';
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { describeRange, flagLabel, formatNumber, isAbnormal, scaleFor } from './labData';

const INK = 'hsl(var(--primary))';
const ALERT = 'hsl(var(--destructive))';
const time = (date) => new Date(date).getTime();
export const shortDate = (date) => format(new Date(date), 'dd/MM/yyyy');

/** Petite courbe d'une ligne de tableau : l'allure seulement, le détail s'ouvre au toucher. */
export function Sparkline({ points }) {
  if (points.length < 2) return null;
  const [width, height, margin] = [96, 28, 4];
  const [start, end] = [time(points[0].date), time(points.at(-1).date)];
  const values = points.map((p) => p.number);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const x = (p) => margin + ((time(p.date) - start) / (end - start || 1)) * (width - 2 * margin);
  const y = (p) => (max === min ? height / 2 : height - margin - ((p.number - min) / (max - min)) * (height - 2 * margin));
  const last = points.at(-1);
  return (
    <svg width={width} height={height} aria-hidden="true" className="shrink-0">
      <polyline points={points.map((p) => `${x(p)},${y(p)}`).join(' ')} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last)} cy={y(last)} r="3.5" fill={isAbnormal(last) ? ALERT : INK} />
    </svg>
  );
}

function PointDetail({ active, payload, unit }) {
  const point = active && payload?.[0]?.payload;
  if (!point) return null;
  const range = describeRange(point);
  return (
    <div className="rounded-2xl border bg-popover px-3 py-2 text-sm shadow-lg">
      <p className="tabular text-base font-semibold">{formatNumber(point.number)} {unit}</p>
      <p className="tabular text-muted-foreground">{shortDate(point.date)}</p>
      {isAbnormal(point) && <p className="font-medium text-red-700">{flagLabel(point.flag)}</p>}
      {range && <p className="tabular text-muted-foreground">Normes : {range}</p>}
    </div>
  );
}

const Dot = ({ cx, cy, payload }) => (
  <circle cx={cx} cy={cy} r={5} fill={isAbnormal(payload) ? ALERT : INK} stroke="hsl(var(--card))" strokeWidth={2} />
);

/** Évolution d'une analyse. La bande claire montre les normes du dernier rapport. */
export default function LabCurve({ series }) {
  const { points, unit, latest, name } = series;
  const { reference_low: low, reference_high: high } = latest;
  const data = points.map((p) => ({ ...p, time: time(p.date) }));
  const values = [...points.map((p) => p.number), ...[low, high].filter((v) => v != null)];
  const ticks = scaleFor(values);
  const domain = [ticks[0], ticks.at(-1)];

  return (
    <figure>
      <div className="h-56" role="img" aria-label={`${name} : ${points.length} mesures, du ${shortDate(points[0].date)} au ${shortDate(points.at(-1).date)}. Les valeurs sont dans le tableau qui suit.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            {(low != null || high != null) && (
              <ReferenceArea y1={low ?? domain[0]} y2={high ?? domain[1]} fill="hsl(var(--chart-3))" fillOpacity={0.12} ifOverflow="hidden" />
            )}
            {[low, high].filter((v) => v != null).map((limit) => (
              <ReferenceLine key={limit} y={limit} stroke="hsl(var(--chart-3))" strokeWidth={1} />
            ))}
            <XAxis
              dataKey="time" type="number" domain={['dataMin', 'dataMax']} ticks={[...new Set([data[0].time, data.at(-1).time])]}
              tickFormatter={shortDate} tick={{ fontSize: 13, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} tickMargin={8} padding={{ left: 28, right: 28 }}
            />
            <YAxis
              domain={domain} ticks={ticks} interval={0} width={52} tickFormatter={formatNumber}
              tick={{ fontSize: 13, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false}
            />
            <Tooltip content={<PointDetail unit={unit} />} cursor={{ stroke: 'hsl(var(--input))' }} />
            <Line dataKey="number" stroke={INK} strokeWidth={2} dot={<Dot />} activeDot={{ r: 7 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-sm text-muted-foreground">
        {low != null || high != null ? 'Zone claire : normes du dernier rapport.' : 'Aucune norme encodée pour cette analyse.'}
        {points.length < series.values.length && ' Les résultats sans valeur chiffrée ne sont que dans le tableau.'}
      </figcaption>
    </figure>
  );
}
