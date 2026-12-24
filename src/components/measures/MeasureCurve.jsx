import React from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { shortDate } from '../lab/LabCurve';
import { scaleFor } from '../lab/labData';
import { showNumber } from './measures';

const COLORS = ['hsl(var(--primary))', 'hsl(var(--chart-3))'];
const time = (date) => new Date(date).getTime();

function Detail({ active, payload, lines, unit }) {
  const point = active && payload?.[0]?.payload;
  if (!point) return null;
  return (
    <div className="rounded-2xl border bg-popover px-3 py-2 text-sm shadow-lg">
      {lines.map((line, index) => point[`v${index}`] !== undefined && (
        <p key={line.key} className="tabular text-base font-semibold">{lines.length > 1 && <span className="text-sm font-normal">{line.name} </span>}{showNumber(point[`v${index}`])} {unit}</p>
      ))}
      <p className="tabular text-muted-foreground">{shortDate(point.time)}</p>
    </div>
  );
}

/**
 * Évolution d'une mesure, ou des deux chiffres de la tension.
 *
 * @param {{ name, unit, lines }} row  voir rowsOf
 * @param {[number, number]} [period]  même période pour deux courbes l'une sous l'autre
 * @param {string} [mark]              jour repère (aaaa-mm-jj), dessiné d'un trait
 */
export default function MeasureCurve({ row, period, mark, isShort = false }) {
  const { lines, unit, name } = row;
  const byTime = new Map();
  lines.forEach((line, index) => line.points.forEach((p) => {
    const at = time(p.date);
    byTime.set(at, { ...byTime.get(at), time: at, [`v${index}`]: p.number });
  }));
  const data = [...byTime.values()].sort((a, b) => a.time - b.time);
  const ticks = scaleFor(lines.flatMap((line) => line.points.map((p) => p.number)), isShort ? 3 : 4);
  const [start, end] = period || [data[0].time, data.at(-1).time];
  const markTime = mark && time(`${mark}T00:00:00`);
  const count = Math.max(...lines.map((line) => line.points.length));

  return (
    <figure>
      <div className={isShort ? 'h-44' : 'h-56'} role="img" aria-label={`${name} : ${count} mesures, du ${shortDate(data[0].time)} au ${shortDate(data.at(-1).time)}. Les valeurs sont dans le tableau.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              dataKey="time" type="number" domain={[start, end]} ticks={[...new Set([start, end])]} tickFormatter={shortDate} allowDataOverflow
              tick={{ fontSize: 13, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} tickMargin={8} padding={{ left: 28, right: 28 }}
            />
            <YAxis
              domain={[ticks[0], ticks.at(-1)]} ticks={ticks} interval={0} width={52} tickFormatter={showNumber}
              tick={{ fontSize: 13, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false}
            />
            <Tooltip content={<Detail lines={lines} unit={unit} />} cursor={{ stroke: 'hsl(var(--input))' }} />
            {markTime > start && markTime < end && (
              <ReferenceLine x={markTime} stroke="hsl(var(--foreground))" strokeWidth={1.5} strokeDasharray="4 4" />
            )}
            {lines.map((line, index) => (
              <Line
                key={line.key} dataKey={`v${index}`} name={line.name} stroke={COLORS[index]} strokeWidth={2} connectNulls isAnimationActive={false}
                dot={{ r: 5, fill: COLORS[index], stroke: 'hsl(var(--card))', strokeWidth: 2 }} activeDot={{ r: 7 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {lines.length > 1 && (
        <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          {lines.map((line, index) => (
            <span key={line.key} className="flex items-center gap-2"><span className="h-0.5 w-5 rounded-full" style={{ background: COLORS[index] }} />{line.name}</span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
