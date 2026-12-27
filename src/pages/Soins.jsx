import React from 'react';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import Worklist from '../components/nursing/Worklist';

/** Les soins infirmiers demandés dans le cabinet. */
export default function Soins() {
  return (
    <Page className="space-y-5">
      <PageHeader title="Soins à faire" />
      <Worklist />
    </Page>
  );
}
