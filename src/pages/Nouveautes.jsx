import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import Page from '@/components/Page';
import PageHeader from '@/components/PageHeader';
import FeedbackInbox from '@/components/feedback/FeedbackInbox';
import ContentsList from '@/components/releases/ContentsList';
import VersionList from '@/components/releases/VersionList';
import { contentsWithEdits, withEdits } from '@/components/releases/releases';
import { useReleaseEdits } from '@/components/releases/useReleaseEdits';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CONTENTS } from '@/data/contents';
import VERSIONS from '@/data/versions.json';
import { useAuth } from '@/lib/AuthContext';
import { APP_VERSION, markVersionSeen } from '@/lib/version';

/**
 * Ouverte par le numéro de version, absente du menu : les nouveautés, ce que fait FluxMed et,
 * pour l'administrateur, les retours reçus.
 */
export default function Nouveautes() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const wanted = params.get('vue');
  const view = wanted === 'fonctions' || (wanted === 'retours' && isAdmin) ? wanted : 'versions';
  const { edits, edit, isSaving } = useReleaseEdits();
  const [isOpenForEdit, setIsOpenForEdit] = useState(false);
  const isEditing = isAdmin && isOpenForEdit;
  const editing = { isEditing, isSaving, edit };

  useEffect(markVersionSeen, []);

  return (
    <Page className="space-y-6 pb-10">
      <PageHeader title={`FluxMed, version ${APP_VERSION}`} className="min-h-11 items-center">
        {isAdmin && view !== 'retours' && (
          <Button variant={isEditing ? 'default' : 'outline'} aria-pressed={isEditing} onClick={() => setIsOpenForEdit(!isEditing)}>
            {isEditing ? 'Terminer' : <><Pencil /> Modifier</>}
          </Button>
        )}
      </PageHeader>
      <Tabs value={view} onValueChange={(vue) => setParams(vue === 'versions' ? {} : { vue }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="versions">Nouveautés</TabsTrigger>
          <TabsTrigger value="fonctions">Fonctions</TabsTrigger>
          {isAdmin && <TabsTrigger value="retours">Retours reçus</TabsTrigger>}
        </TabsList>
        <TabsContent value="versions"><VersionList versions={withEdits(VERSIONS, edits)} {...editing} /></TabsContent>
        <TabsContent value="fonctions"><ContentsList groups={contentsWithEdits(CONTENTS, edits)} {...editing} /></TabsContent>
        {isAdmin && <TabsContent value="retours"><FeedbackInbox /></TabsContent>}
      </Tabs>
    </Page>
  );
}
