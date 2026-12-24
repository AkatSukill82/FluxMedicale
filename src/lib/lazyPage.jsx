import React from 'react';

/** Pages qui n'ont pas pu se charger : React garde l'échec, il faut les remettre à neuf. */
const failed = new Set();

/** À appeler avant de réafficher une page qui n'a pas pu se charger. */
export function retryPages() {
  failed.forEach((reset) => reset());
  failed.clear();
}

/**
 * Page chargée quand on l'ouvre, pour que l'application s'ouvre vite.
 *
 * `preload()` la charge d'avance. Une fois là, elle s'affiche tout de suite, sans
 * passer par l'écran d'attente.
 */
export function lazyPage(load) {
  let Loaded = null;
  let loading = null;
  const preload = () => {
    loading ??= load().then(
      (module) => { Loaded = module.default; return module; },
      (error) => { loading = null; throw error; }
    );
    return loading;
  };
  // Une coupure d'une seconde ne doit pas faire échouer l'ouverture d'une page.
  const attempt = () => preload().catch(() => new Promise((done) => { setTimeout(done, 1200); }).then(preload));
  const waiting = () => React.lazy(() => attempt().catch((error) => { failed.add(reset); throw error; }));
  let Waiting = waiting();
  const reset = () => { Waiting = waiting(); };
  const Page = (props) => (Loaded ? <Loaded {...props} /> : <Waiting {...props} />);
  Page.preload = preload;
  return Page;
}

/**
 * Charge les autres pages une à une quand l'appareil n'a plus rien à faire : elles
 * s'ouvrent alors sans attendre, et restent disponibles pendant une coupure.
 */
export function preloadPages(pages) {
  const idle = window.requestIdleCallback || ((next) => setTimeout(next, 200));
  let stopped = false;
  const next = ([page, ...rest]) => {
    if (stopped || !page) return;
    idle(() => page.preload?.().catch(() => {}).then(() => next(rest)), { timeout: 4000 });
  };
  const start = setTimeout(() => next(pages), 1500);
  return () => { stopped = true; clearTimeout(start); };
}

/**
 * Panneau chargé à sa première ouverture, puis gardé : sa fermeture reste animée et
 * ce qui y est écrit ne se perd pas.
 */
export function OnDemand({ panel: Panel, isOpen, ...props }) {
  const opened = React.useRef(false);
  opened.current ||= isOpen;
  return opened.current ? <React.Suspense fallback={null}><Panel isOpen={isOpen} {...props} /></React.Suspense> : null;
}
