// Avant le premier affichage : sans cela, l'écran s'allume en blanc à chaque ouverture en mode sombre.
// Même lecture que src/lib/displayMode.js, qui prend ensuite le relais.
try {
  var mode = (JSON.parse(localStorage.getItem('app-accessibility')) || {}).mode;
  if (mode === 'sombre' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
} catch { /* réglage illisible : mode clair */ }
