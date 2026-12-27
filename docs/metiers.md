# Les métiers du cabinet

Un administrateur choisit le métier de chacun dans Utilisateurs. Le serveur le revérifie à chaque demande ; l'écran ne fait que cacher ce qui ne sert pas.

| | Secrétaire | Secrétaire médical(e) | Infirmier(ère) | Médecin |
|---|---|---|---|---|
| Rendez-vous, identité, mutuelle | oui | oui | oui | oui |
| Préparer une consultation | motif et ce que dit le patient | texte complet | non | la termine |
| Lire le dossier médical partagé | non | non | oui | oui |
| Mesures, vaccins, allergies, soins | non | non | oui | oui |
| Demander une ordonnance au médecin | oui | oui | oui | prescrit |
| Certificats | non | non | non | oui |
| Factures et envois à la mutuelle | non | avec l'accord du médecin | non | oui |

Un compte ouvert avant la version 0.30 sans métier noté reste « secrétaire médical(e) » : il garde ce qu'il pouvait faire.

## Du rendez-vous à la facture

1. La secrétaire encode le rendez-vous, puis « Préparer la consultation » dans l'agenda.
2. Le médecin touche le rendez-vous : la consultation s'ouvre déjà remplie. Il la complète et la termine.
3. La visite arrive dans « Visites à facturer » de la secrétaire médicale que ce médecin autorise. Elle y reste 14 jours, sauf si elle est facturée ou notée « Rien à facturer ».

Un rendez-vous n'a qu'une consultation préparée. Annulé, il l'emporte avec lui tant que le médecin ne l'a pas ouverte.

## Soins infirmiers

- **Demande.** Le médecin demande un soin (`NursingOrder`), une fois ou à répéter jusqu'à une date. Un soin fait avance la demande à la date suivante.
- **Soin.** L'infirmière note ce qu'elle a fait (`NursingCare`), avec l'heure et son nom. Elle le corrige le jour même ; ensuite il se retire, avec la raison, et reste conservé.
- **De vive voix.** Un acte qui demande l'accord d'un médecin, sans demande écrite, attend la confirmation du médecin nommé.
- **Vaccin.** Il peut suivre « la procédure écrite du cabinet ». Le cabinet doit vérifier que cette procédure existe et qu'elle suffit : l'app ne le contrôle pas.

Seule la fonction `nursing` écrit ces deux fiches. Un patient qui refuse le partage reste invisible pour l'équipe infirmière.

Sources : [arrêté royal du 18 juin 1990](https://wallex.wallonie.be/contents/acts/6/6095/5.html), [questions sur le New Deal, INAMI](https://inami.fgov.be/SiteCollectionDocuments/faq_new_deal_FR.pdf).
