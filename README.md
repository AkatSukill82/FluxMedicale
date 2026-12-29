# FluxMed

Logiciel pour cabinets médicaux en Belgique, généralistes et spécialistes : application React (Vite) sur Base44.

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
| `npm run capture -- tom:tablet:Agenda` | Des captures d'écran, avec les mêmes patients inventés |
| `npm run demo` | L'application avec une cinquantaine de patients inventés, de 2005 à aujourd'hui, sans toucher à Base44. L'adresse et le compte à utiliser s'affichent |
| `npm run patients-essai` | Écrit `patients-essai.zip` : ces 50 patients inventés, à reprendre dans l'app comme un fichier d'un autre logiciel. Leur nom finit par « (test) » |

Aucun essai ne touche à l'application en ligne. À relancer avant chaque envoi.

## Versions

`npm run release -- "Titre" "nouveau: …" "corrige: …"` ajoute une version. Le numéro s'affiche en bas du menu et ouvre la page des nouveautés, où l'administrateur peut corriger chaque ligne.
Sur un nouvel ordinateur, lancer une fois `git config core.hooksPath .githooks` : un envoi sur `main` sans nouvelle version est alors refusé.

## Mise en page

Chaque page commence par `src/components/Page.jsx`, qui la met au milieu : `narrow` pour les réglages, `normal` pour les listes, `wide` pour les grands tableaux. Une page qui remplit la hauteur porte `data-full`, comme l'agenda. `tests/e2e/layout.test.js` mesure le vide de chaque côté sur un grand écran.

## Langues

L'interface est écrite en français. `src/i18n/nl.json` et `src/i18n/en.json` donnent le néerlandais et l'anglais de chaque phrase, `nl.modeles.json` et `en.modeles.json` ceux des modèles de consultation. `npm run traductions` montre ce qui n'est pas encore traduit, et dans quelle langue ; `npm test` échoue tant qu'il en manque. Les libellés officiels de l'INAMI n'existent qu'en français et en néerlandais : en anglais, ils restent en français. Un texte enregistré dans un dossier passe par `tr(…)`, sinon il reste en français. Le patient lit les questionnaires et les e-mails dans sa langue : `src/data/questionnaires.js`, `src/questionnaire/texts.js` et `src/data/patientEmails.js`.

## Retours des médecins

Le bouton « Feedback » envoie un problème ou une idée. L'administrateur les lit dans la page des versions, onglet « Retours reçus ». Dans Claude Code, `/retours` lance l'agent qui traite les plus urgents.

À faire une fois :

1. Publier l'app dans Base44.
2. `npm run retours -- cle <adresse de l'app dans Base44>` crée `.env.retours`, qui reste sur l'ordinateur.
3. Copier la valeur de `FEEDBACK_AGENT_KEY` dans les secrets de Base44, sous le même nom.

La clé n'ouvre que les retours, sans le nom de leur auteur, jamais les dossiers. Pour couper l'accès, supprimer le secret dans Base44.

## Agendas externes et secrétariat

La fonction `agendaLinks` lit un agenda externe par son lien .ics, à l'ouverture de l'agenda, toutes les cinq minutes tant qu'il est ouvert, et à chaque passage de `notificationScheduler`. `agendaFeed`, ouverte sans connexion, montre les heures prises d'un médecin à qui possède le jeton. Un rendez-vous a un seul maître : celui qui porte `agenda_lien_id` se change dans l'autre agenda.

Le secrétariat ne lit ni n'écrit aucune facture directement : la fonction `secretariat` le fait au nom d'un médecin qui l'autorise, et vérifie chaque prix. Elle crée et corrige aussi la partie administrative des dossiers partagés. Voir `docs/certificat-secretariat.md`.

## Métiers du cabinet

Base44 ne connaît que trois niveaux (`admin`, `editor`, `user`). Le métier d'un compte `user` est dans `User.fonction`, que seul le serveur écrit : `infirmier`, `secretaire_medicale` ou `secretaire`. La liste est dans `base44/shared/staff.ts` et `src/lib/staff.js`. Les soins infirmiers passent par la fonction `nursing`. Voir `docs/metiers.md`.

## Messages avec les patients et vidéo

La page publique `/messages-patient#<code>` (`src/messages`) appelle la fonction `patientChat`, ouverte sans connexion. Le médecin donne le lien dans le dossier, onglet « Plus » puis « Messages ». Seule l'empreinte du lien est gardée : perdu, il se remplace. L'administrateur l'allume dans Utilisateurs, « Services externes ». Aucun secret à ajouter.

Pour une téléconsultation, le médecin colle le lien de son outil vidéo dans le rendez-vous (`lien_video`, en https). FluxMed n'a pas de salle vidéo à lui.

## Rendez-vous en ligne

La page publique `/rendez-vous/<code>` (`src/rendezvous`) appelle la fonction `publicBooking`, ouverte sans connexion. Le médecin l'ouvre et la règle dans Agenda, menu des réglages, « Rendez-vous en ligne » : la fonction `bookingSettings` écrit `BookingPage`, et `base44/shared/booking.ts` calcule les heures libres pour l'écran comme pour la réservation. Tant qu'un des points suivants manque, la page dit au patient d'appeler. À faire une seule fois :

1. Dans Cloudflare, Turnstile : créer un widget pour le nom de domaine de l'app. Il donne une clé publique et une clé secrète.
2. Dans Base44, Dashboard puis Secrets, ajouter :
   - `TURNSTILE_SITE_KEY` : la clé publique ;
   - `TURNSTILE_SECRET_KEY` : la clé secrète ;
   - `BOOKING_IP_SALT` : un texte au hasard, créé par `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` ;
   - `PUBLIC_BOOKING_ALLOWED_ORIGINS` : l'adresse de l'app, sans barre à la fin, par exemple `https://app.exemple.be`. Plusieurs adresses se séparent par une virgule.
3. Publier l'app, puis allumer « Rendez-vous en ligne » dans Utilisateurs, onglet « Services externes ».

Le script de Cloudflare ne tourne que dans `public/captcha.html`, un cadre qui a sa propre règle de sécurité : celle des dossiers n'accepte toujours aucun script venu d'ailleurs. Ce cadre a la même adresse que l'app : il limite où ce script tourne, sans l'isoler tout à fait. Aucun e-mail ne part au patient, qui n'a pas de fiche ni d'accord noté : la page propose un fichier de calendrier et un lien d'annulation.

## Double authentification

Elle ne marche pas tant que sa clé manque dans Base44. À faire une seule fois : ouvrir la page Sécurité avec un compte administrateur. Elle crée la clé dans le navigateur, sans l'envoyer nulle part, et dit où la coller (Dashboard puis Secrets, nom `MFA_ENCRYPTION_KEY`). Après la publication, le code QR s'affiche sur cette même page.

Garder une copie de la clé en lieu sûr, jamais dans le code. Si elle change ou se perd, les codes déjà activés ne marchent plus.

## Accès aux dossiers

La fonction `mfa` ouvre l'accès d'un compte, après le code de vérification s'il en a un, et le ferme au départ ou après 12 heures. Chaque entité l'exige en tête de ses règles (`acces_dossiers: ouvert`) et chaque fonction serveur par `sessionUser`. Une nouvelle entité sans cette condition fait échouer `npm test`. Juste après une publication, une page restée ouverte doit être rechargée.

## Fin de conservation d'un dossier

La fonction `retention` calcule le dernier contact, liste les dossiers de plus de 30 ans et les efface sur décision d'un médecin. Base44 ne permet pas d'aller jusqu'au bout depuis l'app. L'éditeur doit ensuite, dans Base44 :

1. effacer les fichiers dont l'adresse figure dans `FileToErase`, puis ces lignes ;
2. vider la corbeille (« Recently deleted »), où restent les fiches effacées.

Une nouvelle entité liée à un patient s'ajoute dans `base44/shared/retention.ts` ; `npm test` échoue sinon.

## Dossiers reçus et exportés

`src/components/dossier/smf.js` écrit un dossier au format KMEHR (SMF ou PMF) et `dossierPdf.js` en PDF ; `tests/unit/smf.test.js` vérifie qu'ils se relisent sans perte. `receive.js` lit ce qu'un médecin reçoit, dans le navigateur : les lecteurs sont dans `src/components/import/parse/` (`pdfText.js` remet un PDF en lignes, `pdfRecord.js` les range). Un PDF n'est jamais enregistré sans relecture, et un fichier dont le numéro national ou la naissance diffère n'entre pas dans le dossier ouvert.

La page ne peut pas lire elle-même un fichier privé (règle de sécurité, `scripts/csp.mjs`) : la fonction `patientFile` le fait, d'après la fiche et avec les droits du médecin.

## Équipe d'agents

Dans Claude Code, `/equipe <demande>` réunit les agents de `.claude/agents` : `medecin` compte les clics, `dpo` et `rssi` contrôlent la vie privée et la sécurité, `developpeur` corrige, `qualite` vérifie. Le CEO reçoit une liste de décisions : aucun agent ne décide à sa place. L'agent `dpo` prépare le travail, il ne remplace pas le délégué à la protection des données à désigner.

## Pannes et état des services

La page « État des services » lit l'état publié par eHealth sur status.ehealth.fgov.be, au plus une fois toutes les cinq minutes. La liste « À régler » y montre ce qui n'a pas abouti, avec un bouton pour chaque ligne. Une panne de l'app arrive dans « Retours reçus », sans donnée de patient.

`OUTAGE=1 npm run demo` montre l'app pendant une panne inventée de MyCareNet et de Recip-e.

## Listes officielles à mettre à jour

- `scripts/tarifs/` : tarifs INAMI, chaque mois de janvier
- `scripts/medicaments/` : liste officielle des médicaments (SAM). GitHub la met à jour sur `main` chaque jour à 5h et à 10h (`.github/workflows/liste-sam.yml`) ; la fonction `samList` la donne à l'app sans publication
- `scripts/interactions/` : interactions entre médicaments (thésaurus de l'ANSM)
- `scripts/insurer-errors/` : codes de refus des mutuelles (liste de l'INAMI)
- `src/components/vaccinations/schedule.js` : calendriers de vaccination, à relire chaque septembre et avant mars 2027 pour la Flandre (dates `review`, montrées à l'écran quand elles sont dépassées)
- `src/data/careTrajectories.js` : règles des trajets de soins (INAMI et Moniteur belge), chaque mois de janvier. L'adresse de chaque règle y est notée
- `src/components/measures/scales.js` : échelle de Katz (INAMI) et BPCO (rapport GOLD, chaque novembre)

## Reconnaissance officielle

`docs/reconnaissance-officielle.md` décrit les démarches pour que FluxMed soit reconnu en Belgique, et ce qui manque encore dans l'app.
