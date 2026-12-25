import React from 'react';
import Page from '../components/Page';
import StockDashboard from '../components/stock/StockDashboard';

export default function Stock() {
  return (
    <Page width="wide">
      <StockDashboard />
    </Page>
  );
}