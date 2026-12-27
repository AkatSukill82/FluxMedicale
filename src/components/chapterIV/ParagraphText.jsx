import React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

const INDENT = ['', '', 'pl-3 sm:pl-5', 'pl-6 sm:pl-10', 'pl-9 sm:pl-14'];

/**
 * Le texte officiel d'un paragraphe : ses phrases dans l'ordre, avec une case là où le médecin atteste quelque chose.
 *
 * @param {Set<number>} checked
 * @param {Set<number>} incomplete  phrases où il manque une case
 */
export default function ParagraphText({ verses, checked, incomplete, onToggle }) {
  return (
    <ul className="space-y-1.5" translate="no">
      {verses.filter((verse) => verse.level > 0).map((verse) => {
        const indent = INDENT[Math.min(verse.level, INDENT.length - 1)];
        if (!verse.isBox) {
          return (
            <li key={verse.id} className={cn('whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground', indent, verse.level === 1 && 'pt-2 text-foreground', incomplete.has(verse.id) && 'font-medium text-orange-900')}>
              {verse.text}
            </li>
          );
        }
        const isChecked = checked.has(verse.id);
        return (
          <li key={verse.id} className={indent}>
            <label className={cn('flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm leading-relaxed transition-colors', isChecked ? 'border-green-300 bg-green-50' : 'bg-card hover:bg-secondary/60')}>
              <Checkbox checked={isChecked} onCheckedChange={() => onToggle(verse.id)} className="mt-0.5" />
              <span className="min-w-0 whitespace-pre-line break-words first-letter:uppercase">{verse.text.replace(/^\s*[-•]\s*/, '')}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
