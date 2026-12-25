# Le secrétariat : accueil des patients et facturation

## Ce que disent les règles

- Le code PIN d'une carte eID et le mot de passe d'un certificat eHealth personnel « ne peuvent pas être communiqués à un tiers ». Sur un poste partagé, chacun ferme sa session en partant. Source : eHealth, *Handleiding voor veilig gebruik van eHealth-certificaten*, v2, 17/01/2023, point 4.9.1.
- MyCareNet connaît la « personne mandatée ». Pour eAttest, elle s'identifie avec sa propre carte eID et son propre certificat eHealth ; eHealth vérifie qu'elle a un mandat. Source : *eHealth SSO, MyCareNet eAttest WS V3*, v1.1, 10/10/2024, point 2.3.2.
- Le mandat se donne dans eMandate, pour l'assurabilité, les tarifs et la facturation. Le médecin « reste responsable du contenu de la facturation et de l'effectivité des prestations fournies ». Source : protocole MyCareNet des dentistes, point 4 (le texte propre aux médecins reste à demander à MyCareNet).
- Prescrire est réservé au médecin : le secrétariat transmet une demande, rien de plus.

## Ce que fait FluxMed aujourd'hui

1. Le médecin autorise une personne du secrétariat de son cabinet : Paramètres › Cabinet. Lui seul peut le faire, et l'arrêter.
2. La fonction serveur `secretariat` revérifie à chaque demande l'autorisation, le cabinet et le patient, puis écrit la facture au nom du médecin. Le secrétariat ne lit ni n'écrit la table des factures.
3. La facture garde le médecin (`medecin_id`) et la personne qui l'a encodée (`encode_par`). Le journal note chaque autorisation, facture, paiement, envoi et annulation, avec les montants et sans nom de patient. L'historique du patient montre qui a facturé, encaissé ou annulé. Le médecin est prévenu si une attestation déjà payée est annulée.
4. Un départ du cabinet, d'un côté ou de l'autre, met fin à l'autorisation.

Aucun certificat n'est demandé, gardé ni transmis. L'envoi à la mutuelle est simulé.

## Le contrôle du prix

Le serveur compare chaque prix au tarif officiel quand le secrétariat facture, puis avant chaque envoi à la mutuelle, celui du médecin compris. Une attestation fautive reste en attente, avec la raison.

- Médecin conventionné, ou statut pas renseigné : aucun prix au-dessus du tarif officiel. « Partiellement conventionné » et « Non conventionné » se notent dans Paramètres : le prix est alors libre.
- Patient BIM : aucun supplément depuis le 1er janvier 2026, quel que soit le médecin.
- La part de la mutuelle ne dépasse jamais le remboursement officiel de ce patient. BIM et DMG viennent de sa fiche.
- Un code absent de la liste, une année pas encore publiée ou un tarif plus récent entré par l'administrateur ne bloque rien : l'écran dit que le prix n'est pas vérifié.
- Un eAttest déjà payé par le patient part tel quel : il attend son remboursement.

Les montants viennent de `src/data/tarifs/`, recopiés sans les libellés dans `base44/shared/officialRatesData.ts` par `scripts/tarifs/serveur.mjs`. Un essai échoue si les deux ne concordent plus, ou si l'écran et le serveur ne jugent pas pareil.

Ce que le serveur ne peut pas vérifier :

- « Envoyé par son généraliste », « Trajet de soins », « Affection chronique » et « Soins palliatifs » viennent de la saisie. La facture ne les garde pas : à l'envoi, le cas le plus favorable est admis.
- Un médecin écrit ses factures directement, sans passer par ce contrôle. Il s'applique à l'envoi, pas à la création, ni au bouton « Renvoyer » d'une attestation refusée.

MyCareNet contrôlera aussi les prix (« consultation des tarifs »).

## Créer et corriger un patient

Tout le secrétariat du cabinet le fait, sans autorisation d'un médecin : c'est l'accueil. La fonction `secretariat` n'écrit que l'identité, les coordonnées, la langue, la mutuelle et le numéro national. Toute autre case fait refuser la demande. Seuls les dossiers partagés du cabinet se corrigent ; pour les autres, la réponse est la même que pour un dossier qui n'existe pas.

- **Numéro national déjà connu.** Dans un dossier partagé du cabinet : ce dossier s'ouvre, aucun autre n'est créé.
- **Patient qui refuse le partage.** Le secrétariat ne l'apprend pas : le dossier se crée comme d'habitude, et seul le médecin qui garde l'autre dossier est prévenu. Il en parle au patient et note le refus dans le nouveau dossier si besoin. D'ici là, le cabinet y voit l'identité et les coordonnées, rien de médical.
- **Patient d'un autre cabinet.** Personne n'est prévenu, ni ici ni là-bas : ce serait révéler où il se soigne.
- **Départ.** Le dossier est écrit par le serveur, pas au nom de la secrétaire : elle ne l'ouvre plus dès qu'elle quitte le cabinet.

Le journal note qui a créé ou corrigé, et le nom des champs, jamais leur contenu.

## Quand MyCareNet sera relié

L'envoi doit partir du serveur, au nom de `medecin_id`, avec l'une de ces deux voies :

- **Session du médecin.** Il ouvre lui-même sa session eHealth, avec sa carte eID et son certificat. Elle a une durée limitée. Le secrétariat envoie pendant qu'elle est ouverte, sans voir ni la clé ni le mot de passe. Fermée, les attestations attendent.
- **Mandat MyCareNet.** La personne a son propre certificat eHealth et un mandat du médecin dans eMandate. Elle envoie sans lui.

À trancher avec eHealth et MyCareNet avant de construire : la première voie est-elle admise pour un logiciel en ligne, et où la clé peut-elle être gardée ? Ne pas demander le fichier `.p12` d'un médecin tant que la réponse n'est pas écrite.
