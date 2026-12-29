import React, { useState } from 'react';
import { ChevronDown, Ellipsis, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { showFormula } from './formula';
import MeasureEditor from './MeasureEditor';
import { addReadyGroup, isForSpecialty, missingGroups, nameFrom, usedBy } from './measures';
import { useMyMeasures } from './useMyMeasures';
import { tr } from '@/i18n/translate';

/** Utiles à presque tous les médecins ; les autres groupes attendent derrière un bouton. */
const COMMON = ['Tours', 'Souffle', 'Suivi du diabète', 'Sport'];

function ReadyList({ title, groups, onAdd, disabled }) {
  if (groups.length === 0) return null;
  return (
    <section>
      {title && <h3 className="mb-1 font-semibold">{title}</h3>}
      <ul className="divide-y">
        {groups.map((group) => (
          <li key={group.group} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0"><p className="font-medium">{group.group}</p><p className="text-sm text-muted-foreground">{group.measures.map(({ name }) => tr(name)).join(', ')}</p></div>
            <Button variant="outline" onClick={() => onAdd(group)} disabled={disabled} aria-label={`Ajouter le groupe ${group.group}`}>Ajouter</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Paramètres : les mesures et les calculs que le médecin ajoute à la consultation. */
export default function MyMeasuresSettings() {
  const { measures, specialty, isReady, save } = useMyMeasures();
  const [editor, setEditor] = useState(null); // { measure } à changer, { group } pour une nouvelle
  const [showAll, setShowAll] = useState(false);
  const nameOf = nameFrom(measures);
  const groups = [...new Set(measures.map((m) => m.group || ''))].sort((a, b) => a.localeCompare(b, 'fr'));
  const missing = missingGroups(measures);
  const mine = missing.filter((g) => isForSpecialty(g, specialty));
  const others = missing.filter((g) => !mine.includes(g));
  const forAll = others.filter((g) => COMMON.includes(g.group));

  const detail = (m) => {
    if (m.kind === 'choix') return m.options.join(', ');
    if (m.kind !== 'calcul') return 'À encoder';
    return m.formula_female ? `Hommes : ${showFormula(m.formula, nameOf)}. Femmes : ${showFormula(m.formula_female, nameOf)}` : showFormula(m.formula, nameOf);
  };
  const remove = async (measure) => {
    const [user] = usedBy(measures, measure.id);
    if (user) {
      toast.error(`Le calcul « ${user.name} » se sert de cette mesure`, { description: 'Changez ou supprimez d\'abord ce calcul.' });
      return;
    }
    if (await ask({ title: `Supprimer « ${measure.name} » ?`, text: 'Elle ne sera plus proposée en consultation. Les valeurs déjà encodées restent dans les dossiers.', confirm: 'Supprimer', danger: true })) {
      save.mutate((known) => known.filter((m) => m.id !== measure.id), { onSuccess: () => toast.success('Mesure supprimée') });
    }
  };
  const addGroup = (group) => save.mutate((known) => addReadyGroup(known, group), { onSuccess: () => toast.success(`Groupe « ${group.group} » ajouté`, { description: 'Tout se change ou se supprime.' }) });

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <CardTitle>Mes mesures et mes calculs</CardTitle>
          <Button onClick={() => setEditor({})} disabled={!isReady}><Plus /> Nouvelle mesure</Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-muted-foreground">Elles s&apos;ajoutent à la consultation, à côté de la tension et du poids. Chacune a sa courbe dans le dossier du patient, sous « Mesures et objectifs ».</p>
          {groups.map((group) => (
            <section key={group}>
              {(group || groups.length > 1) && <h3 className="mb-1 font-semibold">{group || 'Sans groupe'}</h3>}
              <ul className="divide-y border-y">
                {measures.filter((m) => (m.group || '') === group).map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-medium">{m.name}{m.unit && <span className="font-normal text-muted-foreground"> ({m.unit})</span>}</p>
                      <p className="break-words text-sm text-muted-foreground">{detail(m)}</p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Actions : ${m.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditor({ measure: m })}>Changer</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => remove(m)}>Supprimer</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </CardContent>
      </Card>
      {isReady && missing.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Groupes prêts à l&apos;emploi</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            {mine.length > 0 && <ReadyList title="Pour votre spécialité" groups={mine} onAdd={addGroup} disabled={save.isPending} />}
            <ReadyList title={mine.length > 0 ? 'Autres groupes' : undefined} groups={showAll ? others : forAll} onAdd={addGroup} disabled={save.isPending} />
            {!showAll && others.length > forAll.length && <Button variant="ghost" className="-ml-4" onClick={() => setShowAll(true)}><ChevronDown /> Voir les groupes de toutes les spécialités</Button>}
          </CardContent>
        </Card>
      )}
      {editor && <MeasureEditor {...editor} onClose={() => setEditor(null)} />}
    </div>
  );
}
