# FluxMed

Logiciel pour cabinets de médecine générale en Belgique : application React (Vite) sur Base44.

- `src/` : l'application et le site public (`src/site`)
- `base44/entities/` : les données et leurs règles d'accès
- `base44/functions/` et `base44/shared/` : le code du serveur
- `tests/` : les essais

## Essais

| Commande | Ce qu'elle vérifie |
|---|---|
| `npm test` | Les calculs, les règles d'accès et les fonctions du serveur, en quelques secondes |
| `npm run test:e2e` | Des parcours complets dans un navigateur, avec un serveur simulé. `npm run test:e2e -- lab agenda` n'en lance que certains |
| `npm run lint` | La qualité du code |
| `npm run demo` | L'application avec des patients inventés, sans toucher à Base44 |

Aucun essai ne touche à l'application en ligne. À relancer avant chaque envoi.

## Listes officielles à mettre à jour

- `scripts/tarifs/` : tarifs INAMI, chaque mois de janvier
- `scripts/interactions/` : interactions entre médicaments (thésaurus de l'ANSM)
- `scripts/insurer-errors/` : codes de refus des mutuelles (liste de l'INAMI)
