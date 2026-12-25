# Le secrétariat facture pour un médecin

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

Limite connue : le prix de chaque prestation vient de l'écran, qui applique les tarifs officiels. Le serveur vérifie les totaux, les codes de frais fixes et que la mutuelle ne paie que des codes INAMI, pas le tarif lui-même. À ajouter avant de relier MyCareNet, qui le contrôlera aussi (« consultation des tarifs »).

## Quand MyCareNet sera relié

L'envoi doit partir du serveur, au nom de `medecin_id`, avec l'une de ces deux voies :

- **Session du médecin.** Il ouvre lui-même sa session eHealth, avec sa carte eID et son certificat. Elle a une durée limitée. Le secrétariat envoie pendant qu'elle est ouverte, sans voir ni la clé ni le mot de passe. Fermée, les attestations attendent.
- **Mandat MyCareNet.** La personne a son propre certificat eHealth et un mandat du médecin dans eMandate. Elle envoie sans lui.

À trancher avec eHealth et MyCareNet avant de construire : la première voie est-elle admise pour un logiciel en ligne, et où la clé peut-elle être gardée ? Ne pas demander le fichier `.p12` d'un médecin tant que la réponse n'est pas écrite.
