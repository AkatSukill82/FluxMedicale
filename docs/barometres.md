# Baromètres de médecine générale

Quatre baromètres officiels (INAMI, KU Leuven, healthdata.be). Un logiciel relié envoie des totaux par cabinet, jamais une donnée de patient. **Ils ne passent pas par MyCareNet** : l'envoi va à healthdata.be par l'eHealthBox.

FluxMed calcule les chiffres dans l'app (`src/components/barometers/barometers.js`). Il n'envoie rien et n'inscrit personne.

Seul l'administrateur du cabinet (ou le médecin qui travaille seul) voit l'onglet, crée le baromètre d'une collecte et note qu'il est envoyé (`BarometerReport` : des totaux, jamais un patient). Une fenêtre le lui rappelle à la connexion pendant 30 jours après chaque collecte (`due.js`, `BarometerReminder.jsx`).

Sources lues le 27 décembre 2026.

## Ce qui est calculé

| Baromètre | Collecte | Dans FluxMed |
|---|---|---|
| Diabète | 28 mai, 28 novembre | Les 10 contrôles publiés, « tout est fait », part de diabètes codés et de BIM |
| Antibiotiques | 21 mars, juin, septembre, décembre | 7 infections, par âge : avec antibiotique, premier choix, quinolone |
| Insuffisance rénale | 12 juin, 12 décembre | En partie : codée, vue au labo, eGFR depuis 1 an. La liste complète n'est pas publique |
| Qualité du dossier | 16 février, mai, août, novembre | Rien : les 40 indicateurs ne sont pas publics |

- **Diabète** : 40 ans et plus, DMG au cabinet, diabète codé. Tension depuis 6 mois, tabac sans limite de date, le reste depuis 1 an. Pas de cible officielle.
- **Antibiotiques** : tous les patients vus, DMG ou non. Cibles : R74, R75, R76, H71 20 % au plus ; R78 30 % au plus ; R81 90 % au moins ; U71 80 % au moins ; premier choix 80 % au moins ; quinolones 5 % au plus.

## Choix de FluxMed, à confirmer

- **Codes** : CISP-2 (T89, T90, U99, R74…) ou CIM-10 équivalents. L'équivalence des infections est la nôtre (`INFECTIONS`), pas une table officielle.
- **Antibiotique lié à une infection** : prescrit le même jour que la consultation. Un patient compte une fois par infection et par période.
- **Pieds, tour de taille, tabac** : cherchés dans le texte des consultations et dans les mesures du médecin. Un modèle pas rempli (« Pieds: [normaux/anomalies] ») ne compte pas.
- **Insuffisance rénale vue au labo** : dernier eGFR sous 60, et un autre sous 60 au moins 90 jours plus tôt.
- Les patients qui refusent les statistiques ne sont pas comptés, comme dans « Analyse des patients ».

## Pour relier l'app

1. Demander à la KU Leuven (`huisartsenbarometers@kuleuven.be`) et à healthdata.be (`support.hd@hda.fgov.sciensano.be`) les définitions complètes et le format des messages. Il n'est pas public.
2. Obtenir le certificat eHealth et l'accès à l'eHealthBox (voir `certificat-secretariat.md`).
3. Programmer l'inscription du cabinet avec son accord, l'envoi, le nouvel essai et l'historique des envois.
4. Comparer les totaux avec un logiciel déjà relié, puis changer `barometers` dans `src/lib/integrationStatus.js`.

## Sources

- [INAMI, prime de pratique intégrée](https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/medecins/interventions-financieres/prime-de-pratique-integree/description-des-conditions-de-la-prime-de-pratique-integree-en-medecine-generale)
- [healthdata.be, parcours des données](https://docs.healthdata.be/documentation/barometer-general-practice/data-management-process-barometer-general-practice)
- [Domus Medica, baromètres](https://www.domusmedica.be/expertisedomein/ict/barometers-de-huisartsenpraktijk), [insuffisance rénale](https://www.domusmedica.be/expertisedomein/ict/cni-barometer), [qualité du dossier](https://www.domusmedica.be/expertisedomein/ict/emd-barometer)
- [Intego](https://www.intego.be/barometers)
- Adriaenssens et al., BMJ Quality & Safety 2011;20(9):764-72 (cibles des antibiotiques)
