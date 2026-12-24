import React from 'react';
import { useSearchParams } from 'react-router-dom';
import PatientAnalysis from '../components/analysis/PatientAnalysis';
import PageHeader from '../components/PageHeader';
import ActivityStatistics from '../components/statistics/ActivityStatistics';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function Statistiques() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('onglet') === 'activite' ? 'activite' : 'patients';
  return (
    <div className="mx-auto max-w-7xl px-4 pb-6 pt-2 lg:px-8">
      <PageHeader title="Statistiques" className="mb-5" />
      <Tabs value={tab} onValueChange={(next) => setParams(next === 'patients' ? {} : { onglet: next }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="patients">Analyse des patients</TabsTrigger>
          <TabsTrigger value="activite">Activité du cabinet</TabsTrigger>
        </TabsList>
        <TabsContent value="patients"><PatientAnalysis /></TabsContent>
        <TabsContent value="activite"><ActivityStatistics /></TabsContent>
      </Tabs>
    </div>
  );
}
