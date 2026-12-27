import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import PatientAnalysis from '../components/analysis/PatientAnalysis';
import BarometerPanel from '../components/barometers/BarometerPanel';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import ActivityStatistics from '../components/statistics/ActivityStatistics';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { isSpecialist } from '../data/specialites';

export default function Statistiques() {
  const [params, setParams] = useSearchParams();
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  // Les baromètres sont ceux de la médecine générale.
  const hasBarometers = !!user && !isSpecialist(user);
  const asked = params.get('onglet');
  const tab = asked === 'activite' || (asked === 'barometres' && hasBarometers) ? asked : 'patients';
  return (
    <Page>
      <PageHeader title="Statistiques" className="mb-5" />
      <Tabs value={tab} onValueChange={(next) => setParams(next === 'patients' ? {} : { onglet: next }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="patients">Analyse des patients</TabsTrigger>
          {hasBarometers && <TabsTrigger value="barometres">Baromètres</TabsTrigger>}
          <TabsTrigger value="activite">Activité du cabinet</TabsTrigger>
        </TabsList>
        <TabsContent value="patients"><PatientAnalysis /></TabsContent>
        {hasBarometers && <TabsContent value="barometres"><BarometerPanel /></TabsContent>}
        <TabsContent value="activite"><ActivityStatistics /></TabsContent>
      </Tabs>
    </Page>
  );
}
