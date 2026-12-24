import React from 'react';

/** Attente d'une page qui se charge. Elle n'apparaît qu'après un instant : une page déjà là ne clignote pas. */
export default function PageLoader() {
  return (
    <div role="status" className="page-loader grid min-h-[50vh] place-items-center">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-blush border-t-primary" aria-hidden="true" />
      <span className="sr-only">Ouverture de la page</span>
    </div>
  );
}
