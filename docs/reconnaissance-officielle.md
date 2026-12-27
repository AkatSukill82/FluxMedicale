# Faire reconnaître FluxMed officiellement

État au 24 décembre 2026. À relire avant chaque étape : les règles changent, et ce document ne remplace ni un juriste ni un spécialiste des dispositifs médicaux. « À confirmer » : lu dans un résumé, pas sur la page officielle.

**Aujourd'hui, FluxMed est une démonstration : patients fictifs seulement.** Être reconnu veut dire être inscrit au registre des logiciels d'eHealth. L'INAMI s'appuie sur cette inscription pour ses primes.

## Les étapes, dans l'ordre

1. **Hébergement.** Les conditions de Base44 interdisent les données de santé sans accord écrit préalable, et les données sont aux États-Unis par défaut. Demander à Base44 un accord écrit, un contrat de sous-traitance (RGPD, art. 28) et le stockage dans l'Union européenne. Demander à eHealth si cet hébergement convient. Si la réponse est non, il faut changer d'hébergeur avant de continuer.
2. **Marquage CE.** Demander à un spécialiste si FluxMed est un dispositif médical (règlement UE 2017/745, règle 11).
   - Très probable : alertes d'interactions propres à un patient, IA qui propose un diagnostic ou analyse une ordonnance.
   - Probable : couleurs et messages qui jugent une tension ou une température.
   - Incertain : IMC et formules écrites par le médecin.
   - Faible : compter des patients, agenda, facturation.
   - Deux voies : retirer ces fonctions, ou certifier (classe IIa, organisme notifié ; environ 20 000 € au minimum d'après un tarif publié, et 13 à 18 mois, à confirmer).
3. **Société.** Numéro d'entreprise, assurance, contrat de maintenance, assistance et formation. Compléter `src/site/editeur.js`.
4. **Protection des données.** Délégué (DPO), analyse d'impact, contrats, liste des personnes tenues au secret, conservation des dossiers de 30 à 50 ans (loi du 22 avril 2019). FluxMed signale les dossiers de plus de 30 ans et un médecin les efface ; Base44 garde les fiches dans sa corbeille et les fichiers joints : fixer par écrit qui les y efface, et faire confirmer par le DPO la durée de 10 ans des traces d'accès. Faire valider l'analyse des patients de tout un cabinet.
5. **Certificat de test eHealth**, puis liaisons : SAM v2, Recip-e, MyCareNet, Mult-eMediatt, eHealthBox, consentement et lien thérapeutique, réseaux de santé et SumEHR, VIDIS, eForms.
6. **Enregistrement eHealth.** Critères du 8 juillet 2019 et système modulaire. Première session de tests gratuite, les suivantes payantes.
7. **Primes INAMI.** La prime de pratique intégrée demande un logiciel enregistré.

## Ce qui manque dans l'app pour réussir les tests

- Connexion forte par eID ou eHealth (la double authentification actuelle ne suffit pas). Le serveur exige maintenant le code avant d'ouvrir un dossier. Limite de Base44 : une règle d'accès ne connaît pas la session. Pendant qu'une séance du médecin est ouverte (12 heures au plus, fermée à la déconnexion), quelqu'un qui a son mot de passe et appelle l'API directement passe encore sans code.
- L'administrateur ne peut pas voir les données des patients (critère 05.403). Depuis la version 0.16, il n'ouvre que les dossiers du cabinet où il travaille. Il n'y entre plus, et n'y fait entrer personne, sans l'accord d'un médecin de ce cabinet ; un membre ne reçoit pas plus de droits sans cet accord. Le compte Base44 de l'éditeur, lui, voit encore toute la base : à encadrer par contrat. Il reste à séparer les deux rôles : un compte qui gère sans soigner ne devrait en ouvrir aucun.
- Vraies liaisons avec les services ci-dessus : elles sont simulées ou absentes.
- Export du dossier en SMF et PMF : fait en version 0.18 et conforme au schéma KMEHR 1.43 d'eHealth. Il reste à l'essayer avec un autre logiciel homologué.
- BelRAI, aide au choix des antibiotiques.
- Source officielle belge pour les interactions : la liste française de l'ANSM n'est plus mise à jour.

L'analyse des patients et les mesures personnelles vont dans le sens des critères 04.000 à 04.008.

## Déjà obligatoire pour les médecins

- **Ordonnance électronique** au cabinet. Sans logiciel relié, le médecin utilise PARIS. Le papier reste permis à domicile, en maison de repos ou en cas de force majeure.
- **Facturation électronique** depuis le 1er septembre 2025, avec un logiciel admis par le Collège intermutualiste national.
- **Mult-eMediatt** depuis le 1er janvier 2026 pour les généralistes : incapacité de plus de 14 jours ou prolongation.

## Dates à surveiller

| Date | Quoi |
|---|---|
| 26 janvier 2027 | Certificats eHealth d'un nouveau type (ECC) |
| 26 mars 2027 | Application générale du règlement européen des données de santé (EHDS) |
| Fin 2027 | Dossier de santé intégré belge (BIHR) |
| 26 mars 2029 | Exigences EHDS pour les logiciels de dossier médical |

## Sources

- [eHealth, enregistrement des logiciels](https://www.ehealth.fgov.be/ehealthplatform/fr/service-enregistrement-des-logiciels)
- [eHealth, registre des logiciels](https://apps.ehealth.fgov.be/softwareRegister/fr)
- [eHealth, certificats](https://www.ehealth.fgov.be/ehealthplatform/fr/service-certificats-ehealth)
- [Base44, conditions](https://base44.com/terms-of-service) et [confidentialité](https://docs.base44.com/documentation/account-and-billing/privacy-and-security)
- [Commission européenne, logiciels et dispositifs médicaux (MDCG 2019-11)](https://health.ec.europa.eu/document/download/b45335c5-1679-4c71-a91c-fc7a4d37f12b_en?filename=mdcg_2019_11_en.pdf)
- [Commission européenne, manuel des cas limites, version 5, avril 2026](https://health.ec.europa.eu/document/download/71a87df8-5ca1-4555-b453-b65bdf8de909_en?filename=md_borderline_manual_en.pdf) : un score médical calculé est un dispositif (1.1.9.2). FluxMed ne calcule donc pas GOLD. À faire trancher par un spécialiste : l'IMC, le calendrier vaccinal, les contrôles de la visite préparée
- [Loi du 22 avril 2019, qualité de la pratique](https://www.ejustice.just.fgov.be/eli/loi/2019/04/22/2019041141/justel)
- [INAMI, prime de pratique intégrée](https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/medecins/interventions-financieres/prime-de-pratique-integree/description-des-conditions-de-la-prime-de-pratique-integree-en-medecine-generale)
- [INAMI, facturation électronique](https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/medecins/exercice-du-metier/facturation-electronique-obligatoire-pour-les-medecins)
- [INAMI, prescription électronique](https://www.inami.fgov.be/fr/themes/soins-de-sante-cout-et-remboursement/les-prestations-de-sante-que-vous-rembourse-votre-mutualite/medicaments/prescrire-un-medicament/obligation-de-prescrire-les-medicaments-de-facon-electronique)
