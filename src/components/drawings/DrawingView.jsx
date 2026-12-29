import React from 'react';
import { cn } from '@/lib/utils';
import { COLORS, marksOf, readPoints, strokesOf } from './drawing';
import { modelOf } from './models';

const pathOf = (points) => `M${points.map((point) => point.join(' ')).join('L')}`;
const Path = (props) => <path fill="none" strokeLinecap="round" strokeLinejoin="round" {...props} />;

/** Le schéma et ce qui est tracé dessus. Toujours sur fond clair : c'est une feuille, même la nuit. `size` : largeur au plus, en rem ; un schéma haut reste entier à l'écran. */
export const Sheet = React.forwardRef(function Sheet({ drawing, current, currentColor, size = 28, className, children, ...props }, ref) {
  const model = modelOf(drawing.modele);
  return (
    <svg
      ref={ref} viewBox={`0 0 ${model.width} ${model.height}`} style={{ aspectRatio: `${model.width} / ${model.height}`, maxWidth: `min(${size}rem, ${Math.round((58 * model.width) / model.height)}dvh)` }}
      className={cn('papier mx-auto block w-full rounded-lg border bg-white', className)} {...props}
    >
      {model.lines.map(({ points, fine }, index) => <Path key={index} d={pathOf(points)} stroke={fine ? '#A9A4B8' : '#504B5F'} strokeWidth={fine ? 1 : 1.5} />)}
      {model.texts.map(({ x, y, text, anchor }) => <text key={`${text}${x}`} x={x} y={y} textAnchor={anchor} fontSize="11" fill="#645F73">{text}</text>)}
      {strokesOf(drawing).map(({ couleur, points }, index) => <Path key={index} d={pathOf(readPoints(points))} stroke={(COLORS[couleur] || COLORS.noir)[1]} strokeWidth="2.6" />)}
      {current?.length > 0 && <Path d={pathOf(readPoints(current.map((point) => point.join(',')).join(' ')))} stroke={currentColor} strokeWidth="2.6" />}
      {marksOf(drawing).map(({ x, y, number }) => (
        <g key={number} translate="no">
          <circle cx={x} cy={y} r="8.5" fill="#211D30" stroke="#FFFFFF" strokeWidth="1.5" />
          <text x={x} y={y + 3.8} textAnchor="middle" fontSize="11" fontWeight="600" fill="#FFFFFF">{number}</text>
        </g>
      ))}
      {children}
    </svg>
  );
});

/** Un dessin du dossier, avec ses repères en toutes lettres. */
export default function DrawingView({ drawing, className }) {
  const { label } = modelOf(drawing.modele);
  const marks = marksOf(drawing).filter(({ texte }) => texte?.trim());
  return (
    <figure className={cn('min-w-0', className)}>
      <Sheet drawing={drawing} role="img" aria-label={`Dessin : ${label}`} />
      <figcaption className="mx-auto mt-2 max-w-md text-sm">
        <span className="font-semibold">{label}</span>
        {marks.length > 0 && <ol className="mt-1 space-y-0.5">{marks.map(({ number, texte }) => <li key={number} translate="no" className="break-words"><span className="tabular font-semibold">{number}.</span> {texte}</li>)}</ol>}
      </figcaption>
    </figure>
  );
}
