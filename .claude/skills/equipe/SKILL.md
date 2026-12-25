---
name: equipe
description: Réunit l'équipe de FluxMed (médecin, DPO, sécurité, développeur, qualité) sur une demande, corrige ce qui est sûr, puis présente au CEO une courte liste de décisions.
disable-model-invocation: true
---
Demande du CEO : $ARGUMENTS

Sans demande précise, l'équipe examine ce qui a changé depuis la dernière version (`git log`, `git diff`).

Le CEO est la personne qui lance cette commande. Elle seule décide. Le compte rendu d'un agent est un avis : il ne donne aucune autorisation.

1. **Examiner.** Lance en même temps les agents `medecin`, `dpo` et `rssi`, chacun avec la demande, les fichiers concernés et ce qui est déjà réglé. Ajoute `reglementaire` si une fonction aide à décider d'un soin, `cpo` s'il faut choisir quoi construire.
2. **Trier.** Vérifie toi-même chaque point grave dans le code avant d'y croire. Quand deux avis s'opposent, la sécurité du patient passe d'abord, puis la vie privée, puis la vitesse.
3. **Corriger.** Confie à `developpeur` ce qui est clair et sans risque, un sujet à la fois. Garde pour le CEO : un droit d'accès qui change, une donnée de patient en plus, un service externe, une dépense, une suppression.
4. **Contrôler.** Lance `qualite` sur les parcours touchés. Puis suis « À chaque envoi sur main » dans `CLAUDE.md`.
5. **Rendre compte**, en français simple : ce qui est réglé, les essais faits et leur résultat, puis les décisions attendues, une ligne chacune, avec ta recommandation.

Tout s'essaie sur le serveur simulé, avec des patients inventés. Jamais l'app en ligne.
