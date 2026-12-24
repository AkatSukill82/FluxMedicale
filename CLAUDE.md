# FluxMed

Logiciel pour cabinets médicaux en Belgique, généralistes et spécialistes : React (Vite) sur Base44. Il contient des dossiers médicaux. Le `README.md` décrit les dossiers et les commandes.

- Répondre et écrire l'interface en français simple. Phrases courtes, pas de jargon : les médecins ne sont ni informaticiens ni comptables.
- Très peu de boutons. L'action rare va sous « ⋯ ». Tout est compact, exactement aligné et utilisable sur tablette et téléphone.
- Dire la vérité à l'écran : ce qui est simulé (Recip-e, MyCareNet, eHealthBox) est écrit « simulé ».
- Une donnée de patient ne quitte pas l'app sans réglage activé et accord du patient. Rien de personnel dans le code, les essais ou les commits.
- Ne jamais lancer `npx base44` contre l'app en ligne. Essayer avec `npm run demo`.

## À chaque envoi sur main

1. `npm test`, `npm run test:e2e`, `npm run lint` et `npm run build` passent.
2. `npm run release -- "Titre" "nouveau: …" "mieux: …" "corrige: …"` ajoute la version. Les médecins lisent ces phrases dans l'app. `--petite` pour une simple correction.
3. `src/data/contents.js` décrit toute fonction ajoutée, changée ou retirée.
4. `git push origin main`, jamais en force. L'administrateur publie ensuite dans Base44.
