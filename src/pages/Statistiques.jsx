import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import PatientAnalysis from '../components/analysis/PatientAnalysis';
import BarometerPanel from '../components/barometers/BarometerPanel';
import { managesBarometers } from '../components/barometers/due';
import MyDmgPanel from '../components/dmg/MyDmgPanel';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import ActivityStatistics from '../components/statistics/ActivityStatistics';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { isSpecialist } from '../data/specialites';

export default function Statistiques() {
  const [params, setParams] = useSearchParams();
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  // Le DMG et les baromètres sont ceux de la médecine générale. L'administrateur envoie les baromètres pour le cabinet.
  const hasDmg = !!user && user.role !== 'user' && !isSpecialist(user);
  const hasBarometers = managesBarometers(user);
  const asked = params.get('onglet');
  const tab = asked === 'activite' || (asked === 'dmg' && hasDmg) || (asked === 'barometres' && hasBarometers) ? asked : 'patients';
  return (
    <Page>
      <PageHeader title="Statistiques" className="mb-5" />
      <Tabs value={tab} onValueChange={(next) => setParams(next === 'patients' ? {} : { onglet: next }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="patients">Analyse des patients</TabsTrigger>
          {hasDmg && <TabsTrigger value="dmg">Mes patients DMG</TabsTrigger>}
          {hasBarometers && <TabsTrigger value="barometres">Baromètres</TabsTrigger>}
          <TabsTrigger value="activite">Activité du cabinet</TabsTrigger>
        </TabsList>
        <TabsContent value="patients"><PatientAnalysis /></TabsContent>
        {hasDmg && <TabsContent value="dmg"><MyDmgPanel /></TabsContent>}
        {hasBarometers && <TabsContent value="barometres"><BarometerPanel /></TabsContent>}
        <TabsContent value="activite"><ActivityStatistics /></TabsContent>
      </Tabs>
    </Page>
  );
}
