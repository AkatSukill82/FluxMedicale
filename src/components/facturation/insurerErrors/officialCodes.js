// Fichier produit par scripts/insurer-errors/build.mjs : ne pas modifier à la main.
// Une ligne par code : code, nature (« - » = supprimé), libellé français, libellé néerlandais, remarque, remplaçants.
export const SOURCE = {
  update: 35,
  published: '08/12/2026',
  url: 'https://www.inami.fgov.be/fr/professionnels/info-pour-tous/facturer-electroniquement',
};

export default `
100101	B	Type d'enregistrement non numérique.	Recordtype niet numeriek.
100103	B	Type d'enregistrement non autorisé.	Recordtype niet toegelaten.
100110	B	Enregistrement de type 10 et numéro d'ordre de l'enregistrement ≠ de 000001.	Recordtype 10 en volgnummer record ≠ 000001.
100111	B	Enregistrement de type 10 non suivi par un enregistrement de type 20.	Recordtype 10 niet gevolgd door een recordtype 20.
100130	B	Fichier de facturation des infirmiers à domicile refusé en raison d'un pourcentage trop élevé d'encodage manuel.	Facturatiebestand van thuisverpleegkundigen geweigerd wegens te hoog percentage manuele invoering.	Gefactureerde maanden 1-6/2027: E-fout. Vanaf gefactureerde maand 7/2027: B-fout. Mois de facturation 1-6/2027: erreur E. À partir du mois de facturation 7/2027: erreur B.
100201	B	Numéro d'ordre de l'enregistrement non numérique.	Volgnummer record niet numeriek.
100203	B	Numéro d'ordre de l'enregistrement non autorisé.	Volgnummer record niet toegelaten.
100301	B	Code indice non numérique.	Indexcode niet numeriek.
100303	B	Code indice non autorisé.	Indexcode niet toegelaten.
100309	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
100312	B	Code indice = 1 ou 3 et numéro de tiers payant différent de 0710XXXCC000 ou de 0720XXXCC000.	Indexcode = 1 of 3 en nummer derdebetalende verschillend van 0710XXXCC000 of 0720XXXCC000.
100314	B	Code indice = 1 et IBAN compte financier B absent (ET 10 Z 49-52).	Indexcode = 1 en IBAN financiële rekening B afwezig (R 10 Z 49-52).
100316	B	Code indice = 1 et BIC compte financier B absent (ET 10 Z 43a).	Indexcode = 1 en BIC financiële rekening B afwezig (R 10 Z 43a).
100317	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
100318	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
100320	B	Code indice invraisemblable vis-à-vis des données sur le bordereau d'expédition.	Indexcode onwaarschijnlijk in vergelijking met gegevens van het begeleidend borderel.
100321	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
100322	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
100401	B	Version fichier non numérique.	Versie bestand niet numeriek.
100403	B	Version fichier non autorisée.	Versie bestand niet toegelaten.
100420	B	Version fichier différente de celle du bordereau d'expédition.	Versie bestand verschillend van die van het begeleidend borderel.
100504	B	Contenu zone différent de zéro et ET 10 Z 22-23 ≥ 0201101.	Inhoud zone verschillend van nul en R 10 Z 22-23 ≥ 0201101.
100601	B	Contenu zone 6b différent de zéro.	Inhoud zone 6b verschillend van nul.
100701	B	Numéro de l'envoi non numérique.	Nummer zending niet numeriek.
100703	B	Numéro de l'envoi non autorisé (zéro).	Nummer zending niet toegelaten (nul).
100720	B	Numéro de l'envoi différent de celui du bordereau d'expédition.	Nummer zending verschillend van dat van het begeleidend borderel.
100721	B	Double numéro par tiers payant dans une même année.	Dubbel nummer per derdebetalende in eenzelfde jaar.
100722	B	Envoi pour lequel les factures papiers sont absentes.	Zending waarvoor de papieren facturen afwezig zijn.
100723	B	Plus de deux fichiers de facturation par mois et pas de dérogation (ET 10 Z 13 = 000).	Meer dan twee facturatiebestanden voor eenzelfde maand en geen afwijking (R 10 Z 13 = 000).
100724	B	Plus d’un fichier de facturation par jour et il s'agit d'un envoi Efact (ET 10 Z 13 = 040).	Meer dan één facturatiebestand per dag en het gaat over een zending van Efact (R 10 Z 13 = 040).	Exceptions/uitzonderingen: l'OA 300 accepte deux fichiers de facturation par jour par numéro de tiers payant, un pour la mutualité 306 et un pour les autres mutualités/ VI300 aanvaardt twee facturatiebestanden per dag per derdebetalersnummer, één voor mutualiteit 306 en één voor de overige mutualiteiten
100804	B	Contenu zone différent de zéro et ET 10 Z 22-23 ≥ 0201101.	Inhoud zone verschillend van nul en R 10 Z 22-23 ≥ 0201101.
100809	B	Contenu zone 8b différent de zéro.	Inhoud zone 8b verschillend van nul.
100901	B	Code "S.F.P." non numérique et ET 10 Z 22-23 < 0201001.	Code "A.P.F." niet numeriek en R 10 Z 22-23 < 0201001.
100903	B	Code "S.F.P." non autorisé et ET 10 Z 22-23 < 0201001.	Code "A.P.F." niet toegelaten en R 10 Z 22-23 < 0201001.
100911	B	Contenu zone différent de zéro et ET 10 Z 22-23 ≥ 0201001.	Inhoud zone verschillend van nul en R 10 Z 22-23 ≥ 0201001.
100912	B	Code "S.F.P." = 3 et numéro de tiers payant différent de 0710XXXCC000 ou 0720XXXCC000 et ET 10 Z 22-23 < 0201001.	Code "A.P.F." = 3 en nummer derdebetalende verschillend van 0710XXXCC000 of 0720XXXCC000 en R 10 Z 22-23 < 0201001.
100920	B	Code "S.F.P." incompatible avec l'autorisation C.I.N. et ET 10 Z 22-23 < 0201001.	Code "A.P.F." niet in overeenstemming met toelating van N.I.C en R 10 Z 22-23 < 0201001.
101001	B	Code fichier de décompte non numérique et ET 10 Z 22-23 < 0201001.	Code "A.P.F." niet toegelaten en R 10 Z 22-23 < 0201001.
101003	B	Code fichier de décompte non autorisé et ET 10 Z 22-23 < 0201001.	Code afrekeningsbestand niet toegelaten en R 10 Z 22-23 < 0201001.
101011	B	Contenu zone différent de zéro et ET 10 Z 22-23 ≥ 0201001.	Inhoud zone verschillend van nul en R 10 Z 22-23 ≥ 0201001.
101101	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
101201	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
101301	B	Contenu facturation non numérique.	Inhoud facturatie niet numeriek.
101303	B	Contenu facturation non autorisé.	Inhoud facturatie niet toegelaten.
101401	B	Numéro tiers Payant non numérique.	Nummer derdebetalende niet numeriek.
101402	B	Numéro tiers payant avec check-digit erroné.	Nummer derdebetalende met foutief controlecijfer.
101403	B	Numéro tiers payant non autorisé.	Nummer derdebetalende niet toegelaten.
101404	B	Premier chiffre de la zone différent de zéro.	Eerste cijfer van de zone verschillend van nul.
101407	B	Facturation avec numéro de groupe non autorisée.	Facturatie met groepsnummer niet toegelaten.
101420	B	Numéro tiers payant inconnu dans le fichier de l'O.A.	Nummer derdebetalende niet gekend in bestand V.I.
101421	B	Numéro de compte financier A inconnu pour ce tiers.	Financieel rekeningnummer A niet gekend voor deze derde.
101422	B	Numéro de compte financier B inconnu pour ce tiers.	Financieel rekeningnummer B niet gekend voor deze derde.
101423	B	Tiers non autorisé à effectuer le tiers payant.	Derde mag niet werken via systeem derdebetalende.
101424	B	Numéro tiers payant différent de celui du bordereau d'expédition.	Nummer derdebetalende verschillend van dat op verzendingsborderel.
101501	B	Numéro d'accréditation CIN non numérique.	Nummer accreditering NIC niet numeriek.
101503	B	Numéro d'accréditation CIN non autorisé.	Nummer accreditering NIC niet toegelaten.
101601	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
101701	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
101801	B	Contenu zone différent de zéro et ET 10 Z 22-23 <= 0202312.	Inhoud zone verschillend van nul en R 10 Z 22-23 <= 0202312.
101802	B	Code profession du tiers facturant non numérique et ET 10 Z 22-23 >= 0202401.	Beroepscode facturerende derde niet numeriek en R 10 Z 22-23 >= 0202401.
101803	B	Code profession du tiers facturant non autorisé.	Beroepscode facturerende derde niet toegelaten.
101810	B	Code profession du tiers facturant égal à zéro et ET 10 Z 22-23 ≥ 0202404 et le tiers facturant (ET 10 Z 14) est un prestataire individuel.	Beroepscode facturerende derde gelijk aan nul en R 10 Z 22-23 ≥ 0202404 en de facturerende derde (R 10 Z 14) is een individuele zorgverlener.
101821	B	Code profession du tiers facturant incompatible avec le tiers facturant dans la zone ET 10 Z 14 selon le fichier de l'O.A.	Beroepscode facturerende derde niet in overeenstemming met de facturerende derde in zone R 10 Z 14 volgens bestand V.I.
101901	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
102001	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
102101	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
102201	B	Année facturée non numérique	Gefactureerd jaar niet numeriek.
102203	B	Année facturée non autorisée	Gefactureerd jaar niet toegelaten.
102204	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
102210	B	Année facturée postérieure à la date actuelle.	Gefactureerd jaar groter dan huidige datum.
102211	B	Année facturée postérieure à la date de création (zone 25-26).	Gefactureerd jaar groter dan datum van opstelling (zone 25-26).
102220	B	Année facturée différente de celle du bordereau d'expédition	Gefactureerd jaar verschillend van dat op verzendingsborderel.
102301	B	Mois facturé non numérique	Gefactureerde maand niet numeriek.
102303	B	Mois facturé non autorisé	Gefactureerde maand niet toegelaten.
102310	B	Année - mois facturés postérieurs à la date actuelle.	Gefactureerd jaar - maand groter dan huidige datum.
102311	B	Année - mois facturés postérieurs à la date de création (zone 25-26).	Gefactureerd jaar - maand groter dan datum van opstelling (zone 25-26).
102312	B	Année - mois facturés postérieurs à la date de clôture du numéro de tiers payant	Gefactureerd jaar - maand groter dan de afsluitdatum van de nummer derdebetalende.
102313	B	Année - mois facturés antérieurs à la date de début du numéro de tiers payant	Gefactureerd jaar - maand kleiner dan de begindatum van de nummer derdebetalende.
102320	B	Mois facturé différent de celui du bordereau d’expédition	Gefactureerde maand verschillend van deze op verzendingsborderel
102401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
102501	B	Date de création non numérique ou format erroné	Datum van opstelling niet numeriek of formaat foutief.
102503	B	Date de création non autorisée	Datum van opstelling niet toegelaten.
102510	B	Date de création postérieure à la date actuelle	Datum van opstelling groter dan huidige datum.
102701	B	Contenu zone différent de zéro et ET 10 Z 22-23 < 0201407	Inhoud zone verschillend van nul en R 10 Z 22-23 < 0201407.
102702	B	Numéro BCE avec check-digit erroné et ET 10 Z 22-23 ≥ 0201501	KBO-nummer met foutief controlecijfer en R 10 Z 22-23 ≥ 0201501.
102704	B	Numéro BCE non numérique et ET 10 Z 22-23 ≥ 0201407	KBO-nummer niet numeriek en R 10 Z 22-23 ≥ 0201407.
102710	B	Numéro BCE absent et ET 10 Z 22-23 ≥ 0201501	KBO-nummer afwezig en R 10 Z 22-23 ≥ 0201501.
102711	B	Numéro BCE égal au numéro BCE fictif 0999999922 et ET 10 Z 22-23 ≥ 0202102	KBO-nummer gelijk aan het fictief KBO-nummer 0999999922 en R 10 Z 22-23 ≥ 0202102
102901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
103001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
103103	B	BIC compte financier A non autorisé	BIC financiële rekening A niet toegelaten.
103120	B	BIC compte financier A inconnu dans le fichier "TIERS" de l'O.A.	BIC financieel rekeningnummer A niet gekend in bestand "DERDEN" van de V.I.
103501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
103602	B	IBAN compte financier A avec check-digit erroné (positions 3 et 4)	IBAN financiële rekening A met foutief controlecijfer (posities 3 en 4).
103603	B	IBAN compte financier A non autorisé	IBAN financiële rekening A niet toegelaten.
103605	B	IBAN compte financier A incorrect	IBAN financiële rekening A niet correct.
103620	B	IBAN compte financier A inconnu dans le fichier "TIERS" de l'O.A.	IBAN financieel rekeningnummer A niet gekend in bestand "DERDEN" van de V.I.
104201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
104303	B	BIC compte financier B non autorisé	BIC financiële rekening B niet toegelaten.
104309	B	Contenu zone 43b différent de zéro	Inhoud zone 43b verschillend van nul.
104310	B	BIC compte financier B absent alors que le code indice de l’ET 10 Z 3 = 1 ou 3	BIC financiële rekening B afwezig terwijl indexcode in R 10 Z 3 = 1 of 3.
104312	B	BIC compte financier B présent et numéro de tiers payant différent de 0710XXXCC000 ou 0720XXXCC000	BIC financieel rekeningnummer B aanwezig en nummer derdebetalende verschillend van 0710XXXCC000 of 0720XXXCC000.
104320	B	BIC compte financier B inconnu dans le fichier "TIERS" de l'O.A.	BIC financieel rekeningnummer B niet gekend in bestand "DERDEN" van de V.I.
104401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
104501	B-	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
104502	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104503	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104505	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104510	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104511	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104512	B	Contenu zone ≠ blanco et ET 10 Z 22-23 > 0202412	Inhoud zone ≠ blanco en R 10 Z 22-23 > 0202412
104520	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104601	B-	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
104701	B-	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
104709	B	Contenu zone 47b différent de zéro	Inhoud zone 47b verschillend van nul.
104801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
104803	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104804	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104805	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
104902	B	IBAN compte financier B avec check-digit erroné (positions 3 et 4)	IBAN financiële rekening B met foutief controlecijfer (posities 3 en 4).
104903	B	IBAN compte financier B non autorisé	IBAN financiële rekening B niet toegelaten.
104905	B	IBAN compte financier B incorrect	IBAN financiële rekening B niet correct.
104910	B	IBAN compte financier B absent alors que le code indice de l’ET 10 Z 3 = 1	IBAN financiële rekening B afwezig terwijl indexcode in R 10 Z 3 = 1.
104912	B	IBAN compte financier B présent et numéro de tiers payant différent de 0710XXXCC000 ou 0720XXXCC000	IBAN financieel rekeningnummer B aanwezig en nummer derdebetalende verschillend van 0710XXXCC000 of 0720XXXCC000.
104920	B	IBAN compte financier B inconnu dans le fichier "TIERS" de l'O.A.	IBAN financieel rekeningnummer B niet gekend in bestand "DERDEN" van de V.I.
105301	B-	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
105303	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
105310	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
105311	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
105312	B	Contenu zone ≠ blanco et ET 10 Z 22-23 > 0202412	Inhoud zone ≠ blanco en R 10 Z 22-23 > 0202412
105320	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
105401	B	Contenu zone 54c différent de zéro.	Inhoud zone 54c verschillend van nul.
105409	B	Contenu zone 54b différent de zéro.	Inhoud zone 54b verschillend van nul.
105501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
105601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
105701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
105801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
105901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
109801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
109902	B	Chiffre de contrôle de l'enregistrement erroné	Controlecijfer van het record foutief.
200101	B	Type d'enregistrement non numérique	Recordtype niet numeriek.
200103	B	Type d'enregistrement non autorisé	Recordtype niet toegelaten.
200110	B	Enregistrement de type 20 non précédé par un enregistrement de type 10 ou 80	Recordtype 20 niet voorafgegaan door een recordtype 10 of 80.
200111	B	Enregistrement de type 20 non suivi par un enregistrement de type 21, 30, 40 ou 50	Recordtype 20 niet gevolgd door een recordtype 21, 30, 40 of 50.	Type d'erreur en phase test + monitoring : B
200130	F	Facture refusée - voir motif du refus dans courrier séparé	Factuur geweigerd - reden van weigering in apart schrijven.
200140	F	Facture rejetée car elle contient une ou plusieurs erreurs R-300612, R-400612 ou R-500612	Factuur verworpen omdat ze één of meerdere fouten R-300612, R-400612 of R-500612 bevat.
200150	F	L'enregistrement ou un des enregistrements de type 21 avec les données de lecture du document d'identité fait défaut.	Recordtype 21 of één van de recordtypes 21 met de leesgegevens van identiteitsdocument ontbreekt.	Type d'erreur en phase test + monitoring : E
200151	F	Erreur relative à la date de lecture (Z4/Z11) dans un des enregistrements 21 correspondant	Fout met betrekking tot datum lezing (Z4/Z11) in één van de betreffende records 21.	Type d'erreur en phase test + monitoring : E
200152	F	Autre erreur dans un des enregistrements 21 correspondant	Andere fout in één van de betreffende records 21.
200201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek.
200203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.
200210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.
200301	B	Autorisation tiers payant non numérique	Toestemming derdebetalende niet numeriek.
200303	F	Autorisation tiers payant non autorisée et ET 50 Z 5 < 20220501 pour au moins 1 enregistrement de type 50 de la facture individuelle	Toestemming derdebetalende niet toegelaten en R 50 Z 5 < 20220501 voor minstens 1 record 50 van de individuele factuur.
200311	F	Contenu zone différent de zéro et ET 50 Z 5 ≥ 20220501 pour tous les enregistrements de type 50 de la facture individuelle	Inhoud zone verschillend van nul en R 50 Z 5 ≥ 20220501 voor alle records 50 van de individuele factuur.
200401	B	Heure d'admission non numérique	Uur van opname niet numeriek.
200403	F	Heure d'admission non autorisée	Uur van opname niet toegelaten.
200404	B	Trois premiers chiffres de la zone différents de zéro	Eerste drie cijfers van de zone verschillend van nul.
200410	F	Heure d'admission absente et type de facture (ET 20 Z 10) = 1 (et il ne s'agit pas d'un patient hospitalisé qui séjourne ailleurs), 4 ou 5 (et il s'agit d'un forfait séjour/rééducation)	Uur van opname afwezig en type factuur (R 20 Z 10) = 1 (en het gaat niet om een gehospitaliseerde patiënt die elders verblijft), 4 of 5 (en het gaat om een forfait voor verblijf/revalidatie).
200411	F	Heure d'admission présente et type de facture (ET 20 Z 10) = 3, 6, 7 ou 9	Uur van opname aanwezig en type factuur (R 20 Z 10) = 3, 6, 7 of 9.
200412	F	Heure d'admission présente alors que date d'admission absente	Uur van opname aanwezig terwijl datum van opname afwezig.
200420	F	Heure d'admission différente de celle mentionnée dans le message Carenet 721xxx (ou doc 721bis)	Uur van opname verschillend van dit vermeld op het Carenet bericht 721xxx (of doc 721bis).
200501	B	Date d'admission non numérique ou format erroné	Datum van opname niet numeriek of formaat foutief.
200503	F	Date d'admission non autorisée	Datum van opname niet toegelaten.
200510	F	Date d'admission absente et type de facture (ET 20 Z 10) = 1, 4 (et forfait séjour) ou 5 (et forfait rééducation)	Datum van opname afwezig en type factuur (R 20 Z 10) = 1, 4 (en verblijfsforfait) of 5 (en revalidatieforfait).
200511	F	Date d'admission présente et type de facture (ET 20 Z 10) = 3, 6, 7 ou 9	Datum van opname aanwezig en type factuur (R 20 Z 10) = 3, 6, 7 of 9.
200520	F	Date d'admission différente de celle du message Carenet 721xxx (ou doc 721bis ) ou admission inconnue à cette date	Datum van opname verschillend van die van het Carenet bericht 721xxx (of doc 721bis) of opname niet gekend op deze datum.
200521	F	En cas de rééducation, date de début de l’accord précède de plus de 30 jours la date de demande de l’accord	In geval van revalidatie, begindatum akkoord meer dan 30 dagen voorafgaand aan datum aanvraag akkoord.
200522	F	Admission refusée par le médecin-conseil pour des raisons médicales	Opname om medische redenen geweigerd door de adviserend geneesheer.
200601	B	Date de sortie non numérique ou format erroné	Datum van ontslag niet numeriek of formaat foutief.
200603	F	Date de sortie non autorisée	Datum van ontslag niet toegelaten.
200610	F	Date de sortie antérieure à la date d'admission (ET 20 Z 5)	Datum van ontslag kleiner dan datum van opname (R 20 Z 5).
200611	F	Date de sortie présente et type de facture = 3, 6, 7 ou 9	Datum van ontslag aanwezig en type factuur = 3, 6, 7 of 9.
200620	F	Date de sortie différente de celle du message Carenet 727xxx (ou doc 727) ou sortie inconnue à cette date	Datum van ontslag verschillend van die op het Carenet bericht 727xxx (of doc 727) of ontslag niet gekend op deze datum.
200621	F	En cas de rééducation, date de sortie antérieure à la date d'accord	In geval van revalidatie, datum van ontslag kleiner dan datum akkoord.
200701	B	Numéro mutualité d'affiliation non numérique	Nummer ziekenfonds van aansluiting niet numeriek.
200703	F	Numéro mutualité d'affiliation non autorisé	Nummer ziekenfonds van aansluiting niet toegelaten.
200710	F	Numéro mutualité d'affiliation incompatible avec numéro mutualité de destination (ET 20 Z 18) et cela ne concerne pas les factures destinées aux unions nationales. Ce code erreur n'est pas d'application pour les unions nationales 2, 4 et 5.	Nummer ziekenfonds van aansluiting niet in overeenstemming met nummer ziekenfonds van bestemming (R 20 Z 18) en het betreft geen facturen bestemd voor de landsbonden. De foutcode is niet van toepassing voor landsbonden 2, 4 en 5.
200711	F	Numéro mutualité d'affiliation incompatible avec numéro mutualité de destination (ET 20 Z 18) mais cela concerne les factures destinées aux unions nationales.	Nummer ziekenfonds van aansluiting in overeenstemming met nummer ziekenfonds van bestemming (R 20 Z 18) maar het betreft facturen bestemd voor de landsbond.
200742	F	Bénéficiaire non connu à la mutualité d'affiliation	Rechthebbende niet gekend in ziekenfonds van aansluiting.
200801	B	Numéro d'identification du bénéficiaire non numérique	Identificatienummer rechthebbende niet numeriek.
200802	F	Numéro d'identification du bénéficiaire avec check-digit erroné	Identificatienummer rechthebbende met foutief controlecijfer.
200803	F	Numéro d'identification du bénéficiaire non autorisé	Identificatienummer rechthebbende niet toegelaten.
200810	F	Numéro d'identification du bénéficiaire absent	Identificatienummer rechthebbende afwezig.
200812	F	Numéro d'identification du bénéficiaire varie dans les différents enregistrements de cette facture (ET 30, 40, 50, 51 ou 80)	Identificatienummer rechthebbende niet identiek in alle volgende records van deze factuur (R 30, 40, 50, 51 of 80).
200813	F	Numéro d'identification du bénéficiaire = numéro d’inscription à la sécurité sociale et ET 20 et 80 Z 32 ≠ 1.	Identificatienummer rechthebbende = inschrijvingsnummer bij de Sociale Zekerheid en Z 32 R 20 en R 80 ≠ 1.
200814	F	Numéro d'identification du bénéficiaire = numéro d'affiliation à l'OA et ET 20 et 80 Z 32 ≠ 0.	Identificatienummer rechthebbende = aansluitingsnummer bij de VI en Z 32 R 20 en R 80 ≠ 0.
200820	F	Bénéficiaire non connu dans le fichier de l'O.A.	Rechthebbende niet gekend in bestand V.I.
200822	F	Bénéficiaire non affilié à la maison médicale à la date du forfait facturé	Rechthebbende niet aangesloten bij het medische huis op datum van het gefactureerd forfait.
200840	E	Bénéficiaire non en règle (gros risques et/ou petits risques) pour la période facturée	Rechthebbende niet in regel (grote risico's en/of kleine risico's) voor de gefactureerde periode.
200841	E	Bénéficiaire non en règle (petits risques) pour la période facturée	Rechthebbende niet in regel (kleine risico's) voor de gefactureerde periode.
200844	F	Numéro d'identification du bénéficiaire incompatible avec la facture récapitulative	Identificatienummer rechthebbende niet in overeenstemming met verzamelfactuur.
200861	E	Bénéficiaire sanctionné	Rechthebbende gesanctioneerd.
200901	B	Code sexe bénéficiaire non numérique	Code geslacht rechthebbende niet numeriek.
200903	F	Code sexe bénéficiaire non autorisé	Code geslacht rechthebbende niet toegelaten.
200921	F	Code sexe bénéficiaire inconnu pour ce bénéficiaire (ET 20 Z 8)	Code geslacht rechthebbende niet gekend voor de rechthebbende (R 20 Z 8).
201001	B	Type de facture non numérique	Type factuur niet numeriek.
201003	F	Type de facture non autorisé	Type factuur niet toegelaten.
201011	B	Type de facture incompatible avec la mutualité de destination	Type factuur niet in overeenstemming met ziekenfonds van bestemming.
201020	F	Type de facture incompatible avec le dossier administratif de l'O.A.	Type factuur niet in overeenstemming met administratief dossier V.I.
201101	B	Type de facturation non numérique	Type facturering niet numeriek.
201103	F	Type de facturation non autorisé	Type facturering niet toegelaten.
201110	F	Type de facturation ≠ 1, 3 ou 4 et ET 10 Z 13 = 030	Type facturering ≠ 1, 3 ou 4 en R 10 Z 13 = 030.
201111	F	Type de facturation = 7 et aucune facture avec type de facturation = 6 reçue au préalable pour ce séjour soins à basse variabilité	Type facturering = 7 en geen factuur met type facturering = 6 op voorhand ontvangen voor dit verblijf laagvariabele zorg.
201140	F	Il s'agit d'une note de crédit et tous les enregistrements ne sont pas négatifs	Het gaat om een kredietnota en niet alle records zijn negatief.
201201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
201301	B	Service mentionné sur le document 721 bis, non numérique	Dienst, vermeld op document 721 bis, niet numeriek.
201303	F	Service mentionné sur le document 721 bis, non autorisé	Dienst, vermeld op document 721 bis, niet toegelaten.
201304	B	Dernier chiffre de la zone différent de zéro (exception : 002)	Laatste cijfer van de zone verschillend van nul (uitzondering : 002).
201311	F	Service mentionné sur le document 721 bis, incompatible avec la mutualité de destination (ET 20 Z 18)	Dienst, vermeld op document 721 bis, niet in overeenstemming met ziekenfonds van bestemming (R 20 Z 18).
201312	F	Service mentionné sur le document 721 bis, incompatible avec le type de facture (ET 20 Z 10)	Dienst, vermeld op document 721 bis, niet in overeenstemming met type factuur (R 20 Z 10).
201320	F	Service mentionné sur le document 721 bis, n'existe pas pour l'établissement dont le numéro est repris dans l'ET 20 Z 15	Dienst, vermeld op document 721 bis, niet gekend voor de inrichting waarvan het nummer opgenomen is in R 20 Z 15.
201321	F	Service différent de celui mentionné dans le message Carenet 721xxx (ou doc 721bis)	Dienst verschillend van die vermeld op het Carenet bericht 721xxx (of doc 721bis).
201401	B	Numéro de l'établissement qui facture non numérique	Nummer facturerende inrichting niet numeriek.
201402	F	Numéro de l'établissement qui facture avec check-digit erroné	Nummer facturerende inrichting met foutief controlecijfer.
201403	F	Numéro de l'établissement qui facture non autorisé	Nummer facturerende inrichting niet toegelaten.
201404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
201410	F	Type de facture = 1 et numéro établissement qui facture différent du numéro établissement de séjour (ET 20 Z 15) et il y a des enregistrements avec des journées d'entretien	Type factuur = 1 en nummer facturerende inrichting verschillend van nummer inrichting van verblijf (R 20 Z 15) en er zijn records met ligdagen aanwezig.
201412	F	Numéro de l'établissement qui facture (ET 20 Z 14) différent du numéro tiers payant (ET 10 Z 14)	Nummer facturerende inrichting (R 20 Z 14) verschillend van nummer derdebetalende (R 10 Z 14).
201413	F	Numéro de l'établissement qui facture incompatible avec la mutualité de destination	Nummer facturerende inrichting niet in overeenstemming met ziekenfonds van bestemming.
201420	F	Numéro de l'établissement qui facture inconnu dans le fichier de l'O.A.	Nummer facturerende inrichting niet gekend in bestand V.I.
201441	F	Numéro de l'établissement qui facture incompatible avec le type de facture	Nummer facturerende inrichting niet in overeenstemming met type factuur.
201501	B	Numéro de l'établissement de séjour non numérique	Nummer inrichting van verblijf niet numeriek.
201502	F	Numéro de l'établissement de séjour avec check-digit erroné	Nummer inrichting van verblijf met foutief controlecijfer.
201503	F	Numéro de l'établissement de séjour non autorisé	Nummer inrichting van verblijf niet toegelaten.
201504	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
201510	F	Numéro de l'établissement de séjour absent alors que le type de facture (ET 20 Z 10) = 1, 4, 5 ou 6	Nummer inrichting van verblijf afwezig terwijl type factuur (R 20 Z 10) = 1, 4, 5 of 6.
201511	F	Numéro de l'établissement de séjour présent alors que le type de facture (ET 20 Z 10) = 3, 7 ou 9	Nummer inrichting van verblijf aanwezig terwijl type factuur (R 20 Z 10) = 3, 7 of 9.
201520	F	Numéro de l'établissement de séjour inconnu dans le fichier de l'O.A.	Nummer inrichting van verblijf niet gekend in bestand V.I.
201521	F	Numéro de l'établissement de séjour incompatible avec le message Carenet 721xxx (ou doc 721bis)	Nummer inrichting van verblijf niet in overeenstemming met het Carenet bericht 721xxx (of doc 721bis).
201541	F	Numéro de l'établissement de séjour incompatible avec le type de facture	Nummer inrichting van verblijf niet in overeenstemming met type factuur.
201601	B	Code levée délai de prescription non numérique	Code stuiten verjaringstermijn niet numeriek.
201603	F	Code levée délai de prescription non autorisé	Code stuiten verjaringstermijn niet toegelaten.
201620	F	Lettre recommandée non reçue à la mutualité	Aangetekend schrijven niet in bezit van het ziekenfonds.
201701	B	Causes du traitement non numériques	Reden behandeling niet numeriek.
201703	F	Causes du traitement non autorisées	Reden behandeling niet toegelaten.
201704	B	Deux premiers chiffres de la zone différents de zéro	Eerste twee cijfers van de zone verschillend van nul.
201721	F	Causes du traitement incompatibles avec celles mentionnées sur le message Carenet 721xxx (ou doc d'admission)	Reden behandeling niet in overeenstemming met die vermeld op het Carenet bericht 721xxx (of doc van opname).
201801	B	Numéro de mutualité de destination non numérique	Nummer ziekenfonds van bestemming niet numeriek.
201803	B	Numéro de mutualité de destination non autorisé	Nummer ziekenfonds van bestemming niet toegelaten.
201810	F	Numéro de mutualité de destination incompatible avec la mutualité d'affiliation. Ce code erreur n'est pas d'application pour les unions nationales 2, 4 et 5	Nummer ziekenfonds van bestemming niet in overeenstemming met nummer ziekenfonds van aansluiting. Deze foutcode is niet van toepassing voor landsbonden 2, 4 en 5.
201812	B	Numéro de mutualité de destination inférieur au numéro mutualité précédent	Nummer ziekenfonds van bestemming kleiner dan vorig nummer ziekenfonds.
201901	B	Numéro d'admission non numérique	Nummer opname niet numeriek.
201903	F	Numéro d'admission non autorisé	Nummer opname niet toegelaten.
201910	F	Numéro d'admission absent et type de facture = 1 et zone 14 = zone 15	Nummer opname afwezig en type factuur = 1 en zone 14 = zone 15.
202001	B	Date de l'accord traitement de rééducation non numérique ou format erroné	Datum akkoord revalidatiebehandeling niet numeriek of formaat foutief.
202003	F	Date de l'accord traitement de rééducation non autorisée	Datum akkoord revalidatiebehandeling niet toegelaten.
202010	F	Date de l'accord traitement de rééducation absente et type de facture = 5 ou 6	Datum akkoord revalidatiebehandeling afwezig en type factuur = 5 of 6.
202011	F	Date de l'accord traitement de rééducation présente et type de facture = 1, 3, 4, 7 ou 9	Datum akkoord revalidatiebehandeling aanwezig en type factuur = 1, 3, 4, 7 of 9.
202020	S	Accord inconnu ou date d'accord incorrecte	Akkoord niet gekend of datum akkoord niet correct.
202201	B	Heure de sortie non numérique	Uur van ontslag niet numeriek.
202203	F	Heure de sortie non autorisée	Uur van ontslag niet toegelaten.
202204	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
202210	F	Heure de sortie absente alors que date de sortie présente	Uur van ontslag afwezig terwijl datum van ontslag aanwezig.
202211	F	Heure de sortie présente et type de facture = 3, 6, 7 ou 9	Uur van ontslag aanwezig en type factuur = 3, 6, 7 of 9.
202212	F	Heure de sortie présente alors que date de sortie absente	Uur van ontslag aanwezig terwijl datum van ontslag afwezig.
202221	F	Heure de sortie différente de celle mentionnée dans message Carenet 727xxx (ou doc 727)	Uur van ontslag verschillend van dit vermeld op het Carenet bericht 727xxx (of doc 727).
202222	F	Hospitalisation avec admission avant minuit et sortie le lendemain avant 8h et pas de décès	Hospitalisatie met opname voor middernacht en ontslag de dag hierop volgend voor 8u en geen overlijden.
202301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
202401	B	Numéro de facture individuelle non numérique	Nummer individuele factuur niet numeriek.
202403	B	Numéro de facture individuelle non autorisé	Nummer individuele factuur niet toegelaten.
202420	B	Le numéro de facture individuelle doit être unique	Nummer individuele factuur moet uniek zijn.
202430	F	Facture renvoyée à la demande de l’établissement	Factuur teruggezonden op aanvraag van de instelling.
202431	F	Facture à charge d’une assurance «accident du travail»	Factuur ten laste van een verzekering voor arbeidsongeval.
202432	F	Facture à charge d’une assurance privée.	Factuur ten laste van een privé verzekering.
202433	F	Facture avec données d’identification du patient supposées erronées.	Factuur met vermoeden van foutieve identificatiegegevens van de patiënt.
202434	F	Facture à ne pas réintroduire car traitée manuellement par la mutualité	Factuur niet herin te dienen want manueel verwerkt door het ziekenfonds.
202601	B	Application de la franchise sociale non numérique	Toepassing sociale franchise niet numeriek.
202603	F	Application de la franchise sociale non autorisée	Toepassing sociale franchise niet toegelaten.
202701	B	CT1 - CT2 non numérique	C.G.1 - C.G.2 niet numeriek.
202703	F	CT1 - CT2 non autorisé	C.G.1 - C.G.2 niet toegelaten
202704	B	Quatre premiers chiffres de la zone différents de zéro	Eerste vier cijfers van de zone verschillend van nul.
202710	F	Combinaison CT1 - CT2 non autorisée	Combinatie C.G.1 - C.G.2 niet toegelaten.
202720	F	CT1 - CT2 incompatible avec l’engagement de paiement ou le message Carenet 721900	C.G.1 - C.G.2 niet in overeenstemming met betalingsverbintenis of het Carenet bericht 721900.
202722	F	CT1 - CT2 différent du CT1 - CT2 dans le fichier des membres (Conventions Internationales)	C.G.1 - C.G.2 verschillend van C.G.1 - C.G.2 in het ledenbestand (Internationale Verdragen).
202730	F	CT1 - CT2 (non Conventions Internationales) pour lequel un numéro NISS (ET 20 Z 8a-8b) est exigé	C.G.1 - C.G.2 (geen Internationale Verdragen) waarvoor een INSZ - nummer (R 20 Z 8a-8b) is vereist.
202756	F	Facture à scinder suite à la modification relative aux conventions internationales	Te splitsen factuur, gevolg van de wijziging met betrekking tot de internationale verdragen.
202760	E	CT1 - CT2 correspond aux données de référence de la carte SIS mais pas au CT1 - CT2 du fichier de l'O.A.	C.G.1 - C.G.2 niet in overeenstemming met C.G.1 - C.G.2 in bestand V.I., maar wel in overeenstemming met gegevens van de SIS -kaart.
202761	E	CT1 - CT2 correspondent aux codes de la carte SIS mais pas à ceux du fichier des membres - Diminution de droit.	C.G.1 - C.G.2 komen overeen met de codes van de SIS-kaart, maar niet met deze van het ledenbestand - Vermindering van recht.
202762	E	CT1 - CT2 correspondent aux codes de la carte SIS mais pas à ceux du fichier des membres - Augmentation de droit.	C.G.1 - C.G.2 komen overeen met de codes van de SIS-kaart, maar niet met deze van het ledenbestand - Verhoging van recht.
202901	B	Numéro de la facture précédente non numérique	Nummer vorige factuur niet numeriek.
202903	F	Numéro de la facture précédente non autorisé	Nummer vorige factuur niet toegelaten.
202910	F	Numéro de facture précédente absent et l'ET 20 Z 11 ≠ 0, 6	Nummer vorige factuur afwezig en R 20 Z 11 ≠ 0, 6.
202911	F	Numéro de facture précédente présent et type de facturation ≠ 1, 2, 3, 4, 5 ou 7	Nummer vorige factuur aanwezig en type facturering ≠ 1, 2, 3, 4, 5 of 7.
202920	F	Numéro de facture précédente inconnu dans le fichier de l'O.A.	Nummer vorige factuur niet gekend in bestand V.I.
202921	F	Numéro de facture précédente incompatible avec le numéro d'envoi précédent (ET 20 Z 34-35-36) et année et mois précédents facturés (ET 20 Z 41)	Nummer vorige factuur niet in overeenstemming met nummer vorige zending (R 20 Z 34-35-36) en vorig gefactureerd jaar en maand (R 20 Z 41).
202924	F	Numéro de facture précédente incompatible avec la mutualité de destination précédente	Nummer vorige factuur niet in overeenstemming met vorig ziekenfonds van bestemming.
203201	B	Flag identification bénéficiaire non numérique	Flag identificatie rechthebbende niet numeriek.
203203	F	Flag identification bénéficiaire non autorisé (≠ 0 ou 1)	Flag identificatie rechthebbende niet toegelaten (≠ 0 of 1).
203210	F	Flag identification bénéficiaire (= 0) plus autorisé, sauf les nouveaux-nés et Conventions Internationales et ET 10 Z 22-23 > 0200607.	Flag identificatie rechthebbende (= 0) niet meer toegelaten, behalve pasgeborenen en Internationale Verdragen en R 10 Z 22-23 > 0200607.
203301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
203401	B	Numéro d'envoi précédent non numérique	Nummer vorige zending niet numeriek.
203403	F	Numéro d'envoi précédent non autorisé	Nummer vorige zending niet toegelaten.
203410	F	Numéro d'envoi précédent absent et l'ET 20 Z 11 ≠ 0, 6	Nummer vorige zending afwezig en R 20 Z 11 ≠ 0, 6.
203411	F	Numéro d'envoi précédent présent et type de facturation ≠ 1, 2, 3, 4, 5 ou 7	Nummer vorige zending aanwezig en type facturering ≠ 1, 2, 3, 4, 5 of 7.
203420	F	Numéro d'envoi précédent inconnu dans le fichier de l'O.A.	Nummer vorige zending niet gekend in bestand V.I.
203424	F	Numéro d'envoi précédent incompatible avec la mutualité de destination précédente	Nummer vorige zending niet in overeenstemming met vorig ziekenfonds van bestemming.
203701	B	Numéro mutualité de facturation précédente non numérique	Nummer ziekenfonds vorige facturering niet numeriek.
203703	F	Numéro mutualité de facturation précédente non autorisée	Nummer ziekenfonds vorige facturering niet toegelaten.
203710	F	Numéro mutualité facturation précédente absent et l'ET 20 Z 11 ≠ 0, 6	Nummer ziekenfonds vorige facturering afwezig en R 20 Z 11 ≠ 0, 6.
203711	F	Numéro mutualité facturation précédente présent et type de facturation ≠ 1, 2, 3, 4, 5 ou 7	Nummer ziekenfonds vorige facturering aanwezig en type facturering ≠ 1, 2, 3, 4, 5 of 7.
203803	F	Référence mutualité numéro de compte financier A non autorisée	Referentie ziekenfonds financieel rekeningnummer A niet toegelaten.
203811	F	Référence mutualité numéro de compte financier A présente et type de facturat. ≠ 1	Referentie ziekenfonds financieel rekeningnr. A aanwezig en type facturering ≠ 1.
203820	F	Référence mutualité numéro de compte financier A inconnue dans le fichier de l'O.A.	Referentie ziekenfonds financieel rekeningnummer A niet gekend in bestand V.I.
203821	F	Référence mutualité numéro de compte financier A incompatible avec le numéro d'envoi précédent et année et mois précédents facturés (ET 20 Z 41)	Referentie ziekenfonds financieel rekeningnummer A niet in overeenstemming met nummer vorige zending en vorig gefactureerd jaar en maand (R 20 Z 41).
203822	F	Référence mutualité numéro de compte financier A incompatible avec le numéro de facture précédente	Referentie ziekenfonds financieel rekeningnummer A niet in overeenstemming met nummer vorige factuur.
203824	F	Référence mutualité numéro de compte financier A incompatible avec la mutualité de destination précédente	Referentie ziekenfonds financieel rekeningnummer A niet in overeenstemming met vorig ziekenfonds van bestemming.
204001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
204101	B	Année et mois précédents facturés non numériques	Vorig gefactureerd jaar en maand niet numeriek.
204103	F	Année et mois précédents facturés non autorisés	Vorig gefactureerd jaar en maand niet toegelaten.
204110	F	Année et mois précédents facturés postérieurs à la date actuelle	Vorig gefactureerd jaar en maand groter dan huidige datum.
204111	F	Année et mois précédents facturés postérieurs à l'année et mois facturés (ET 10 Z 22-23)	Vorig gefactureerd jaar en maand groter dan gefactureerd jaar en maand (R 10 Z 22-23).
204112	F	Année et mois précédents facturés absents et l'ET 20 Z 11 ≠ 0, 6	Vorig gefactureerd jaar en maand afwezig en R 20 Z 11 ≠ 0, 6.
204113	F	Année et mois précédents facturés présents et type de facturation ≠ 1, 2, 3, 4, 5 ou 7	Vorig gefactureerd jaar en maand aanwezig en type facturering ≠ 1, 2, 3, 4, 5 of 7.
204120	F	Année et mois précédents facturés inconnus dans le fichier de l'O.A.	Vorig gefactureerd jaar en maand niet gekend in bestand V.I.
204203	F-	Données de référence carte SIS non autorisées	Referentiegegevens SIS-kaart niet toegelaten.
204209	B	Parties N, V et A des données de référence réseau non numériques.	Delen N, V en A van referentiegegevens netwerk niet numeriek.
204217	F	Données de référence reseau différent de zéro et enregistrement de type 51 présent.	Referentiegegevens netwerk verschillend van nul en recordtype 51 aanwezig.
204220	F-	Données certificat carte SIS inconnues dans le fichier de l'O.A.	Certificaatgegevens SIS-kaart niet gekend in bestand V.I.
204221	F-	Données numéro de carte SIS inconnues dans le fichier de l'O.A.	Gegevens nummer SIS-kaart niet gekend in bestand V.I.
204222	F-	Données numéro version carte SIS inconnues dans le fichier de l'O.A.	Gegevens nummer versie SIS-kaart niet gekend in bestand V.I.
204223	F-	Données de référence carte SIS périmées et la période de tolérance est expirée	Referentiegegevens SIS-kaart verouderd en toegelaten periode afgelopen.
204224	F-	Les 4 dernières positions de la zone sont différentes de 1000, alors qu'il y a utilisation d'une attestation remplaçant la carte d'identité sociale	De 4 laatste posities van de zone zijn verschillend van 1000 en bovendien wordt een attest gebruikt dat de sociale identiteitskaart vervangt.
204225	F	Numéro d'agrément de la consultation du réseau incorrect	Erkenningsnummer netwerkconsultatie niet correct.
204226	F	Numéro d'agrément de la consultation du réseau périmé	Erkenningsnummer netwerkconsultatie verstreken.
204231	S-	Format erroné	Formaat foutief.
204234	S-	Données carte SIS périmées	Gegevens SIS-kaart verstreken.
204321	E-	Usage erroné de la carte SIS	Foutief gebruik van de SIS-kaart.
204330	S-	Pas de référence carte SIS	Geen referentiegegevens SIS-kaart.
204331	S-	Format erroné	Formaat foutief.
204332	S-	Numéro de carte et numéro version inconnus dans le fichier de l'OA	Kaartnummer en versienummer niet gekend in bestand V.I.
204333	F-	Données carte SIS incompatibles avec le numéro d'identification mentionné dans la zone 8	SIS-kaartgegevens stemmen niet overeen met identificatienummer vermeld in zone 8.
204335	S-	Date de prestation incompatible avec la (les) période(s) d'assurabilité de la carte SIS	Prestatiedatum niet in overeenstemming met verzekerbaarheidsperiode(s) van SIS-kaart.
204336	S-	CT1/CT2 incompatible avec ceux de la carte SIS	CR 1/CR 2 niet in overeenstemming met deze van de SIS-kaart.
204431	S-	Format erroné	Formaat foutief.
204531	S-	Format erroné	Formaat foutief.
204532	S-	Code attestation de remplacement incompatible avec le certificat de lecture	Code vervangingsattest niet in overeenstemming met certificaat van lezing.
204533	F	Partie A de la zone 42-45 différente de 0, 1 ou 2	Deel A van de zone 42-45 verschillend van 0, 1 of 2.
204601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
204701	F	Contenu zone différent de zéro et ET 10 Z 22-23 < 0201301	Inhoud zone verschillend van nul en R 10 Z 22-23 < 0201301.
204703	F	Date de facturation non autorisée	Datum van facturering niet toegelaten.
204708	F	Date de facturation absente et ET 10 Z 22-23 ≥ 0201303 et ET 20 Z 14 = hôpital ou centre de rééducation	Datum van facturering afwezig en R 10 Z 22-23 ≥ 0201303 en R 20 Z 14 = ziekenhuis of revalidatiecentrum.
204709	B	Date de facturation non numérique ou format erroné et ET 10 Z 22-23 ≥ 0201301	Datum van facturering niet numeriek of formaat foutief en R 10 Z 22-23 ≥ 0201301.
204710	F	Date de facturation postérieure à la date actuelle	Datum van facturering groter dan huidige datum.
204801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
204903	F	Référence mutualité numéro de compte financier B non autorisée	Referentie ziekenfonds financieel rekeningnummer B niet toegelaten.
204910	F	Référence mutualité numéro de compte fin. B absente et type de facturation = 1	Referentie ziekenfonds financieel rekeningnummer B afwezig en type facturering = 1.
204911	F	Référence mutualité numéro de compte fin. B présente et type de facturation ≠ 1	Referentie ziekenfonds financieel rekeningnummer B aanwezig en type facturering ≠ 1.
204920	F	Référence mutualité numéro de compte fin. B inconnue dans le fichier de l'O.A.	Referentie ziekenfonds financieel rekeningnummer B niet gekend in bestand V.I.
204921	F	Référence mutualité numéro de compte financier B incompatible avec le numéro d'envoi précédent et année et mois précédents facturés (ET 20 Z 41)	Referentie ziekenfonds financieel rekeningnummer B niet in overeenstemming met nummer vorige zending en vorig gefactureerd jaar en maand (R 20 Z 41).
204922	F	Référence mutualité numéro de compte financier B incompatible avec le numéro de la facture précédente	Referentie ziekenfonds financieel rekeningnummer B niet in overeenstemming met nummer vorige factuur.
204924	F	Référence mutualité numéro de compte financier B incompatible avec la mutualité de destination précédente	Referentie ziekenfonds financieel rekeningnummer B niet in overeenstemming met vorig ziekenfonds van bestemming.
205201	B	Numéro d'admission de la mère non numérique	Opnamenummer van de moeder niet numeriek
205210	F	Numéro d’admission de la mère fait défaut et il s’agit d’une facture pour un nouveau-né qui a seulement séjourné en service 170 et/ou 180.	Opnamenummer van de moeder afwezig en het gaat om een factuur voor een pasgeborene die enkel in dienst 170 en/of 180 verbleven heeft.
205301	B	Date début période assurabilité non numérique ou format erroné	Begindatum periode verzekerbaarheid niet numeriek of formaat foutief.
205303	F	Date début période assurabilité non autorisée.	Begindatum periode verzekerbaarheid niet toegelaten.
205311	F	Date début période assurabilité présente et partie A de la zone 42-45 différente de 2	Begindatum periode verzekerbaarheid aanwezig en deel A van de zone 42-45 verschillend van 2.
205317	F	Date début période assurabilité différent de zéro et enregistrement de type 51 présent.	Begindatum periode verzekerbaarheid verschillend van nul en recordtype 51 aanwezig.
205401	B	Date fin période assurabilité non numérique ou format erroné	Einddatum periode verzekerbaarheid niet numeriek of formaat foutief.
205403	F	Date fin période assurabilité non autorisée	Einddatum periode verzekerbaarheid niet toegelaten
205411	F	Date fin période assurabilité présente et partie A de la zone 42-45 différente de 2	Einddatum periode verzekerbaarheid aanwezig en deel A van de zone 42-45 verschillend van 2.
205417	F	Date fin période assurabilité différent de zéro et enregistrement de type 51 présent.	Einddatum periode verzekerbaarheid verschillend van nul en recordtype 51 aanwezig.
205501	B	Date communication information non numérique ou format erroné	Datum mededeling informatie niet numeriek of formaat foutief.
205503	F	Date communication information non autorisée	Datum mededeling informatie niet toegelaten
205511	F	Date communication information présente et partie A de la zone 42-45 différente de 2	Datum mededeling informatie aanwezig en deel A van de zone 42-45 verschillend van 2.
205517	F	Date communication information différent de zéro et enregistrement de type 51 présent.	Datum mededeling informatie verschillend van nul en recordtype 51 aanwezig.
205601	B	MAF année en cours non numérique	MAF lopend jaar niet numeriek
205603	F	MAF année en cours non autorisée	MAF lopend jaar niet toegelaten
205611	F	MAF année en cours présente et partie A de la zone 42-45 différente de 2	MAF lopend jaar aanwezig en deel A van de zone 42-45 verschillend van 2.
205617	F	MAF année en cours différent de zéro et enregistrement de type 51 présent.	MAF lopend jaar verschillend van nul en recordtype 51 aanwezig.
205701	B	MAF année en cours - 1 non numérique	MAF lopend jaar - 1 niet numeriek
205703	F	MAF année en cours - 1 non autorisée	MAF lopend jaar - 1 niet toegelaten
205711	F	MAF année en cours - 1 présente et partie A de la zone 42-45 différente de 2	MAF lopend jaar - 1 aanwezig en deel A van de zone 42-45 verschillend van 2.
205717	F	MAF année en cours - 1 différent de zéro et enregistrement de type 51 présent.	MAF lopend jaar - 1 verschillend van nul en recordtype 51 aanwezig.
205801	B	MAF année en cours - 2 non numérique	MAF lopend jaar - 2 niet numeriek
205803	F	MAF année en cours - 2 non autorisée	MAF lopend jaar - 2 niet toegelaten
205811	F	MAF année en cours - 2 présente et partie A de la zone 42-45 différente de 2	MAF lopend jaar - 2 aanwezig en deel A van de zone 42-45 verschillend van 2.
205817	F	MAF année en cours - 2 différent de zéro et enregistrement de type 51 présent.	MAF lopend jaar - 2 verschillend van nul en recordtype 51 aanwezig.
205901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
209801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
209902	B	Chiffre de contrôle de l'enregistrement erroné	Controlecijfer van het record foutief.
210110	B	Enregistrement de type 21 non précédé par un enregistrement de type 20 ou 21	Recordtype 21 niet voorafgegaan door een recordtype 20 of 21.	Type d'erreur en phase test + monitoring : B
210111	B	Enregistrement de type 21 non suivi par un enregistrement de type 21, 30, 40 ou 50	Recordtype 21 niet gevolgd door een recordtype 21, 30, 40 of 50.	Type d'erreur en phase test + monitoring : B
210117	F	Combinaison ET 21 Z 5, 6, 7 et 8 non autorisée.	Combinatie R 21 Z 5, 6, 7 en 8 niet toegelaten.	Type d'erreur en phase test + monitoring : E
210119	F	Enregistrement rejeté suite à une erreur dans un autre enregistrement faisant partie du bloc	Record verworpen om reden van fout in andere record die deel uitmaakt van dit geheel.	Type d'erreur en phase test + monitoring : E
210201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek	Type d'erreur en phase test + monitoring : B
210203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.	Type d'erreur en phase test + monitoring : B
210210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.	Type d'erreur en phase test + monitoring : B
210301	B	Heure de lecture document identité électronique non numérique ou format erroné	Uur van lezing van het elektronisch identiteitdocument niet numeriek of formaat foutief.	Type d'erreur en phase test + monitoring : B
210304	F	Heure de lecture document identité électronique est égale à 0	Uur van lezing van het elektronisch identiteitsdocument is gelijk aan 0.	Type d'erreur en phase test + monitoring : E
210401	B	Date de prestation ou date d’admission à laquelle la lecture se rapporte non numérique ou format erroné	Prestatiedatum of opnamedatum waarop lezing betrekking heeft niet numeriek of formaat foutief.	Type d'erreur en phase test + monitoring : B
210404	F	Date de prestation ou date d’admission à laquelle la lecture se rapporte est égale à 0	Prestatiedatum of opnamedatum waarop lezing betrekking heeft is gelijk aan 0.	Type d'erreur en phase test + monitoring : E
210503	F	Type de saisie du document identité électronique non autorisé.	Type van lezing elektronisch identiteitsdocument niet toegelaten.	Type d'erreur en phase test + monitoring : E
210504	F	Type de saisie document identité électronique fait défaut.	Type van lezing elektronisch identiteitsdocument ontbreekt.	Type d'erreur en phase test + monitoring : E
210510	F	Type de saisie incompatible avec le type de support	Type van lezing niet in overeenstemming met het type drager.	Type d'erreur en phase test + monitoring : E
210603	F	Type de support document identité électronique non autorisé	Type drager van elektronisch identiteitsdocument niet toegelaten.	Type d'erreur en phase test + monitoring : E
210604	F	Type de support document identité électronique fait défaut	Type drager van elektronisch identiteitsdocument ontbreekt.	Type d'erreur en phase test + monitoring : E
210701	B	Raison utilisation vignette non numérique	Reden gebruik vignet niet numeriek.	Type d'erreur en phase test + monitoring : B
210703	F	Raison utilisation vignette non autorisée	Reden gebruik vignet niet toegelaten.	Type d'erreur en phase test + monitoring : E
210704	F	Raison utilisation vignette est égale à 0 et ET 21 Z 6 = 4	Reden gebruik vignet is gelijk aan 0 en R 21 Z 6 = 4.	Type d'erreur en phase test + monitoring : E
210710	F	Raison utilisation vignette incompatible avec le type de support	Reden gebruik vignet niet in overeenstemming met het type van drager.	Type d'erreur en phase test + monitoring : E
210801	B	Raison encodage manuel ou lecture à posteriori non numérique	Reden manuele invoering of a posteriori lectuur niet numeriek.	Type d'erreur en phase test + monitoring : B
210803	F	Raison encodage manuel ou lecture à posteriori non autorisé	Reden manuele invoering of a posteriori lectuur niet toegelaten.	Type d'erreur en phase test + monitoring : E
210804	F	Raison encodage manuel ou lecture à posteriori est égale à 0 et ET 21 Z 5 = 4, 5, 6, 7 ou 8	Reden manuele invoering of a posteriori lectuur is gelijk aan 0 en R 21 Z 5 = 4, 5, 6, 7 of 8.	Type d'erreur en phase test + monitoring : E
210810	F	Raison encodage manuel ou lecture à posteriori incompatible avec le type de saisie	Reden manuele invoering of a posteriori lectuur niet in overeenstemming met het type van lezing.	Type d'erreur en phase test + monitoring : E
210904	F	Numéro de série est égal à 0 et ET 21 Z 6 ≠ 0, 4, 5, 6, A ou B.	Serienummer is gelijk aan 0 en R 21 Z 6 ≠ 0, 4, 5, 6, A of B.	Type d'erreur en phase test + monitoring : E
210910	F	Numéro de série ≠ 12 chiffres et ET 21 Z 6 = 1	Serienummer ≠ 12 cijfers en R 21 Z 6 = 1	Type d'erreur en phase test + monitoring : E / date d'application : prestations effectuées à partir du 1er octobre 2022
210911	F	Numéro de série ≠ 9 chiffres ou ≠ de B + 9 chiffres et ET 21 Z 6 = 2	Serienummer ≠ 9 cijfers of van B + 9 cijfers en R 21 Z 6 = 2	Type d'erreur en phase test + monitoring : E / date d'application : prestations effectuées à partir du 1er octobre 2022
210912	F	Numéro de série ≠ 10 chiffres et ET 21 Z 6 = 3	Serienummer ≠ 10 cijfers en R 21 Z 6 = 3	Type d'erreur en phase test + monitoring : E / date d'application : prestations effectuées à partir du 1er octobre 2022
211001	B	Indication urgences/hospitalisation de jour non numérique.	Aanduiding spoed/daghospitalisatie niet numeriek.	Type d'erreur en phase test + monitoring : B
211003	F	Indication urgences/hospitalisation de jour non autorisée.	Aanduiding spoed/daghospitalisatie niet toegelaten.	Type d'erreur en phase test + monitoring : E
211101	B	Date de lecture non numérique ou format erroné.	Datum van lezing niet numeriek of formaat foutief.	Type d'erreur en phase test + monitoring : B
211103	F	Date de lecture égale à zéro.	Datum van lezing is gelijk aan 0.	Type d'erreur en phase test + monitoring : E
211110	F	Date de lecture < [date d'admission (ET 21 Z 4) - 1] ou > [date d'admission + 3] et il s'agit d'une facture d'hospitalisation (ET 20 Z 10 = 1) et ET 21 Z 5 ≠ 4, 5, 6 ou 8.	Datum van lezing < [opnamedatum (R 21 Z 4) – 1] of > [opnamedatum + 3] en het betreft een hospitalisatiefactuur (R 20 Z 10 = 1) en R 21 Z 5 ≠ 4, 5, 6 of 8.	Type d'erreur en phase test + monitoring : E
211111	F	Date de lecture ≠ date de prestation (ET 21 Z 4) et il s'agit d'une facture ambulatoire (ET 20 Z 10 = 3, 4 ou 9) et ET 21 Z 5 ≠ 4, 5, 6 ou 8 et il ne s’agit pas d’un traitement récurrent et ET 40 Z 12 = 0 et ET 21 Z 10 = 0.	Datum van lezing ≠ prestatiedatum (R 21 Z 4) en het betreft een ambulante factuur (R 20 Z 10 = 3, 4 of 9) en R 21 Z 5 ≠ 4, 5, 6 of 8 en het betreft geen recurrente behandeling en R 40 Z 12 = 0 en R 21 Z 10 = 0.	Type d'erreur en phase test + monitoring : E
211112	F	La date de lecture diffère de plus d'un jour de la date de prestation (ET 21 Z 4) et ET 21 Z 10 = 1	Datum van lezing verschilt méér dan 1 dag van prestatiedatum (R 21 Z 4) en R 21 Z 10 = 1	Type d'erreur en phase test + monitoring : E
219902	B	Chiffre de contrôle de l'enregistrement erroné	Controlecijfer van het record foutief	Type d'erreur en phase test + monitoring : B
300101	B	Type d'enregistrement non numérique	Recordtype niet numeriek.
300103	B	Type d'enregistrement non autorisé	Recordtype niet toegelaten.
300110	B	Enregistrement de type 30 non précédé par un enregistrement de type 20 ou 30	Recordtype 30 niet voorafgegaan door een recordtype 20 of 30.
300111	B	Enregistrement de type 30 non suivi par un enregistrement de type 30, 40, 50 ou 80	Recordtype 30 niet gevolgd door een recordtype 30, 40, 50 of 80.
300114	R-	Enregistrement rejeté parce qu'il manque une lecture de l'eID (ET21)	Record verworpen omdat er een lezing eID (RT21) ontbreekt	Type d'erreur en phase test + monitoring : E
300115	R	Enregistrement rejeté parce qu'il manque une lecture de l'eID (ET21) à la date attendue	Record verworpen omdat er een lezing eID (RT21) ontbreekt op de verwachte datum
300119	R	Enregistrement rejeté suite à une erreur dans un autre enregistrement faisant partie du bloc	Record verworpen om reden van fout in andere record die deel uitmaakt van dit geheel.
300129	R	Enregistrement rejeté suite à une erreur dans un enregistrement "montant par admission", "montant par jour" ou "intervention personnelle" de la journée d'entretien	Record verworpen om reden van fout in een record "bedrag per opname", "bedrag per dag" of "persoonlijk aandeel" van de ligdag.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage/Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs.
300130	R	Journée et/ou forfait refusé(e) - voir motif du refus dans courrier séparé	Dag en/of forfait geweigerd - reden van weigering in apart schrijven.
300201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek.
300203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.
300210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.
300301	B	Norme journées non numérique	Norm dag niet numeriek.
300303	R	Norme journées non autorisée	Norm dag niet toegelaten.
300310	R	Norme journées = 1 ou 2 et date premier jour facturé (ET 30 Z 5) différente de la date d'admission (ET 20 Z 5) ou du lendemain	Norm dag = 1 of 2 en datum eerste gefactureerde dag (R 30 Z 5) verschillend van datum van opname (R 20 Z 5) of de dag hierop volgend.
300311	R	Norme journées ≠ 1 ou 2 et date premier jour facturé (ET 30 Z 5) est égale à la date d'admission (ET 20 Z 5)	Norm dag ≠ 1 of 2 en datum van opname (R 20 Z 5) gelijk aan datum eerste gefactureerde dag (R 30 Z 5).
300312	R	Norme journées = 2 ou 9 et date dernier jour facturé (ET 30 Z 6) différente de la date de sortie (ET 20 Z 6) ou de la veille	Norm dag = 2 of 9 en datum laatste gefactureerde dag (R 30 Z 6) verschillend van datum van ontslag (R 20 Z 6) of van de vooravond.
300313	R	Norme journées ≠ 2 ou 9 et date dernier jour facturé (ET 30 Z 6) est égale à la date de sortie (ET 20 Z 6)	Norm dag ≠ 2 of 9 en datum laatste gefactureerde dag (R 30 Z 6) gelijk aan datum van ontslag (R 20 Z 6).
300314	R	Norme journées présente et type de facture ≠ 1	Norm dag aanwezig en type factuur ≠ 1.
300315	R	Norme journées incompatible avec le (pseudo-)code nomenclature	Norm dag niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
300316	R	Norme journées incompatible avec la date de sortie	Norm dag niet in overeenstemming met datum van ontslag.
300401	B	(Pseudo-)code nomenclature journée et/ou forfait non numérique	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet numeriek.
300402	R	(Pseudo-)code nomenclature journée et/ou forfait avec check-digit erroné	(Pseudo-)nomenclatuurcodenummer dag en/of forfait met foutief controlecijfer.
300403	R	(Pseudo-)code nomenclature journée et/ou forfait non autorisé	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet toegelaten.
300404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
300410	R	(Pseudo-)code nomenclature journée et/ou forfait incompatible avec le type de facture	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet in overeenstemming met type factuur.
300413	R	Ordre des prestations incorrect	Volgorde van verstrekkingen niet juist.
300414	R	(Pseudo-)code nomenclature journée et/ou forfait incompatible avec le type d'enregistrement	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet in overeenstemming met recordtype.
300419	R	Enregistrement "intervention personnelle" correspondant rejeté ou l'enregistrement "intervention assurance" correspondant rejeté	Bijhorende record "persoonlijk aandeel" verworpen of bijhorende record "verzekeringstegemoetkoming" verworpen.
300420	R	(Pseudo-)code nomenclature journée et/ou forfait non valable à la date mentionnée dans l'ET 30 Z 5 et/ou ET 30 Z 6	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet geldig op datum vermeld in R 30 Z 5 en/of R 30 Z 6.
300421	R	(Pseudo-)code nomenclature journée et/ou forfait incompatible avec la mutualité de destination	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet in overeenstemming met ziekenfonds van bestemming.
300422	R	Pseudo-code intervention personnelle incompatible avec les informations transmises dans les messages Carenet 72xxxx (ou doc 72x)	(Pseudo-)nomenclatuurcodenummer persoonlijk aandeel niet in overeenstemming met overgemaakte informatie op de Carenet berichten 72xxxx (of doc 72x).
300423	R	Journée et/ou forfait déjà facturé(e)(s)	Dag en/of forfait reeds gefactureerd.
300424	R	Pseudo-code intervention personnelle incompatible avec le code service et/ ou le code avis de mise au travail	Pseudo-code persoonlijk aandeel niet in overeenstemming met de dienstcode en/ of de code kennisgeving tewerkstelling
300425	R	Pseudo-code intervention personnelle incompatible avec la situation d'assurabilité du patient	(Pseudo-)nomenclatuurcodenummer persoonlijk aandeel niet in overeenstemming met de verzekerbaarheidsituatie van de patiënt.
300426	R	Forfait non autorisé car réadmission dans les 10 jours	Forfait niet toegelaten wegens heropname binnen de 10 dagen.
300430	R	Journée et/ou forfait refusé(e)(s) à la demande de l’établissement	Dag en/of forfait geweigerd op aanvraag van de instelling.
300434	R	Journée et/ou forfait "en attente" de traitement par le médecin-conseil	Dag en/of forfait "in afwachting" van behandeling door de adviserend geneesheer.	Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs. Si le médecin conseil marque son accord pour la prestation, un paiement complémentaire suivra. / Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage. Als de adviserend geneesheer zijn akkoord geeft voor de verstrekking, zal een bijkomende betaling volgen.
300438	R	Prestation doit obligatoirement être cumulée avec une autre prestation	Verstrekking moet verplicht vergezeld worden van een andere verstrekking.
300439	R	Supplément de chambre à 2 lits interdit car ET 30 Z 5 ≥ 20100101	Supplement tweepersoonskamer verboden want R 30 Z 5 ≥ 20100101.
300440	R	(Pseudo-)code nomenclature journée et/ou forfait non autorisé pour cet établissement	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet toegelaten voor deze instelling.
300441	R	(Pseudo-)code nomenclature journée, forfait et/ou "intervention personnelle" incompatible avec la qualité du bénéficiaire	(Pseudo-)nomenclatuurcodenummer dag, forfait en/of persoonlijk aandeel niet in overeenstemming met hoedanigheid van rechthebbende.
300443	R	(Pseudo-)code nomenclature journée et/ou forfait incompatible avec l'âge du bénéficiaire	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet in overeenstemming met leeftijd rechthebbende.
300444	R	Prestation non cumulable avec une autre prestation effectuée le même jour	Verstrekking niet cumuleerbaar met een andere verstrekking op dezelfde dag.
300445	R	Prestation non cumulable avec une autre prestation effectuée pendant la même période	Verstrekking niet cumuleerbaar met een andere verstrekking tijdens eenzelfde periode.
300446	R	Prestation pour laquelle un accord du médecin conseil est requis et cet accord fait défaut	Verstrekking waarvoor akkoord adviserend geneesheer vereist is en dit akkoord ontbreekt.
300447	R	Prestation non remboursable (le délai de renouvellement n'est pas atteint)	Verstrekking niet terugbetaalbaar (vernieuwingstermijn niet overschreden).
300448	R	(Pseudo-)code nomenclature journée d'entretien et forfait incompatible avec l'accord autorisé du médecin conseil	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet in overeenstemming met toegestane akkoord van de adviserend geneesheer.
300449	R	Prestation pour laquelle un accord médical est requis et cet accord a été refusé	Verstrekking waarvoor een akkoord adviserend geneesheer vereist is en dit akkoord is geweigerd.
300450	R	Enregistrement "journée d'entretien" non suivi par un enregistrement "intervention personnelle"	Record "dag" niet gevolgd door een record "persoonlijk aandeel".
300451	R	(Pseudo-)code nomenclature "intervention personnelle" incompatible avec le code journée d'entretien de l'enregistrement précédent	(Pseudo-)nomenclatuurcodenummer "persoonlijk aandeel" niet in overeenstemming met code dag in vorige record.
300452	R	Enregistrement "journée d'entretien" non suivi par un enregistrement "intervention personnelle" et/ou par un enregistrement "intervention forfaitaire accessibilité en MSP"	Record "dag" niet gevolgd door een record "persoonlijk aandeel" en/of door een record "forfaitaire tegemoetkoming betaalbaarheid in PVT".
300454	R	(Pseudo-)code nomenclature journée d'entretien et/ou forfait incompatible avec le taux de remboursement	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet in overeenstemming met terugbetalingstarief.
300455	R	(Pseudo-)code nomenclature incompatible avec le numéro de l'établissement de séjour (ET 20 Z 15)	(Pseudo-)nomenclatuurcodenummer onverenigbaar met nummer inrichting van verblijf (RT 20 Z 15)
300456	R	(Pseudo-)code nomenclature journée d'entretien et/ou forfait incompatible avec la cause du traitement	(Pseudo-)nomenclatuurcodenummer dag en/of forfait niet in overeenstemming met reden van behandeling.
300457	R	Supplément chambre individuelle facturé rejeté car incompatible avec le prestation relative (ET 30 Z 17-18) de l’enregistrement « montant par jour » (ET 30 Z 4)	Gefactureerd supplement éénpersoonskamer verworpen want niet in overeenstemming met betrekkelijke verstrekking (R 30 Z 17-18) van het record "bedrag per dag" (R 30 Z 4).
300458	R	Enregistrement "Ristourne matériel incontinence" (763593) non précédé par l'enregistrement forfait MRPA-MRS	Record "Korting incontinentiemateriaal" (763593) niet voorafgegaan door de record forfait ROB-RVT.
300459	R	Enregistrement forfait MRPA-MRS non suivi par un enregistrement "Ristourne matériel incontinence" (763593)	Record forfait ROB-RVT niet gevolgd door een record "Korting incontinentiemateriaal" (763593).
300460	R	Facturation d'un supplément pour chambre individuelle rejetée car le bénéficiaire appartient à une catégorie sociale spécifique (ET 30 Z 33 = 9)	Gefactureerd supplement éénpersoonskamer verworpen omdat rechthebbende tot specifieke sociale categorie behoort (R 30 Z 33 = 9)
300467	R	Prestation non autorisée à cause de la suspension temporaire des paiements en raison du non respect de certaines obligations administratives dans le cadre de la convention	Verstrekking niet toegelaten door het tijdelijk opschorten van de betalingen wegens het niet naleven van bepaalde administratieve verplichtingen in het kader van de overeenkomst.
300480	R	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
300481	R	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
300487	R	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
3004B0	R	Prestation pour laquelle un accord préalable est refusé par le médecin-conseil	Verstrekking waarvoor een voorafgaandelijk akkoord geweigerd is door de adviserend geneesheer
3004B1	R	Prestation pour laquelle une demande préalable fait défaut	Verstrekking waarvoor een voorafgaandelijk akkoord ontbreekt
3004B2	R	Prestation pour laquelle une notification au médecin-conseil fait défaut	Verstrekking waarvoor een kennisgeving aan de adviserend geneesheer ontbreekt
3004B3	R	Prestation refusée par le médecin-conseil	Verstrekking geweigerd door de adviserend geneesheer
3004B4	R	Prestation pour laquelle un trajet de soins est exigé	Verstrekking waarvoor een zorgtraject vereist is.
3004B5	R	Prestation pour laquelle un trajet de soins n'est pas autorisé	Verstrekking waarbij een zorgtraject niet toegelaten is.
300501	B	Date premier jour facturé non numérique ou format erroné	Datum eerste gefactureerde dag niet numeriek of formaat foutief.
300503	R	Date premier jour facturé non autorisée	Datum eerste gefactureerde dag niet toegelaten.
300510	R	Date premier jour facturé postérieure à la date actuelle	Datum eerste gefactureerde dag groter dan huidige datum.
300511	R	Date premier jour facturé antérieure à la date d'admission (ET 20 Z 5)	Datum eerste gefactureerde dag kleiner dan datum van opname (R 20 Z 5).
300513	R	Date premier jour facturé postérieure à la date de sortie (ET 20 Z 6)	Datum eerste gefactureerde dag groter dan datum van ontslag (R 20 Z 6).
300515	R	Date premier jour facturé incompatible avec la date d’admission et il s’agit d’un forfait par admission (jusqu’au 30/06/2005), excepté s’il s’agit d’un transfert de ou vers un service Sp	Datum eerste gefactureerde dag niet in overeenstemming met datum van opneming en het gaat om een forfait per opneming (tot 30/06/2005), behalve in geval van een transfert van of naar een Sp dienst.
300516	R	Date premier jour facturé postérieure à la date de facturation (ET 20 Z 47)	Datum eerste gefactureerde dag groter dan datum van facturering (R 20 Z 47).
300519	R	Date premier jour facturé différent des autres prestations faisant partie du bloc	Datum eerste gefactureerde dag verschillend van andere verstrekkingen die deel uitmaken van het blok.
300522	R	CT1 - CT2 (ET 20 Z 27) à la date premier jour facturé différent du CT1 - CT2 dans le fichier de l'O.A.	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste gefactureerde dag verschillend van C.G.1 - C.G.2 in bestand V.I.
300523	R	CT1 - CT2 (ET 20 Z 27) à la date premier jour facturé différent du CT1 - CT2 mentionné dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation)	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste gefactureerde dag verschillend van C.G.1 - C.G.2 op het Carenet bericht 721900 of 730000 (of doc van opname).
300524	E	CT1 - CT2 (ET 20 Z 27) à la date premier jour facturé différent du CT1 - CT2 mentionné dans le fichier de l'O.A. ou dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation) et pas d'influence sur la facturation	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste gefactureerde dag verschillend van C.G.1 - C.G.2 in bestand V.I. of op het Carenet bericht 721900 of 730000 (of doc van opname) en geen invloed op facturering.
300525	R	Date de prestation en dehors de la période d’engagement de paiement.	Datum prestatie buiten de periode van betalingsverbintenis.
300526	R	Bénéficiaire non hospitalisé à la date premier jour facturé	Rechthebbende niet opgenomen op datum eerste gefactureerde dag.
300540	R	Bénéficiaire non en règle à la date premier jour facturé	Rechthebbende niet in regel op datum eerste gefactureerde dag.
300541	R	Hospitalisation inconnue (pas de message Carenet 721xxx , pas de 721 bis)	Opname niet gekend (geen Carenet bericht 721xxx, geen 721 bis).
300542	R	Hospitalisation non reconnue (pas de message Carenet 723000, pas de 723)	Opname niet erkend (geen Carenet bericht 723000, geen 723).
300543	R	Fin d'hospitalisation absente (pas de message Carenet 727xxx, pas de 727)	Einde opname afwezig (geen Carenet bericht 727xxx, geen 727).
300544	R	Déjà remboursé (double facturation)	Reeds terugbetaald (dubbele facturering).
300545	R	Bénéficiaire hospitalisé à la date premier jour facturé (prestations ambulatoires)	Rechthebbende opgenomen op datum eerste gefactureerde dag (ambulante verstrekkingen).	Exceptions/ uitzonderingen : codes nomenclature/nomenclatuurcodes 770033, 770055, 770070, 771573, 771595, 773253 et/en 773592 sous les conditions décrites dans la convention/onder de voorwaarden beschreven in de overeenkomst
300546	R	Période de péremption échue	Verjaringstermijn verstreken.
300547	R	Date premier jour facturé postérieure de plus d'1 mois par rapport au mois facturé (ET 10 Z 23).	Datum eerste gefactureerde dag meer dan 1 maand groter dan gefactureerde maand (R 10 Z 23).
300548	R	Date premier jour facturé incompatible avec la période de l'accord médecin conseil	Datum eerste gefactureerde dag niet in overeenstemming met periode akkoord adviserend geneesheer.
300549	R	Patient décédé avant la date de prestation.	Patiënt overleden vóór datum van prestatie.
300550	R	Séjour en M.R.P.A. ou M.R.S. non reconnu	Verblijf in R.O.B. of R.V.T. niet erkend.
300551	E	Date premier jour facturé ≥ 1/1/2008 et CT2 = 900 ou 901	Datum eerste gefactureerde dag ≥ 1/1/2008 en CG2 = 900 of 901
300553	R	Premier jour facturé non remboursable en fonction des heures d'admission et/ou de sortie	Eerste gefactureerde dag niet terugbetaalbaar naar gelang van uren van opname en/of van ontslag.
300555	R	Date premier jour facturé postérieure à la date de création (ET 10 Z 25-26)	Datum eerste gefactureerde dag groter dan datum van opstelling (R 10 Z 25-26)
300601	B	Date dernier jour facturé non numérique ou format erroné	Datum laatste gefactureerde dag niet numeriek of formaat foutief.
300603	R	Date dernier jour facturé non autorisée	Datum laatste gefactureerde dag niet toegelaten.
300610	R	Date dernier jour facturé postérieure à la date actuelle, à l’exception de certains forfaits de rééducation qui peuvent être facturés avant la fin de la période à laquelle ils se rapportent.	Datum laatste gefactureerde dag groter dan huidige datum, met uitzondering van bepaalde revalidatieforfaits die vóór het einde van de betrokken periode mogen gefactureerd worden
300611	R	Date dernier jour facturé antérieure à la date d'admission (ET 20 Z 5)	Datum laatste gefactureerde dag kleiner dan datum van opname (R 20 Z 5).
300612	R	Date dernier jour facturé antérieure à la date premier jour facturé	Datum laatste gefactureerde dag kleiner dan datum eerste gefactureerde dag.
300613	R	Date dernier jour facturé postérieure à la date de sortie (ET 20 Z 6)	Datum laatste gefactureerde dag groter dan datum van ontslag (R 20 Z 6).
300615	R	Date dernier jour facturé différente de la date premier jour facturé et il s’agit d’un forfait par admission	Datum laatste gefactureerde dag verschillend van datum van de eerste gefactureerde dag en het gaat om een forfait per opneming.
300616	R	Date dernier jour facturé différente de la date premier jour facturé	Datum laatste gefactureerde dag niet gelijk aan datum eerste gefactureerde dag.
300618	R	Période entre la date premier jour facturé et la date dernier jour facturé trop longue	Periode tussen eerste gefactureerde dag en de laatste gefactureerde dag te lang.
300619	R	Date dernier jour facturé différent des autres prestations faisant partie du bloc	Datum laatste gefactureerde dag verschillend van andere verstrekkingen die deel uitmaken van het blok.
300622	R	CT1 - CT2 (ET 20 Z 27) à la date dernier jour facturé différent du CT1 - CT2 dans le fichier de l'O.A.	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste gefactureerde dag verschillend van C.G.1 - C.G.2 in bestand V.I.
300623	R	CT1 - CT2 (ET 20 Z 27) à la date dernier jour facturé différent du CT1 - CT2 mentionné dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation)	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste gefactureerde dag verschillend van C.G.1 - C.G.2 op het Carenet bericht 721900 of 730000 (of doc van opname).
300624	E	CT1 - CT2 (ET 20 Z 27) à la date dernier jour facturé différent du CT1 - CT2 mentionné dans le fichier de l'O.A. ou dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation) et pas d'influence sur la facturation	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste gefactureerde dag verschillend van C.G.1 - C.G.2 in bestand V.I. of op het Carenet bericht 721900 of 730000 (of doc van opname) en geen invloed op facturering.
300625	R	Date de prestation en dehors de la période d’engagement de paiement.	Prestatiedatum buiten de periode van betalingsverbintenis.
300626	R	Bénéficiaire non hospitalisé à la date dernier jour facturé	Rechthebbende niet opgenomen op datum laatste gefactureerde dag.
300628	R	Période facturée ne correspond pas à la réglementation	Gefactureerde periode niet in overeenstemming met de reglementering.
300640	R	Bénéficiaire non en règle à la date dernier jour facturé	Rechthebbende niet in regel op datum laatste gefactureerde dag.
300641	R	Hospitalisation inconnue (pas de message Carenet 721xxx, pas de 721bis)	Opname niet gekend (geen Carenet bericht 721xxx, geen 721 bis).
300642	R	Hospitalisation non reconnue (pas de message Carenet 723000, pas de 723)	Opname niet erkend (geen Carenet bericht 723000, geen 723).
300643	R	Fin d'hospitalisation absente (pas de message Carenet 727xxx, pas de 727)	Einde opname afwezig (geen Carenet bericht 727xxx, geen 727).
300644	R	Déjà remboursé (double facturation)	Reeds terugbetaald (dubbele facturering).
300645	R	Bénéficiaire hospitalisé à la date dernier jour facturé (prestations ambulatoires)	Rechthebbende opgenomen op datum laatste gefactureerde dag (ambulante verstrekkingen).
300646	R	Période de péremption échue	Verjaringstermijn verstreken.
300647	R	Date dernier jour facturé postérieure de plus d'1 mois par rapport au mois facturé (ET 10 Z 23), à l’exception de certains forfaits de rééducation qui peuvent être facturés avant la fin de la période à laquelle ils se rapportent.	Datum laatste gefactureerde dag meer dan 1 maand groter dan gefactureerde maand (R 10 Z 23), met uitzondering van bepaalde revalidatieforfaits die vóór het einde van de betrokken periode mogen gefactureerd worden.
300648	R	Date dernier jour facturé incompatible avec la période de l'accord médecin conseil	Datum laatste gefactureerde dag niet in overeenstemming met periode akkoord adviserend geneesheer.
300649	R	Patient décédé avant la date de prestation.	Patiënt overleden vóór prestatiedatum.
300650	R	Séjour en M.R.P.A. ou M.R.S. non reconnu	Verblijf in R.O.B. of R.V.T. niet erkend.
300653	R	Dernier jour facturé non remboursable en fonction des heures d'admission et/ou de sortie	Laatste gefactureerde dag niet terugbetaalbaar naar gelang van uren van opname en/of van ontslag.
300656	R	Période de prestation à scinder suite à la modification relative aux conventions internationales	Prestatieperiode te splitsen, gevolg van de wijziging met betrekking tot de internationale verdragen.
300701	B	Numéro mutualité d'affiliation non numérique	Nummer ziekenfonds van aansluiting niet numeriek.
300703	R	Numéro mutualité d'affiliation non autorisé	Nummer ziekenfonds van aansluiting niet toegelaten.
300712	R	Numéro mutualité d'affiliation différent de l'ET 20 Z 7. Ce code erreur ne s'applique pas aux unions nationales 2, 4 et 5.	Nummer ziekenfonds van aansluiting verschillend van R 20 Z 7. Deze foutcode is niet van toepassing voor landsbonden 2, 4 en 5.
300719	R	Numéro mutualité d'affiliation différent des autres prestations faisant partie du bloc	Nummer ziekenfonds van aansluiting verschillend van andere verstrekkingen die deel uitmaken van het blok.
300742	R	Bénéficiaire non connu à la mutualité d'affiliation (ET 20 Z 7)	Rechthebbende niet gekend in ziekenfonds van aansluiting (R 20 Z 7).
300801	B	Numéro d'identification du bénéficiaire non numérique.	Identificatienummer rechthebbende niet numeriek.
300802	R	Numéro d'identification du bénéficiaire avec check-digit erroné	Identificatienummer rechthebbende met foutief controlecijfer.
300803	R	Numéro d'identification du bénéficiaire non autorisé	Identificatienummer rechthebbende niet toegelaten.
300810	R	Numéro d'identification du bénéficiaire absent	Identificatienummer rechthebbende afwezig.
300812	F	Numéro d'identification du bénéficiaire différent de celui de l'ET 20 Z 8	Identificatienummer rechthebbende verschillend van dit in R 20 Z 8.
300813	R	Numéro d'identification du bénéficiaire = numéro d’inscription à la sécurité sociale et ET 20 et 80 Z 32 ≠ 1.	Identificatienummer rechthebbende = inschrijvingsnummer bij de Sociale Zekerheid en Z 32 R 20 en R 80 ≠ 1.
300814	R	Numéro d'identification du bénéficiaire = numéro d'affiliation à l'OA et ET 20 et 80 Z 32 ≠ 0.	Identificatienr. rechthebbende = aansluitingsnummer bij de VI en Z 32 R 20 en R 80 ≠ 0.
300819	R	Numéro d'identification du bénéficiaire différent des autres prestations faisant partie du bloc	Identificatienummer rechthebbende verschillend van andere verstrekkingen die deel uitmaken van het blok.
300820	R	Bénéficiaire inconnu dans le fichier de l'O.A.	Rechthebbende niet gekend in bestand V.I.
300840	E	Bénéficiaire non en règle (gros risques et/ou petits risques) pour la période facturée	Rechthebbende niet in regel (grote risico's en/of kleine risico's) voor de gefactureerde periode.
300841	E	Bénéficiaire non en règle (petits risques) pour la période facturée	Rechthebbende niet in regel (kleine risico's) voor de gefactureerde periode.
300843	R	Bénéficiaire non en règle et carte SIS non valable	Rechthebbende niet in regel en SIS-kaart ongeldig.
300861	E	Bénéficiaire sanctionné	Rechthebbende gesanctioneerd.
300901	B	Code sexe bénéficiaire non numérique	Code geslacht rechthebbende niet numeriek.
300903	R	Code sexe bénéficiaire non autorisé	Code geslacht rechthebbende niet toegelaten.
300912	R	Code sexe bénéficiaire différent de celui de l'ET 20 Z 9	Code geslacht rechthebbende verschillend van die in R 20 Z 9.
300919	R	Code sexe bénéficiaire différent des autres prestations faisant partie du bloc	Code geslacht rechthebbende verschillend van andere verstrekkingen die deel uitmaken van het blok.
300921	R	Code sexe inconnu pour ce bénéficiaire (ET 30 Z 8)	Code geslacht rechthebbende niet gekend voor de rechthebbende (R 30 Z 8).
300942	R	Code sexe bénéficiaire incompatible avec le (pseudo-)code nomenclature (ET 30 Z 4)	Code geslacht rechthebbende niet in overeenstemming met (pseudo-)nomenclatuur-codenummer (R 30 Z 4).
301001	B	Code accouchement non numérique	Code bevalling niet numeriek.
301003	R	Code accouchement non autorisé	Code bevalling niet toegelaten.
301011	R	Code accouchement incompatible avec le (pseudo-)code nomenclature (ET 30 Z 4)	Code bevalling niet in overeenstemming met (pseudo-)nomenclatuurcodenummer (R 30 Z 4).
301101	B	Référence numéro de compte financier non numérique	Verwijzing financieel rekeningnummer niet numeriek.
301103	B	Référence numéro de compte financier non autorisé	Verwijzing financieel rekeningnummer niet toegelaten.
301110	B	Référence numéro de compte financier incohérent avec la valeur dans la zone code indice (l'ET 10 Z 3)	Verwijzing financieel rekeningnummer niet in overeenstemming met de waarde in de zone indexcode (R 10 Z 3).
301111	R	La référence numéro de compte financier réfère à un compte financier et ce compte financier n’est pas mentionné dans l’enregistrement 10	De verwijzing financieel rekeningnummer verwijst naar een financiële rekening en deze financiële rekening werd niet vermeld in recordtype 10.
301201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
301301	B	Code service non numérique	Dienstcode niet numeriek.
301303	R	Code service non autorisé	Dienstcode niet toegelaten.
301304	B	Dernier chiffre de la zone différent de zéro (exception : 002)	Laatste cijfer van de zone verschillend van nul (uitzondering : 002).
301311	R	Code service incompatible avec la mutualité de destination (ET 20 Z 18)	Dienstcode niet in overeenstemming met ziekenfonds van bestemming (R 20 Z 18).
301312	R	Code service incompatible avec le type de facture	Dienstcode niet in overeenstemming met type factuur.
301319	R	Code service différent des autres prestations faisant partie du bloc	Dienstcode verschillend van andere verstrekkingen die deel uitmaken van het blok.
301320	R	Code service n'existe pas pour l'établissement dont le numéro est repris dans l'ET 20 Z 15	Dienstcode niet gekend voor de inrichting waarvan het nummer opgenomen is in R 20 Z 15.
301321	R	Code service incompatible avec dossier administratif : messages Carenet 721xxx , 725xxx (ou doc 721bis, 723 et 727)	Dienstcode niet in overeenstemming met administratief dossier : Carenet bericht 721xxx, 725xxx (of doc 721 bis, 723 en 727).
301349	R	Code service incompatible avec le (pseudo-)code nomenclature	Dienstcode niet in overeenstemming met (pseudo-)nomenclatuurcodenummer (R 30 Z 4).
3013A0	R	Code service incompatible avec message Carenet 725xxx Z 309 (991)= service où séjournait le patient avant son départ en camp de vacances collectif	Dienstcode niet in overeenstemming met Carenet bericht 725xxx Z 309 (991)= dienstcode van de dienst waar de patiënt verbleef voor zijn vertrek op collectief vakantiekamp.
3013A1	R	Zone 309 du message Carenet 725xxx ≠ 991 à la date de prestation	Zone 309 van Carenet bericht 725xxx ≠ 991op datum van verstrekking.
301401	B	Lieu de prestation non numérique	Plaats van verstrekking niet numeriek.
301402	R	Lieu de prestation avec check-digit erroné	Plaats van verstrekking met foutief controlecijfer.
301403	R	Lieu de prestation non autorisé	Plaats van verstrekking inrichting niet toegelaten.
301404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
301411	R	Lieu de prestation différent du numéro dans l'ET 20 Z 15, type de facture = 1 et il ne s'agit pas de journées d'entretien forfaitaires avec code hospitalisé	Plaats van verstrekking verschillend van R 20 Z 15 en type factuur = 1 en het zijn geen forfaitaire dagen met gehospitaliseerde code.
301412	R	Les 9 premières positions du lieu de prestation sont différentes de celles mentionnées dans l'ET 20 Z 14 (uniquement valable s'il s'agit d'un enregistrement avec des journées d'entretien)	Plaats van verstrekking verschillend van R 20 Z 14 voor wat betreft de eerste 9 cijfers (alleen geldig als het gaat om een record met verpleegdagen).
301419	R	Lieu de prestation différent des autres prestations faisant partie du bloc	Plaats van verstrekking verschillend van andere verstrekkingen die deel uitmaken van het blok.
301420	R	Lieu de prestation inconnu dans le fichier de l'O.A.	Plaats van verstrekking niet gekend in bestand V.I.
301440	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature	Plaats van verstrekking niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
301441	R	Lieu de prestation incompatible avec le code service	Plaats van verstrekking niet in overeenstemming met dienstcode.
3014C5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 561	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 561.
3014C6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 562	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 562.
3014C7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 563	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 563.
3014C8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 564	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 564.
3014C9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 565 à 569	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 565 tot 569.
3014H0	R	Lieu de prestation incompatible avec (pseudo-) code nomenclature = hôpital	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = ziekenhuis.
3014H1	R	Lieu doit être l'hôpital militaire	Plaats van verstrekking moet het militair ziekenhuis zijn.
3014H4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = centre de rééducation	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = revalidatiecentrum.
3014H5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = MRS, MRPA, MSP, IHP	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = RVT, ROB, PVT, BW.
301501	B	Numéro d'identification convention/établissement de séjour non numérique	Identificatienummer overeenkomst voor inrichting van verblijf niet numeriek.
301502	R	Numéro d'identification convention/établissement de séjour avec check-digit erroné	Identificatienummer overeenkomst voor inrichting van verblijf met foutief controlecijfer.
301503	R	Numéro d'identification convention/établissement de séjour non autorisé	Identificatienummer overeenkomst voor inrichting van verblijf niet toegelaten.
301504	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
301510	R	Numéro d'identification convention/établissement de séjour incompatible avec le type de facture	Identificatienummer overeenkomst voor inrichting van verblijf niet in overeen-stemming met type factuur.
301520	R	Numéro d'identification convention/établissement de séjour inconnu dans le fichier de l'O.A.	Identificatienummer overeenkomst voor inrichting van verblijf niet gekend in bestand V.I.
301540	R	Numéro d'identification convention/établissement de séjour incompatible avec le (pseudo-) code nomenclature	Identificatienummer overeenkomst voor inrichting van verblijf niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
301601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
301701	B	Prestation relative non numérique	Betrekkelijke verstrekking niet numeriek.
301702	R	Prestation relative avec check-digit erroné	Betrekkelijke verstrekking met foutief controlecijfer.
301703	R	Prestation relative non autorisée	Betrekkelijke verstrekking niet toegelaten.
301704	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
301720	R	Prestation relative inconnue	Betrekkelijke verstrekking niet gekend.
301721	R	Prestation relative non facturée	Betrekkelijke verstrekking niet gefactureerd.
301740	R	Prestation relative absente	Betrekkelijke verstrekking afwezig.
301741	R	Il s'agit d'un forfait de rééducation et la prestation relative ne correspond pas au tarif utilisé	Het betreft een revalidatieforfait en betrekkelijke verstrekking niet in overeenstemming met gebruikt tarief.
301742	R	Prestation relative doit être égale à zéro	Betrekkelijke verstrekking moet gelijk zijn aan nul.
301746	S	Code prestation relative exprimant une situation où un accord médecin-conseil est requis et cette condition n’est pas remplie ou une justification manque	Code betrekkelijke verstrekking die een situatie weergeeft waarvoor een akkoord van de adviserend geneesheer vereist is en deze voorwaarde is niet vervuld of een verantwoording ontbreekt
301748	R	Prestation relative refusée par le médecin-conseil	Betrekkelijke verstrekking geweigerd door adviserend geneesheer.
301753	R	Prestation relative incompatible avec le (pseudo-)code nomenclature	Betrekkelijke verstrekking niet in overeenstemming met (pseudo-) nomenclatuurcodenummer.
301901	B	Montant intervention de l'assurance non numérique	Bedrag verzekeringstegemoetkoming niet numeriek.
301903	R	Montant intervention de l'assurance non autorisé	Bedrag verzekeringstegemoetkoming niet toegelaten.
301905	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
301906	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
301910	R	Signe montant intervention personnelle = signe montant dans l'ET 30 précédent qui renseigne les journées	Teken bedrag persoonlijk aandeel = teken bedrag in vorig R 30 die de dagen weergeeft.
301940	R	Montant intervention de l'assurance erroné.	Bedrag verzekeringstegemoetkoming niet juist.
301941	R	Partie numérique intervention de l'assurance (Z19) pas égale à la partie numérique intervention personnelle (Z27) et Z33 = 0	Numeriek gedeelte verzekeringstegemoetkoming (Z19) niet gelijk aan numeriek gedeelte persoonlijk aandeel (Z27) en Z33 = 0
301943	R	Montant intervention de l'assurance erroné sans communication d’engagement de paiement.	Bedrag verzekeringstegemoetkoming niet juist, zonder communicatie betalingsverbintenis
301944	R	Montant intervention de l'assurance erroné avec communication d’engagement de paiement.	Bedrag verzekeringstegemoetkoming niet juist, met communicatie betalingsverbintenis
301946	R	Il s'agit d'un enregistrement "intervention personnelle" et montant (négatif) de l'intervention personnelle interdit avec ET 30 Z 33 = 2, 3, 7, 9	Het betreft een record "persoonlijk aandeel" en (negatief) bedrag persoonlijk aandeel verboden met R 30 Z 33 = 2, 3, 7, 9
3019A0	R	Réadmission dans les 10 jours et intervention de l'assurance non réduite	Heropname binnen 10 dagen en verzekeringstegemoetkoming niet verminderd.
3019A1	R	Pas de réadmission dans les 10 jours et intervention de l'assurance réduite	Geen heropname binnen 10 dagen en verzekeringstegemoetkoming verminderd.
3019A2	R	Pseudo-code 767443 et montant intervention de l’assurance ≠ 0	Pseudo-code 767443 en bedrag verzekeringstegemoetkoming ≠ 0.
3019A3	R	Pseudo-code 767465 et montant intervention de l’assurance ≠ 0	Pseudo-code 767465 en bedrag verzekeringstegemoetkoming ≠ 0.
302001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
302101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
302201	B	Nombre de jours ou forfaits non numérique	Aantal dagen of forfaits niet numeriek.
302203	R	Nombre de jours ou forfaits non autorisé	Aantal dagen of forfaits niet toegelaten.
302205	B	Première position de la zone différente de + ou -	Eerste positie van de zone verschillend van + of -.
302206	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
302210	R	Nombre de jours ou forfaits est différent du nombre mentionné dans l'enregistrement avec les interventions personnelles	Aantal dagen of forfaits verschillend van aantal in het record met persoonlijk aandeel.
302212	R	Signe nombre de jours ou forfaits incompatible avec le signe de la zone montant intervention de l'assurance (ET 30 Z 19)	Teken aantal dagen of forfaits niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 30 Z 19).
302219	R	Nombre de jours ou forfaits différent des autres prestations faisant partie du bloc	Aantal dagen of forfaits verschillend van andere verstrekkingen die deel uitmaken van het blok.
302240	R	Nombre de jours ou forfaits incompatible avec période facturée (ET 30 Z 5 et Z 6)	Aantal dagen of forfaits niet in overeenstemming met gefactureerde periode (R30 Z 5 en Z 6).
302241	R	Nombre de jours ou forfaits doit être égal à 1	Aantal dagen of forfaits moet gelijk zijn aan 1.
302243	R	Nombre de jours élevé improbable	Onwaarschijnlijk groot aantal dagen.
302248	R	Zone non négative et il s'agit d'une note de crédit	Zone niet negatief en het gaat om een kredietnota.
302255	R	Nombre maximum de prestations dépassé pendant la période facturée	Maximum aantal verstrekkingen overschreden tijdens de gefactureerde periode.
302301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
302401	B	Montant indicatif non numérique	Indicatief bedrag niet numeriek.
302403	R	Montant indicatif non autorisé	Indicatief bedrag niet toegelaten.
302405	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
302406	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
302412	R	Signe montant indicatif incompatible avec le signe de la zone montant intervention de l’assurance (ET 30 Z 19)	Teken indicatief bedrag niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 30 Z 19).
302413	R	Montant indicatif égal à 0 et pseudo-code montant par jour (ET 30 Z 4) = 0768025, 0768051, 0768062, 0768106, 0768121, 0768143, 0768165, 0793041, 0793063, 0793100, 0793122, 0793166, 0793181, 0793225, 0793240, 0793262 ou 0793284	Indicatief bedrag gelijk aan 0 en pseudo-code bedrag per dag (R 30 Z 4) = 0768025, 0768051, 0768062, 0768106, 0768121, 0768143, 0768165, 0793041, 0793063, 0793100, 0793122, 0793166, 0793181, 0793225, 0793240, 0793262 of 0793284.
302440	R	Montant indicatif erroné	Indicatief bedrag niet juist.
302601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
302701	B	Intervention personnelle patient non numérique	Persoonlijk aandeel patiënt niet numeriek.
302703	R	Intervention personnelle patient non autorisée	Persoonlijk aandeel patiënt niet toegelaten.
302705	B	Première position du montant différente de + ou -	Eerste positie bedrag verschillend van + of -.
302706	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken
302711	R	Le signe de cette zone est identique à celui de la zone 19 et il s'agit d'une intervention personnelle	Teken in deze zone gelijk aan dit in Z 19 en het betreft een persoonlijk aandeel.
302712	R	Signe intervention personnelle patient incompatible avec le signe de la zone montant intervention de l'assurance (ET 30 Z 19)	Teken persoonlijk aandeel patiënt niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 30 Z 19).
302740	S	Montant intervention personnelle réglementaire patient trop bas ou nul et ET 30 Z 33 = 0	Reglementair bedrag persoonlijk aandeel patiënt te laag of nul en R 30 Z 33 = 0.
302741	R	Montant intervention personnelle incorrect	Bedrag persoonlijk aandeel niet juist.
302742	R	Montant intervention personnelle patient trop élevé	Bedrag persoonlijk aandeel patiënt te hoog.
302744	S	Montant intervention personnelle patient correct et ET 30 Z 33 = 1	Persoonlijk aandeel juist en R 30 Z 33 = 1.
302746	R	Montant intervention personnelle interdit avec ET 30 Z 33 = 2, 3, 7, 9	Bedrag persoonlijk aandeel verboden met R 30 Z 33 = 2, 3, 7, 9.
3027A0	R	Pseudo-code 767465 et montant intervention personnelle patient ≠ 0	Pseudo-code 767465 en bedrag persoonlijk aandeel patiënt ≠ 0.
302901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
303001	B	Montant supplément non numérique	Bedrag supplement niet numeriek.
303003	R	Montant supplément non autorisé	Bedrag supplement niet toegelaten.
303005	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
303006	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
303012	R	Signe montant supplément incompatible avec le signe de la zone montant intervention de l'assurance (ET 30 Z 19) de l'enregistrement de(s) journée(s) ou forfait(s) correspondant(s), excepté pour les conventions de dialyse et la ristourne matériel d’incontinence (763593)	Teken bedrag supplement niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 30 Z 19) van het recordtype met de betrokken ligdag of forfait, uitgezonderd de overeenkomsten dialyse en de korting incontinentiemateriaal (763593).
303040	S	Montant supplément erroné	Bedrag supplement niet juist.
303041	S	Montant supplément doit être mentionné pour la prestation indiquée dans la zone 4	Bedrag supplement moet vermeld worden voor de verstrekking vermeld in zone 4.
303042	S	Montant supplément est supérieur au maximum autorisé	Bedrag supplement overschrijdt toegelaten maximum.
303049	R	Montant supplément ≠ 0 et ET 30 Z 33 = 9 et type facture (ET 20 Z 10) = 1 ou 5	Bedrag supplement ≠ 0 en R 30 Z 33 = 9 en type factuur (R 20 Z 10) = 1 of 5.
303201	B	Exception tiers payant non numérique	Uitzondering derdebetalersregeling niet numeriek.
303203	R	Exception tiers payant non autorisée	Uitzondering derdebetalersregeling niet toegelaten.
303204	B	Contenu zone différent de zéro et ET 30 Z 5 ≥ 20150101	Inhoud zone verschillend van nul en R 30 Z 5 ≥ 20150101.
303221	R	Il s'agit d'une exception à l'interdiction du règlement tiers payant mais l'attestation n'est pas fournie avec la facture papier	Het betreft een uitzondering op verbod tot derdebetalersregeling maar het attest wordt niet meegeleverd met de papieren factuur.
303240	R	La mention de l'exception à l'interdiction du règlement tiers payant fait défaut.	Melding van uitzondering op verbod tot derdebetalersregeling ontbreekt.
303301	B	Code facturation non numérique	Code facturering niet numeriek.
303303	R	Code facturation non autorisé	Code facturering niet toegelaten.
303310	R	Code facturation = 3, 4, 7 ou 8 et type de facture (ET 20 Z 10) ≠ 1 ou 5.	Code facturering = 3, 4, 7 of 8 en type factuur (R 20 Z 10) ≠ 1 of 5.
303311	R	Code facturation = 3, 4, 7 ou 8 et prestation non concernée par le MAF	Code facturering = 3, 4, 7 of 8 en verstrekking valt buiten MAF.
303312	R	Pseudo-code 767465 et code facturation ≠ 0	Pseudo-code 767465 en code facturering ≠ 0.
303320	R	Code facturation = 3 ou 7 et pas de communication par l’OA, "plafond MAF atteint" (message Carenet 721900 Z 313 ou 730000 Z 317 = 0)	Code facturering = 3 of 7 en geen mededeling "plafond MAF bereikt" door VI (Carenet bericht 721900 Z 313 of 730000 Z 317 = 0).
303321	R	Code facturation ≠ 3, 4, 7, 8 ou 9 et communication, par l’OA, " plafond MAF atteint " (message Carenet 721900 Z 313 ou 730000 Z 317 ≠ 0)	Code facturering ≠ 3, 4, 7, 8 of 9 en mededeling "plafond MAF bereikt" door VI (Carenet bericht 721900 Z 313 of 730000 Z 317 ≠ 0).
303322	R	Code facturation = 6, 7 ou 8 mais pas de reconnaissance ‘interné placé’ connue à l’OA	Code facturering = 6, 7 of 8 maar geen erkenning 'geplaatste geïnterneerde' gekend bij de VI.
303323	R	Code facturation ≠ 6, 7 ou 8 et reconnaissance ‘interné placé’ connue à l’OA	Code facturering ≠ 6, 7 of 8 en erkenning 'geplaatste geïnterneerde' gekend bij de VI.
303324	E	Code facturation = 9 et bénéficiaire n'est pas (encore) connu de l'OA comme appartenant à catégorie sociale spécifique	Code facturering = 9 en rechthebbende is bij de VI (nog) niet gekend als behorend tot specifieke sociale categorie
303325	E	Code facturation ≠ 9 et bénéficiaire appartient à catégorie sociale spécifique	Code facturering ≠ 9 en rechthebbende behoort tot specifieke sociale categorie
303327	R	Réservé (réforme de l’état)	Gereserveerd (staatshervorming)
303401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
303501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
303601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
303701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
303801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
303901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
304001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
304101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
304201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
304301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
304401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
304501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
304601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
304701	B	Date de l'accord prestation non numérique ou format erroné	Datum akkoord verstrekking niet numeriek of formaat foutief.
304703	R	Date de l'accord prestation non autorisée	Datum akkoord verstrekking niet toegelaten.
304712	R	Date de l’accord prestation différente de la date mentionnée dans l’ET 20 Z 20-21	Datum akkoord verstrekking verschillend van datum vermeld in R 20 Z 20-21.
304720	R	Date de l'accord prestation inconnue dans le fichier de l'O.A.	Datum akkoord verstrekking niet gekend in bestand V.I.
304801	B	Code transplantation non numérique	Code transplantatie niet numeriek.
304803	R	Code transplantation non autorisé	Code transplantatie niet toegelaten.
304901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
305001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
305101	B	Site hospitalier non numérique	Ziekenhuissite niet numeriek
305103	R	Site hospitalier non autorisé	Ziekenhuissite niet toegelaten
305104	B	2 premiers chiffres de la zone différents de zéro	Twee eerste cijfers van de zone verschillend van nul
305111	R-	Site hospitalier absent et ET 30 Z 52 ≠ 0	Ziekenhuissite afwezig en R 30 Z 52 ≠ 0
305112	R	Site hospitalier fait défaut, bien qu'il soit indispensable.	Ziekenhuissite ontbreekt terwijl ze noodzakelijk is.
305120	R	Site hospitalier inconnu dans le fichier de l’OA	Ziekenhuissite niet gekend in bestand VI
305201	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
305202	R-	Identification association bassin de soins avec check-digit erroné.	Identificatie associatie zorggebied met foutief controlecijfer.
305203	R-	Identification association bassin de soins non autorisée.	Identificatie associatie zorggebied niet toegelaten.
305204	B-	Premier chiffre de la zone différent de zéro.	Eerste cijfer van de zone verschillend van nul.
305220	R-	Identification association bassin de soins inconnue dans le fichier de l’OA.	Identificatie associatie zorggebied niet gekend in bestand VI.
305301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
305401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
305501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
305601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
305701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
305801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
305901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
309801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
309902	B	Chiffre de contrôle de l'enregistrement erroné	Controlecijfer van het record foutief.
400101	B	Type d'enregistrement non numérique	Recordtype niet numeriek.
400103	B	Type d'enregistrement non autorisé	Recordtype niet toegelaten.
400110	B	Enregistrement de type 40 non précédé par un enregistrement de type 20, 30 ou 40	Recordtype 40 niet voorafgegaan door een recordtype 20, 30 of 40.
400111	B	Enregistrement de type 40 non suivi par un enregistrement de type 40, 50 ou 80	Recordtype 40 niet gevolgd door een recordtype 40, 50 of 80.
400114	R-	Enregistrement rejeté parce qu'il manque une lecture de l'eID (ET21)	Record verworpen omdat er een lezing eID (RT21) ontbreekt	Type d'erreur en phase test + monitoring : E
400115	R	Enregistrement rejeté parce qu'il manque une lecture de l'eID (ET21) à la date attendue	Record verworpen omdat er een lezing eID (RT21) ontbreekt op de verwachte datum
400119	R	Enregistrement rejeté suite à une erreur dans un autre enregistrement faisant partie du bloc	Record verworpen om reden van fout in andere record die deel uitmaakt van dit geheel.
400129	R	Enregistrement rejeté suite à une erreur dans un enregistrement "montant par admission", "montant par jour" ou "intervention personnelle" de la journée d'entretien	Record verworpen om reden van fout in een record "bedrag per opname", "bedrag per dag" of "persoonlijk aandeel" van de ligdag.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage/Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs.
400130	R	Produit refusé - voir motif du refus dans courrier séparé	Product geweigerd - reden van weigering in apart schrijven.
400201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek.
400203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.
400210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.
400301	B	Norme prestation non numérique	Norm verstrekking niet numeriek.
400303	R	Norme prestation non autorisée	Norm verstrekking niet toegelaten.
400343	R	Norme prestation incompatible avec le pseudo-code catégorie médicament (ET 40 Z 4)	Norm verstrekking niet in overeenstemming met pseudo-code categorie geneesmiddel (R 40 Z 4).
400352	R	Norme prestation incompatible avec montant de l’intervention personnelle théorique (ET 40 Z 39)	Norm verstrekking niet in overeenstemming met bedrag theoretisch persoonlijk aandeel (R 40 Z 39).
400354	R	Norme prestation incompatible avec montant de l'intervention de l'assurance (ET 40 Z 19)	Norm verstrekking niet in overeenstemming met bedrag verzekeringstegemoetkoming (R 40 Z 19).
4003A0	R	Norme 1 incompatible avec montant de l’intervention personnelle théorique : ET 40 Z 39 ≠ 0 et ticket modérateur théorique déjà décompté précédemment	Norm 1 niet in overeenstemming met bedrag theoretisch persoonlijk aandeel : R 40 Z 39 ≠ 0 en theoretisch persoonlijk aandeel reeds eerder werd in mindering gebracht.
400401	B	Pseudo-code catégorie médicament ou code forfait non numérique	Pseudo-code categorie geneesmiddel of code forfait niet numeriek.
400402	R	Pseudo-code catégorie médicament ou code forfait avec check-digit erroné	Pseudo-code categorie geneesmiddel of code forfait met foutief controlecijfer.
400403	R	Pseudo-code catégorie médicament ou code forfait non autorisé	Pseudo-code categorie geneesmiddel of code forfait niet toegelaten.
400404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
400410	R	Pseudo-code catégorie médicament ou code forfait incompatible avec le type de facture	Pseudo-code categorie geneesmiddel of code forfait niet in overeenstemming met type factuur.
400414	R	Pseudo-code catégorie médicament ou code forfait incompatible avec le type d'enregistrement	Pseudo-code categorie geneesmiddel of code forfait niet in overeenstemming met recordtype.
400417	R	Facturation d’une préparation magistrale remboursable pas suivie d’enregistrement(s) de détail.	Facturatie van een vergoedbare magistrale bereiding niet gevolgd door detailrecord(s).
400418	R	L’enregistrement de détail non précédé par un pseudo-code préparation magistrale ou par un autre enregistrement de détail.	Detailrecord wordt niet voorafgegaan door een pseudo-code van magistrale bereiding of door een ander detailrecord.
400419	R	Pseudo-code 780673 ou 780942 (surcoût spécialité indisponible) non précédé d'un pseudo-code catégorie de spécialités.	Pseudo-code 780673 of 780942 (meerkost onbeschikbare specialiteit) niet voorafgegaan door een pseudo-categoriecode van specialiteiten.
400420	R	Pseudo-code catégorie médicament ou code forfait non valable à la date mentionnée dans l'ET 40 Z 5 et/ou ET 40 Z 6.	Pseudo-code categorie geneesmiddel of code forfait niet gekend op datum vermeld in R 40 Z 5 en/of R 40 Z 6.
400421	R	Pseudo-code catégorie médicament ou code forfait incompatible avec la mutualité de destination	Pseudo-code categorie geneesmiddel of code forfait niet in overeenstemming met ziekenfonds van bestemming.
400423	R	Produit déjà facturé	Product reeds gefactureerd.
400426	R	Forfait non autorisé car réadmission dans les 10 jours.	Forfait niet toegelaten wegens heropname binnen de 10 dagen.
400430	R	Produit refusé à la demande de l’établissement	Product geweigerd op aanvraag van de instelling.
400434	R	Produit "en attente" de traitement par le médecin-conseil	Product "in afwachting" van behandeling door de adviserend geneesheer.	Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs. Si le médecin conseil marque son accord pour la prestation, un paiement complémentaire suivra. / Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage. Als de adviserend geneesheer zijn akkoord geeft voor de verstrekking, zal een bijkomende betaling volgen.
400441	R	Pseudo-code catégorie médicament incompatible avec la qualité du bénéficiaire	Pseudo-code categorie geneesmiddel of code forfait niet in overeenstemming met hoedanigheid van rechthebbende.
400443	R	Pseudo-code catégorie médicament ou code forfait incompatible avec l'âge du bénéficiaire	Pseudo-code categorie geneesmiddel of code forfait niet in overeenstemming met leeftijd rechthebbende.
400446	R	Pseudo-code catégorie médicament incompatible avec l'accord délivré par le médecin-conseil	Pseudo-code categorie geneesmiddel niet in overeenstemming met toegestane akkoord van de adviserend geneesheer.
400450	R	Enregistrement honoraire pharmacien facturé sans l'enregistrement du matériel	Record honorarium apotheker gefactureerd zonder record materiaal.
400453	R	Pseudo-code catégorie médicament incompatible avec le code produit (ET 40 Z 40-41)	Pseudo-code categorie geneesmiddel niet in overeenstemming met code product (R 40 Z 40-41).
400455	R	(Pseudo-)code nomenclature incompatible avec le numéro de l'établissement de séjour (ET 20 Z 15)	(Pseudo-)nomenclatuurcodenummer onverenigbaar met nummer inrichting van verblijf (RT 20 Z 15)
400456	R	Pseudo-code catégorie médicament incompatible avec la cause du traitement	Pseudo-code categorie geneesmiddel of code forfait niet in overeenstemming met reden behandeling.
400459	R	Pseudo-code catégorie médicament incompatible avec le code forfait	Pseudo-code categorie geneesmiddel niet in overeenstemming met code forfait.
400469	R	Médicament déjà remboursé et le remboursement n’est autorisé qu’une fois par vie	Geneesmiddel reeds uitbetaald en de terugbetaling is slechts een keer per leven toegestaan.
400480	R	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
400481	R	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
4004A0	R	Pseudo-code catégorie médicament doit être = à la catégorie SA	Pseudo-code categorie geneesmiddel moet = aan categorie SA
4004A1	R	Pseudo-code catégorie médicament doit être = à la catégorie Sagc	Pseudo-code categorie geneesmiddel moet = aan categorie Sagc
4004A2	R	Pseudo-code catégorie médicament doit être = à la catégorie Sar	Pseudo-code categorie geneesmiddel moet = aan categorie Sar
4004A3	R	Pseudo-code catégorie médicament doit être = à la catégorie SB	Pseudo-code categorie geneesmiddel moet = aan categorie SB
4004A4	R	Pseudo-code catégorie médicament doit être = à la catégorie SBgc	Pseudo-code categorie geneesmiddel moet = aan categorie SBgc
4004A5	R	Pseudo-code catégorie médicament doit être = à la catégorie SBr	Pseudo-code categorie geneesmiddel moet = aan categorie SBr
4004A6	R	Pseudo-code catégorie médicament doit être = à la catégorie SC	Pseudo-code categorie geneesmiddel moet = aan categorie SC
4004A7	R	Pseudo-code catégorie médicament doit être = à la catégorie SCgc	Pseudo-code categorie geneesmiddel moet = aan categorie SCgc
4004A8	R	Pseudo-code catégorie médicament doit être = à la catégorie SCr	Pseudo-code categorie geneesmiddel moet = aan categorie SCr
4004A9	R	Pseudo-code catégorie médicament doit être = à la catégorie SCs	Pseudo-code categorie geneesmiddel moet = aan categorie SCs
4004B0	R	Pseudo-code catégorie médicament doit être = à la catégorie SCsgc	Pseudo-code categorie geneesmiddel moet = aan categorie SCsgc
4004B1	R	Pseudo-code catégorie médicament doit être = à la catégorie SCsr	Pseudo-code categorie geneesmiddel moet = aan categorie SCsr
4004B2	R	Pseudo-code catégorie médicament doit être = à la catégorie SCx	Pseudo-code categorie geneesmiddel moet = aan categorie SCx
4004B3	R	Pseudo-code catégorie médicament doit être = à la catégorie SCxgc	Pseudo-code categorie geneesmiddel moet = aan categorie SCxgc
4004B4	R	Pseudo-code catégorie médicament doit être = à la catégorie SCxr	Pseudo-code categorie geneesmiddel moet = aan categorie SCxr
4004B5	R	Pseudo-code catégorie médicament doit être = à la catégorie SD	Pseudo-code categorie geneesmiddel moet = aan categorie SD
4004B6	R	Pseudo-code catégorie doit être = à un pseudo-code moyens diagnostiques	Pseudo-code categorie moet = aan een pseudo-code diagnostische middelen
4004B7	R	Pseudo-code catégorie doit être = à un pseudo-code denrées alimentaires destinées à des fins médicales spéciales	Pseudo-code categorie moet = aan een pseudo-code voeding voor medisch verbruik
4004B8	R	Pseudo-code catégorie doit être = à un contraceptif remboursable femmes de < 21 ans	Pseudo-code categorie moet = aan een vergoedbare contraceptiva vrouwen < 21 jaar.
4004B9	R	Pseudo-code catégorie doit être = à un contraceptif non remboursable femmes de < 21 ans	Pseudo-code categorie moet = aan een niet-vergoedbare contraceptiva vrouwen < 21 jaar.
4004C0	R	Pseudo-code catégorie doit être = à un médicament à 85% ou 90% catégorie A, Agc, Ar	Pseudo-code categorie geneesmiddel moet = aan een geneesmiddel aan 85% of 90% categorie A, Agc, Ar.
4004C1	R	Pseudo-code catégorie doit être = à un médicament à 85% ou 90% catégorie B, Bgc,Br	Pseudo-code categorie geneesmiddel moet = aan een geneesmiddel aan 85% of 90% categorie B, Bgc,Br.
4004C2	R	Pseudo-code catégorie doit être = à un médicament à 85% ou 90% catégorie Fa	Pseudo-code categorie geneesmiddel moet = aan een geneesmiddel aan 85% of 90% categorie Fa.
4004C3	R	Pseudo-code catégorie doit être = à un médicament à 85% ou 90% catégorie Fb	Pseudo-code categorie geneesmiddel moet = aan een geneesmiddel aan 85% of 90% categorie Fb.
4004C4	R	Pseudo-code catégorie doit être = à un médicament à 85% ou 90% catégorie C, Cgc, Cr	Pseudo-code categorie geneesmiddel moet = aan een geneesmiddel aan 85% of 90% categorie C, Cgc, Cr.
4004C5	R	Pseudo-code catégorie doit être = à un médicament à 85% ou 90% catégorie CS, CSgc, CSr	Pseudo-code categorie geneesmiddel moet = aan een geneesmiddel aan 85% of 90% categorie CS, CSgc, CSr.
4004C6	R	Pseudo-code catégorie doit être = à un médicament à 85% ou 90% catégorie Cx, CXgc,CXr	Pseudo-code categorie geneesmiddel moet = aan een geneesmiddel aan 85% of 90% categorie Cx, CXgc,CXr.
4004K5	R	Prestation pour laquelle un trajet de soins est exigé	Verstrekking waarvoor een zorgtraject vereist is.
400501	B	Date premier jour facturé non numérique ou format erroné	Datum eerste gefactureerde dag niet numeriek of formaat foutief.
400503	R	Date premier jour facturé non autorisée	Datum eerste gefactureerde dag niet toegelaten.
400510	R	Date premier jour facturé postérieure à la date actuelle	Datum eerste gefactureerde dag groter dan huidige datum.
400511	R	Date premier jour facturé antérieure à la date d'admission (ET 20 Z 5)	Datum eerste gefactureerde dag kleiner dan datum van opname (R 20 Z 5).
400513	R	Date premier jour facturé postérieure à la date de sortie (ET 20 Z 6)	Datum eerste gefactureerde dag groter dan datum van ontslag (R 20 Z 6).
400514	R	Date premier jour facturé différent date admission (ET 20 Z 5) pour code forfait par admission	Datum eerste gefactureerde dag verschillend van opnamedatum (R 20 Z 5) voor code forfait per opname.
400516	R	Date premier jour facturé postérieure à la date de facturation (ET 20 Z 47)	Datum eerste gefactureerde dag groter dan datum van facturering (R 20 Z 47).
400522	R	CT1 - CT2 (ET 20 Z 27) à la date premier jour facturé différent du CT1 - CT2 dans le fichier de l'O.A.	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste gefactureerde dag verschillend van C.G.1 - C.G.2 in bestand V.I.
400523	R	CT1 - CT2 (ET 20 Z 27) à la date premier jour facturé différent du CT1 - CT2 mentionné dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation)	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste gefactureerde dag verschillend van C.G.1 - C.G.2 op het Carenet bericht 721900 of 730000 (of doc van opname).
400524	E	CT1 - CT2 (ET 20 Z 27) à la date premier jour facturé différent du CT1 - CT2 mentionné dans le fichier de l'O.A. ou dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation) et pas d'influence sur la facturation	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste gefactureerde dag verschillend van C.G.1 - C.G.2 in bestand V.I. of op het Carenet bericht 721900 of 730000 ( of doc van opname) en geen invloed op facturering.
400525	R	Date de prestation en dehors de la période d’engagement de paiement.	Datum prestatie buiten de periode van betalingsverbintenis.
400526	R	Bénéficiaire non hospitalisé à la date premier jour facturé	Rechthebbende niet opgenomen op datum eerste gefactureerde dag.
400540	R	Bénéficiaire non en règle à la date premier jour facturé	Rechthebbende niet in regel op datum eerste gefactureerde dag.
400541	R	Hospitalisation inconnue (pas de message Carenet 721xxx , pas de 721 bis)	Opname niet gekend (geen Carenet bericht 721xxx, geen 721 bis).
400542	R	Hospitalisation non reconnue (pas de message Carenet 723000, pas de 723)	Opname niet erkend (geen Carenet bericht 723000, geen 723).
400543	R	Fin d'hospitalisation absente (pas de message Carenet 727xxx, pas de 727)	Einde opname afwezig (geen Carenet bericht 727xxx, geen 727).
400544	R	Déjà remboursé (double facturation)	Reeds terugbetaald (dubbele facturering).
400545	R	Bénéficiaire hospitalisé à la date premier jour facturé (prestations ambulatoires)	Rechthebbende opgenomen op datum eerste gefactureerde dag (ambulante verstrekkingen).
400546	R	Période de péremption échue	Verjaringstermijn verstreken.
400547	R	Date premier jour facturé postérieure de plus d'1 mois par rapport au mois facturé (ET 10 Z 23)	Datum eerste gefactureerde dag meer dan 1 maand groter dan gefactureerde maand (R 10 Z 23).
400548	R	Date premier jour facturé incompatible avec la période de l'accord médecin-conseil	Datum eerste gefactureerde dag niet in overeenstemming met periode akkoord adviserend geneesheer.
400549	R	Patient décédé avant la date de délivrance.	Patiënt overleden vóór datum van aflevering.
400551	E	Date premier jour facturé ≥ 1/1/2008 et CT2 = 900 ou 901	Datum eerste gefactureerde dag ≥ 1/1/2008 en CG2 = 900 of 901
400555	R	Date premier jour facturé postérieure à la date de création (ET 10 Z 25-26)	Datum eerste gefactureerde dag groter dan datum van opstelling (R 10 Z 25-26)
400601	B	Date dernier jour facturé non numérique ou format erroné	Datum laatste gefactureerde dag niet numeriek of formaat foutief.
400603	R	Date dernier jour facturé non autorisée	Datum laatste gefactureerde dag niet toegelaten.
400610	R	Date dernier jour facturé postérieure à la date actuelle	Datum laatste gefactureerde dag groter dan huidige datum.
400611	R	Date dernier jour facturé antérieure à la date d'admission (ET 20 Z 5)	Datum laatste gefactureerde dag kleiner dan datum van opname (R 20 Z 5).
400612	R	Date dernier jour facturé antérieure à la date premier jour facturé	Datum laatste gefactureerde dag kleiner dan datum eerste gefactureerde dag.
400613	R	Date dernier jour facturé postérieure à la date de sortie (ET 20 Z 6)	Datum laatste gefactureerde dag groter dan datum van ontslag (R 20 Z 6).
400614	R	Date dernier jour facturé différent date admission (ET 20 Z 5) pour code forfait par admission	Datum laatste gefactureerde dag verschillend van opnamedatum (R 20 Z 5) voor code forfait per opname.
400618	R	Période entre la date premier jour facturé et la date dernier jour facturé trop longue	Periode tussen eerste gefactureerde dag en de laatste gefactureerde dag te lang.
400622	R	CT1 - CT2 (ET 20 Z 27) à la date dernier jour facturé différent du CT1 - CT2 dans le fichier de l'O.A.	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste gefactureerde dag verschillend van C.G.1 - C.G.2 in bestand V.I.
400623	R	CT1 - CT2 (ET 20 Z 27) à la date dernier jour facturé différent du CT1 - CT2 mentionné dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation)	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste gefactureerde dag verschillend van C.G.1 - C.G.2 op het Carenet bericht 721900 of 730000 (of doc van opname).
400624	E	CT1 - CT2 (ET 20 Z 27) à la date dernier jour facturé différent du CT1 - CT2 mentionné dans le fichier de l'O.A. ou dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation) et pas d'influence sur la facturation	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste gefactureerde dag verschillend van C.G.1 - C.G.2 in bestand V.I. of op het Carenet bericht 721900 of 730000 (of doc van opname) en geen invloed op facturering.
400625	R	Date de prestation en dehors de la période d’engagement de paiement.	Prestatiedatum buiten de periode van betalingsverbintenis.
400626	R	Bénéficiaire non hospitalisé à la date dernier jour facturé	Rechthebbende niet opgenomen op datum laatste gefactureerde dag.
400640	R	Bénéficiaire non en règle à la date dernier jour facturé	Rechthebbende niet in regel op datum laatste gefactureerde dag.
400641	R	Hospitalisation inconnue (pas de message Carenet 721xxx, pas de 721bis)	Opname niet gekend (geen Carenet bericht 721xxx, geen 721 bis).
400642	R	Hospitalisation non reconnue (pas de message Carenet 723000, pas de 723)	Opname niet erkend (geen Carenet bericht 723000, geen 723).
400643	R	Fin d'hospitalisation absente (pas de message Carenet 727xxx, pas de 727)	Einde opname afwezig (geen Carenet bericht 727xxx, geen 727).
400644	R	Déjà remboursé (double facturation)	Reeds terugbetaald (dubbele facturering).
400645	R	Bénéficiaire hospitalisé à la date dernier jour facturé (prestations ambulatoires)	Rechthebbende opgenomen op datum laatste gefactureerde dag (ambulante verstrekkingen).
400646	R	Période de péremption échue	Verjaringstermijn verstreken.
400647	R	Date dernier jour facturé postérieure de plus d'1 mois par rapport au mois facturé (ET 10 Z 23)	Datum laatste gefactureerde dag meer dan 1 maand groter dan gefactureerde maand (R 10 Z 23).
400648	R	Date dernier jour facturé incompatible avec la période de l'accord médecin conseil	Datum laatste gefactureerde dag niet in overeenstemming met periode akkoord adviserend geneesheer.
400649	R	Patient décédé avant la date de prestation	Patiënt overleden voor prestatiedatum.
400651	R	Période de prestation incompatible avec le (pseudo-)code nomenclature (antibioprophylaxie (pour séjours débutant avant le 01/07/2006))	Periode van verstrekking niet in overeenstemming met (pseudo-)nomenclatuur-codenummer (antibioprofylaxie (voor verblijven die beginnen vóór 01/07/2006)).
400656	R	Période de prestation à scinder suite à la modification relative aux conventions internationales	Prestatieperiode te splitsen, gevolg van de wijziging met betrekking tot de internationale verdragen.
400701	B	Numéro mutualité d'affiliation non numérique	Nummer ziekenfonds van aansluiting niet numeriek.
400703	R	Numéro mutualité d'affiliation non autorisé	Nummer ziekenfonds van aansluiting niet toegelaten.
400712	R	Numéro mutualité d'affiliation différent de l'ET 20 Z 7. Ce code erreur ne s'applique pas aux unions nationales 2, 4 et 5	Nummer ziekenfonds van aansluiting verschillend van R 20 Z 7. Deze foutcode is niet van toepassing voor landsbonden 2, 4 en 5.
400742	R	Bénéficiaire non connu à la mutualité d'affiliation.	Rechthebbende niet gekend in ziekenfonds van aansluiting
400801	B	Numéro d'identification du bénéficiaire non numérique.	Identificatienummer rechthebbende niet numeriek.
400802	R	Numéro d'identification du bénéficiaire avec check-digit erroné	Identificatienummer rechthebbende met foutief controlecijfer.
400803	R	Numéro d'identification du bénéficiaire non autorisé	Identificatienummer rechthebbende niet toegelaten.
400810	R	Numéro d'identification du bénéficiaire absent	Identificatienummer rechthebbende afwezig.
400812	F	Numéro d'identification du bénéficiaire différent de celui de l'ET 20 Z 8	Identificatienummer rechthebbende verschillend van dit in R 20 Z 8.
400813	R	Numéro d'identification du bénéficiaire = numéro d’inscription à la sécurité sociale et ET 20 et 80 Z 32 ≠ 1.	Identificatienummer rechthebbende = inschrijvingsnummer bij de sociale zekerheid en Z 32 R 20 en R 80 ≠ 1.
400814	R	Numéro d'identification du bénéficiaire = numéro d'affiliation à l'OA et ET 20 et 80 Z 32 ≠ 0.	Identificatienummer rechthebbende = aansluitingsnummer bij de VI en Z 32 R 20 en R 80 ≠ 0.
400820	R	Bénéficiaire inconnu dans le fichier de l'O.A.	Rechthebbende niet gekend in bestand V.I.
400840	E	Bénéficiaire non en règle (gros risques et/ou petits risques) pour la période facturée	Rechthebbende niet in regel (grote risico's en/of kleine risico's) voor de gefactureerde periode.
400841	E	Bénéficiaire non en règle (petits risques) pour la période facturée	Rechthebbende niet in regel (kleine risico's) voor de gefactureerde periode.
400843	R	Bénéficiaire non en règle et la carte SIS n'est pas valable	Rechthebbende niet in regel en SIS-kaart ongeldig.
400861	E	Bénéficiaire sanctionné	Rechthebbende gesanctioneerd.
400901	B	Code sexe bénéficiaire non numérique	Code geslacht rechthebbende niet numeriek.
400903	R	Code sexe bénéficiaire non autorisé	Code geslacht rechthebbende niet toegelaten.
400912	R	Code sexe bénéficiaire différent de celui de l'ET 20 Z 9	Code geslacht rechthebbende verschillend van die in R 20 Z 9.
400921	R	Code sexe inconnu pour ce bénéficiaire (ET 40 Z 8)	Code geslacht rechthebbende niet gekend voor deze rechthebbende (R 40 Z 8).
401001	B	Code accouchement non numérique	Code bevalling niet numeriek.
401003	R	Code accouchement non autorisé	Code bevalling niet toegelaten.
401012	R	code accouchement incompatible avec le type de facture	Code bevalling niet in overeenstemming met type factuur.
401101	B	Référence numéro de compte financier non numérique	Verwijzing financieel rekeningnummer niet numeriek.
401103	B	Référence numéro de compte financier non autorisée	Verwijzing financieel rekeningnummer niet toegelaten.
401110	B	Référence numéro de compte financier incohérent avec la valeur dans la zone code indice (l'ET 10 Z 3)	Verwijzing financieel rekeningnummer niet in overeenstemming met de waarde in de zone indexcode (R 10 Z 3).
401111	R	La référence numéro de compte financier réfère à un compte financier et ce compte financier n’est pas mentionné dans l’enregistrement 10	De verwijzing financieel rekeningnummer verwijst naar een financiële rekening en deze financiële rekening werd niet vermeld in recordtype 10.
401201	B	Contenu zone différent de zéro et ET 40 Z 5 < 20230701	Inhoud zone verschillend van nul en R 40 Z 5 < 20230701.
401203	B	Indication médication dans le cadre de la lecture eID non autorisée	Aanduiding medicatie in kader van lectuur eID niet toegelaten
401204	B	Indication médication dans le cadre de la lecture eID non numérique et ET 40 Z 5 ≥ 20230701	Aanduiding medicatie in kader van lectuur eID niet numeriek en R 40 Z 5 ≥ 20230701
401301	B	Code service non numérique	Dienstcode niet numeriek.
401303	R	Code service non autorisé	Dienstcode niet toegelaten.
401304	B	Dernier chiffre de la zone différent de zéro (exception : 002)	Laatste cijfer van de zone verschillend van nul (uitzondering : 002).
401311	R	Code service incompatible avec la mutualité de destination (ET 20 Z 18)	Dienstcode niet in overeenstemming met ziekenfonds van bestemming (R 20 Z 18).
401312	R	Code service incompatible avec le type de facture	Dienstcode niet in overeenstemming met type factuur.
401320	R	Code service n'existe pas pour l'établissement dont le numéro est repris dans l'ET 20 Z 15	Dienstcode niet gekend voor de inrichting waarvan het nummer opgenomen is in R 20 Z 15.
401321	R	Code service incompatible avec dossier administratif : message Carenet 721xxx , 725xxx (ou doc 721bis, 723 et 727)	Dienstcode niet in overeenstemming met administratief dossier : Carenet bericht 721xxx, 725xxx (of doc 721bis, 723 en 727).
401322	R	Code service erroné : changement de service au cours de la période de délivrance (enregistrement doit être scindé)	Dienstcode foutief : verandering van dienst tijdens periode van aflevering (record moet gesplitst worden).
401349	R	Code service incompatible avec le (pseudo-)code nomenclature.	Dienstcode niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
401401	B	Lieu de prestation non numérique	Plaats van verstrekking niet numeriek.
401402	R	Lieu de prestation avec check-digit erroné	Plaats van verstrekking met foutief controlecijfer.
401403	R	Lieu de prestation non autorisé	Plaats van verstrekking niet toegelaten.
401404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
401412	R	Lieu de prestation différent du numéro dans l'ET 20 Z 14	Plaats van verstrekking verschillend van nummer vermeld in R 20 Z 14.	Exception/uitzondering : Médicaments forfaitarisés délivrés à un patient hospitalisé dans un hôpital aigu (forfaitarisation) par un hôpital psychiatrique ou chronique (hors forfaitarisation)/Geneesmiddelen afgeleverd aan een patiënt gehospitaliseerd in een acuut ziekenhuis (forfaitarisering) door een psychiatrisch of chronisch ziekenhuis (buiten forfaitarisering)
401413	R	Lieu de prestation différent du numéro dans l'ET 10 Z 14	Plaats van verstrekking verschillend van nummer vermeld in R 10 Z 14.	Exception/uitzondering : Médicaments forfaitarisés délivrés à un patient hospitalisé dans un hôpital aigu (forfaitarisation) par un hôpital psychiatrique ou chronique (hors forfaitarisation)/Geneesmiddelen afgeleverd aan een patiënt gehospitaliseerd in een acuut ziekenhuis (forfaitarisering) door een psychiatrisch of chronisch ziekenhuis (buiten forfaitarisering)
401420	R	Lieu de prestation inconnu dans le fichier de l'O.A.	Plaats van verstrekking niet gekend in bestand V.I.
401440	R	Lieu de prestation incompatible avec le (pseudo-) code nomenclature	Plaats van verstrekking niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
4014C5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 561	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 561.
4014C6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 562	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 562.
4014C7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 563	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 563.
4014C8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 564	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 564.
4014C9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 565 à 569	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 565 tot 569.
4014G3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 140 ou 141	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 140 of 141.
4014H0	R	Lieu de prestation incompatible avec (pseudo-)code nomenclature = hôpital	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = ziekenhuis.
4014H2	R	Lieu de prestation incompatible avec (pseudo-)code nomenclature = office de tarification agréé	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = erkende tariferingsdienst
401501	B	Numéro d'identification convention / établissement de séjour non numérique	Identificatienummer overeenkomst / inrichting van verblijf niet numeriek.
401502	R	Numéro d'identification convention / établissement de séjour avec check-digit erroné	Identificatienummer overeenkomst / inrichting van verblijf met foutief controlecijfer.
401503	R	Numéro d'identification convention / établissement de séjour non autorisé	Identificatienummer overeenkomst / inrichting van verblijf niet toegelaten.
401504	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
401510	R	Numéro d'identification convention / établissement de séjour incompatible avec le type de facture	Identificatienummer overeenkomst / inrichting van verblijf niet in overeenstemming met type factuur.
401520	R	Numéro d'identification convention / établissement de séjour inconnu dans le fichier de l'O.A.	Identificatienummer overeenkomst / inrichting van verblijf niet gekend in bestand V.I.
401540	R	Numéro d'identification convention / établissement de séjour incompatible avec le (pseudo-)code nomenclature	Identificatienummer overeenkomst / inrichting van verblijf niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
401601	B	Médicaments gratuis non numérique	Gratis geneesmiddelen niet numeriek.
401603	R	Médicaments gratuits non autorisé	Gratis geneesmiddelen niet toegelaten.
401612	R	Médicaments gratuits = 1 et une des zones montant (ET 40 Z 19, Z 27, Z 30-31 ou Z 39) ≠ 0	Gratis geneesmiddelen = 1 en één van de zones bedrag (R 40 Z 19, Z 27, Z 30-31 of Z 39) ≠ 0.
401701	B	Prestation relative non numérique	Betrekkelijke verstrekking niet numeriek.
401702	R	Prestation relative avec check-digit erroné	Betrekkelijke verstrekking met foutief controlecijfer.
401703	R	Prestation relative non autorisée	Betrekkelijke verstrekking niet toegelaten.
401704	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
401720	R	Prestation relative inconnue dans le fichier de l'O.A.	Betrekkelijke verstrekking niet gekend in bestand V.I.
401721	R	Prestation relative non facturée	Betrekkelijke verstrekking niet gefactureerd.
401740	R	Prestation relative absente	Betrekkelijke verstrekking afwezig.
401742	R	Prestation relative incompatible avec le code sexe du bénéficiaire	Betrekkelijke verstrekking niet in overeenstemming met code geslacht rechthebbende.
401743	R	Prestation relative incompatible avec l'âge du bénéficiaire	Betrekkelijke verstrekking niet in overeenstemming met leeftijd rechthebbende.
401753	R	Prestation relative incompatible avec le pseudo-code catégorie médicament ou la prestation relative incompatible avec le code forfait prophylaxie (pour séjours débutant avant le 01/07/2006).	Betrekkelijke verstrekking niet in overeenstemming met pseudo-code categorie geneesmiddel of code profylaxieforfait (voor verblijven die beginnen vóór 01/07/2006).
401901	B	Montant intervention de l'assurance non numérique	Bedrag verzekeringstegemoetkoming niet numeriek.
401903	R	Montant intervention de l'assurance non autorisé	Bedrag verzekeringstegemoetkoming niet toegelaten.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
401905	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
401906	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
401913	R	Montant de l’intervention de l’assurance ≠ 0 et ET 40 Z 4 = 0750212.	Bedrag verzekeringstegemoetkoming ≠ 0 en R 40 Z 4 = 0750212.
401940	R	Montant intervention de l'assurance erroné.	Bedrag verzekeringstegemoetkoming niet juist.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
401942	R	Montant tarifé incompatible avec le pseudo-code catégorie médicament ou le code forfait	Getarifeerd bedrag niet in overeenstemming met pseudo-code categorie geneesmiddel of code forfait.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
401943	R	Montant intervention de l'assurance erroné sans communication d’engagement de paiement.	Bedrag verzekeringstegemoetkoming niet juist, zonder mededeling betalingsverbintenis.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
401944	R	Montant intervention de l'assurance erroné avec communication d’engagement de paiement.	Bedrag verzekeringstegemoetkoming niet juist, met mededeling betalingsverbintenis.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
401948	R	Montant intervention de l'assurance interdit avec ET 40 Z 98 = 1 ou 2	Bedrag verzekeringstegemoetkoming verboden met R 40 Z 98 = 1 of 2.
4019A0	R	Réadmission dans les 10 jours et intervention de l'assurance non réduite	Heropname binnen 10 dagen en verzekeringstegemoetkoming niet verminderd.
4019A1	R	Pas de réadmission dans les 10 jours et intervention de l'assurance réduite	Geen heropname binnen 10 dagen en verzekeringstegemoetkoming verminderd.
402001	B	Date de prescription non numérique ou format erroné	Datum voorschrift niet numeriek of formaat foutief.
402003	R	Date de prescription non autorisée	Datum voorschrift niet toegelaten.
402201	B	Nombre d'unités non numérique	Aantal eenheden niet numeriek.
402203	R	Nombre d'unités non autorisé	Aantal eenheden niet toegelaten.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
402205	B	Première position de la zone différente de + ou -	Eerste positie van de zone verschillend van + of -.
402206	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
402212	R	Signe nombre d'unités incompatible avec le signe de la zone montant intervention de l'assurance (ET 40 Z 19)	Teken aantal eenheden niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 40 Z 19).	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
402241	R	Nombre d'unités doit être égal à 1	Aantal eenheden moet gelijk zijn aan 1.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
402243	R	Nombre d'unités élevé improbable	Onwaarschijnlijk groot aantal eenheden.
402248	R	Zone non négative et il s'agit d'une note de crédit	Zone niet negatief en het gaat om een kredietnota.
402255	R	Nombre maximum de prestations dépassé pendant la période facturée.	Maximum aantal verstrekkingen overschreden tijdens de gefactureerde periode.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
402301	B	Unité non numérique	Eenheid niet numeriek.
402303	R	Unité non autorisée	Eenheid niet toegelaten.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
402353	R	Unité incompatible avec le pseudo-code catégorie	Eenheid niet in overeenstemming met pseudo-code categorie.	Deze foutcode mag (voorlopig) niet gebruikt worden voor magistrale bereidingen
402401	B	Numéro d'identification du prescripteur non numérique	Identificatienummer voorschrijver niet numeriek.
402402	R	Numéro d'identification du prescripteur avec check-digit erroné	Identificatienummer voorschrijver met foutief controlecijfer.
402403	R	Numéro d'identification du prescripteur non autorisé	Identificatienummer voorschrijver niet toegelaten.
402404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
402420	R	Numéro d'identification du prescripteur inconnu dans le fichier de l'O.A.	Identificatienummer voorschrijver niet gekend in bestand V.I.
402421	R	Numéro d'identification du prescripteur clôturé ou sanction à la date de prescription	Identificatienummer voorschrijver afgesloten of sanctie op datum voorschrift.
402422	R	Code qualification inconnu pour ce prescripteur à la date de prescription	Kwalificatiecode niet gekend voor voorschrijver op datum voorschrift.
402440	R	Prescripteur non habilité à la date de prescription	Voorschrijver niet bevoegd op datum voorschrift.
402441	R	Zone = 0 et il s'agit des médicaments délivrés à des patients non hospitalisés, à l'exception des codes 0751015, 0750116, 0960293, 0960374, 0960396, 0961015	Zone = 0 en het betreft geneesmiddelen afgeleverd aan niet gehospitaliseerde rechthebbenden, met uitzondering van de codes 0751015, 0750116, 0960293, 0960374, 0960396, 0961015.
402601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
402701	B	Montant intervention personnelle non numérique	Bedrag persoonlijk aandeel niet numeriek.
402703	R	Montant intervention personnelle non autorisé	Bedrag persoonlijk aandeel niet toegelaten.
402705	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
402706	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
402712	R	Signe intervention personnelle incompatible avec le signe de la zone montant intervention de l'assurance (ET 40 Z 19)	Teken persoonlijk aandeel niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 40 Z 19).
402713	R	Quote-part personnelle ≠ 0 et ET 40 Z 4 = 0750212.	Bedrag persoonlijk aandeel ≠ 0 en R 40 Z 4 = 0750212.
402740	S	Montant intervention personnelle réglementaire patient trop bas ou nul et ET 40 Z 33 = 0	Reglementair bedrag persoonlijk aandeel patiënt te laag of nul en R 40 Z 33 = 0.
402741	R	Montant intervention personnelle incorrect	Bedrag persoonlijk aandeel niet juist.
402742	R	Montant intervention personnelle trop élevé	Bedrag persoonlijk aandeel te hoog.
402744	S	Montant intervention personnelle correct et ET 40 Z 33 = 1	Bedrag persoonlijk aandeel juist en R 40 Z 33 = 1.
402746	R	Montant intervention personnelle interdit avec ET 40 Z 33 = 2, 9	Bedrag persoonlijk aandeel verboden met R 40 Z 33 = 2, 9.
402748	R	Montant intervention personnelle interdit avec ET 40 Z 98 = 1 ou 2	Bedrag persoonlijk aandeel verboden met R 40 Z 98 = 1 of 2.
402901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
403001	B	Montant supplément non numérique	Bedrag supplement niet numeriek.
403003	R	Montant supplément non autorisé	Bedrag supplement niet toegelaten.
403005	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
403006	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
403012	R	Signe du montant supplément est incompatible avec le signe de la zone montant intervention de l'assurance (ET 40 Z 19)	Teken bedrag supplement niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 40 Z 19).
403040	S	Montant supplément erroné	Bedrag supplement niet juist.
403042	S	Montant supplément est supérieur au maximum autorisé	Bedrag supplement overschrijdt toegelaten maximum.
403049	R	Montant supplément ≠ 0 et ET 40 Z 33 = 9 et type facture (ET 20 Z 10) = 1 ou 5	Bedrag supplement ≠ 0 en R 40 Z 33 = 9 en type factuur (R 20 Z 10) = 1 of 5.
403201	B	Exception tiers payant non numérique	Uitzondering derdebetalersregeling niet numeriek.
403203	R	Exception tiers payant non autorisée	Uitzondering derdebetalersregeling niet toegelaten.
403204	B	Contenu zone différent de zéro et ET 40 Z 5 ≥ 20150101	Inhoud zone verschillend van nul en R 40 Z 5 ≥ 20150101.
403221	R	Il s'agit d'une exception à l'interdiction du règlement tiers payant mais l'attestation n'est pas fournie avec la facture papier	Het betreft een uitzondering op verbod tot derdebetalersregeling maar het attest wordt niet meegeleverd met de papieren factuur.
403240	R	La mention de l'exception à l'interdiction du règlement tiers payant fait défaut	Melding van uitzondering op verbod tot derdebetalersregeling ontbreekt.
403301	B	Code facturation non numérique	Code facturering niet numeriek.
403303	R	Code facturation non autorisé	Code facturering niet toegelaten.
403322	R	Code facturation = 6 mais pas de reconnaissance ‘interné placé’ connue à l’OA	Code facturering = 6 maar geen erkenning 'geplaatste geïnterneerde' gekend bij de VI.
403323	R	Code facturation ≠ 6 et reconnaissance ‘interné placé’ connue à l’OA	Code facturering ≠ 6 en erkenning 'geplaatste geïnterneerde' gekend bij de VI.
403324	E	Code facturation = 9 et bénéficiaire n'est pas (encore) connu de l'OA comme appartenant à catégorie sociale spécifique	Code facturering = 9 en rechthebbende is bij de VI (nog) niet gekend als behorend tot specifieke sociale categorie
403325	E	Code facturation ≠ 9 et bénéficiaire appartient à catégorie sociale spécifique	Code facturering ≠ 9 en rechthebbende behoort tot specifieke sociale categorie
403326	R	Code facturation = 9 et il s'agit d'une prestation pour un nouveau-né (ET40 Z10 = 2, 3, 4 ou 5)	Code facturering = 9 en het gaat om een prestatie van een pasgeborene (R40 Z10 = 2, 3, 4 of 5)
403327	R	Réservé (réforme de l’état)	Gereserveerd (staatshervorming)
403328	E	Code facturation = 9 et il s'agit d'un médicament non remboursable	Code facturering = 9 en het gaat om een niet-vergoedbaar geneesmiddel
403401	B	Code exception prophylaxie (pour séjours débutant avant le 01/07/2006) non numérique	Code uitzondering profylaxie (voor verblijven die beginnen vóór 01/07/2006) niet numeriek.
403403	R	Code exception prophylaxie (pour séjours débutant avant le 01/07/2006) non autorisé	Code uitzondering profylaxie (voor verblijven die beginnen vóór 01/07/2006) niet toegelaten.
403601	B	Flag DCI non numérique	Flag INN niet numeriek.
403603	R	Flag DCI non autorisé	Flag INN niet toegelaten.
403701	B	Code forme galénique non numérique	Code galenische vorm niet numeriek.
403703	R	Code forme galénique non autorisé	Code galenische vorm niet toegelaten.
403753	R	Code forme galénique incompatible avec le pseudo-code catégorie	Code galenische vorm niet in overeenstemming met pseudo-code categorie.
403801	B	Numéro de l'office de tarification non numérique	Nummer tariferingsdienst niet numeriek.
403802	R	Numéro de l'office de tarification avec check-digit erroné	Nummer tariferingsdienst met foutief controlecijfer.
403803	R	Numéro de l'office de tarification non autorisé	Nummer tariferingsdienst niet toegelaten.
403804	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
403840	R	Numéro de l'office de tarification absent	Nummer tariferingsdienst afwezig.
403901	B	Montant intervention personnelle théorique patient non numérique	Theoretisch persoonlijk aandeel patiënt niet numeriek.
403903	R	Montant intervention personnelle théorique patient non autorisé	Theoretisch persoonlijk aandeel patiënt niet toegelaten.
403905	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
403906	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
403912	R	Signe de l'intervention personnelle théorique patient incompatible avec le signe de la zone montant intervention de l'assurance (ET 40 Z 19)	Teken theoretisch persoonlijk aandeel patiënt niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 40 Z 19).
403940	R	Montant intervention personnelle théorique patient erroné	Bedrag theoretisch persoonlijk aandeel patiënt niet juist.
403948	R	Montant intervention personnelle théorique interdit avec ET 40 Z 98 = 1 ou 2	Bedrag theoretisch persoonlijk aandeel verboden met R 40 Z 98 = 1 of 2.
404001	B	Numéro d'identification du produit non numérique	Identificatienummer product niet numeriek.
404002	R	Numéro d'identification du produit avec check-digit erroné	Identificatienummer product met foutief controlecijfer.
404003	R	Numéro d'identification du produit non autorisé	Identificatienummer product niet toegelaten.
404004	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
404020	R	Numéro d'identification du produit inconnu dans le fichier de l'O.A.	Identificatienummer product niet gekend in bestand V.I.
404040	R	Numéro d'identification du produit absent et il ne s'agit pas de préparations magistrales délivrées aux patients ambulants, ni de forfaits	Identificatienummer product afwezig en het gaat niet om magistrale bereidingen afgeleverd aan ambulante patiënten, noch om forfaits.
404042	R	Numéro d'identification du produit incompatible avec le code sexe du bénéficiaire	Identificatienummer product niet in overeenstemming met code geslacht rechthebbende.
404043	R	Numéro d'identification du produit incompatible avec l'âge du bénéficiaire	Identificatienummer product niet in overeenstemming met leeftijd rechthebbende.
404046	R	Numéro d'identification du produit pour lequel un accord médical est requis et cet accord fait défaut	Identificatienummer product waarvoor akkoord adviserend geneesheer vereist is en dit akkoord ontbreekt.
404047	R	Numéro d'identification du produit non remboursable (le délai de renouvellement n'est pas atteint)	Identificatienummer product niet terugbetaalbaar (vernieuwingstermijn niet bereikt).
404048	R	Numéro d'identification du produit incompatible avec l'accord délivré par le médecin-conseil	Identificatienummer product niet in overeenstemming met toegestane akkoord van de adviserend geneesheer.
404049	R	Numéro d’identification du produit pour lequel un accord médical est requis et cet accord a été refusé	Identificatienummer product waarvoor een akkoord adviserend geneesheer vereist is en dit akkoord is geweigerd.
404055	R	Quantité maximum dépassée pendant la période facturée	Maximum hoeveelheid overschreden tijdens de gefactureerde periode.
404056	R	Numéro d'identification du produit incompatible avec la cause du traitement	Identificatienummer product niet in overeenstemming met reden van behandeling.
4040K0	R	Numéro d’identification du produit pour lequel un accord préalable est refusé par le médecin-conseil	Identificatienummer product waarvoor een voorafgaandelijk akkoord geweigerd is door de adviserend geneesheer.
4040K2	R	Numéro d’identification du produit pour lequel une demande préalable fait défaut	Identificatienummer product waarvoor een voorafgaandelijk akkoord ontbreekt
4040K3	R	Numéro d’identification du produit pour lequel une notification au médecin-conseil ou une motivation médicale fait défaut	Identificatienummer product waarvoor een kennisgeving aan de adviserend geneesheer of een medische motivatie ontbreekt.
4040K4	R	Numéro d’identification du produit refusé par le médecin-conseil	Identificatienummer product geweigerd door de adviserend geneesheer.
404210	R	Libellé du produit absent et numéro d'identification du produit = 07799992, 07799984 ou 07799976 ou (pseudo-) code nomenclature = 0960374-0960385 ou 0960396-0960400	Omschrijving product afwezig en identificatienummer product = 07799992, 07799984 of 07799976 of (pseudo-) nomenclatuurcode = 0960374-0960385 of 0960396-0960400
404211	S	Libellé du produit présent et numéro d'identification du produit ≠ 07799992, 07799984 ou 07799976 et (pseudo-) code nomenclature ≠ 0960374-0960385 et ≠ 0960396-0960400	Omschrijving product aanwezig en identificatienummer product ≠ 07799992, 07799984 of 07799976 en (pseudo-)nomenclatuurcode ≠ 0960374-0960385 en ≠ 0960396-0960400
404601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
404701	B	Date de l'accord prestation non numérique ou format erroné	Datum akkoord verstrekking niet numeriek of formaat foutief.
404703	R	Date de l'accord prestation non autorisée	Datum akkoord verstrekking niet toegelaten.
404711	R	Date de l’accord prestation = 0 pour "médicament accord médecin conseil" alors que ET 40 Z 39 ≠ 0	Datum akkoord verstrekking = 0 voor "geneesmiddel akkoord adviserend geneesheer" terwijl R 40 Z 39 ≠ 0.
404720	R	Date de l'accord prestation inconnue dans le fichier de l'O.A.	Datum akkoord verstrekking niet gekend in bestand V.I.
404801	B	Code transplantation non numérique	Code transplantatie niet numeriek.
404803	R	Code transplantation non autorisé	Code transplantatie niet toegelaten.
404901	B	Numéro du pharmacien titulaire non numérique	Nummer apotheker titularis niet numeriek.
404902	R	Numéro du pharmacien titulaire avec check-digit erroné	Nummer apotheker titularis met foutief controlecijfer.
404903	R	Numéro du pharmacien titulaire non autorisé	Nummer apotheker titularis niet toegelaten.
404904	B	Premier chiffre de la zone différent de zéro.	Eerste cijfer van de zone verschillend van nul.
404920	R	Numéro du pharmacien titulaire inconnu dans le fichier de l'O.A.	Nummer apotheker titularis niet gekend in bestand V.I.
404921	R	Numéro du pharmacien titulaire clôturé ou sanction.	Nummer apotheker titularis afgesloten of sanctie.
404922	R	Code qualification inconnu pour ce prestataire à la date de prestation.	Kwalificatiecode niet gekend voor verstrekker op datum van verstrekking.
404940	R	Dispensateur n'est pas pharmacien titulaire.	Verstrekker is geen apotheker-titularis.
405001	B	Année de naissance non numérique	Geboortejaar niet numeriek.
405003	R	Année de naissance non autorisée	Geboortejaar niet toegelaten.
405010	R	Année de naissance postérieure à la date actuelle	Geboortejaar groter dan huidige datum.
405101	B	Site hospitalier non numérique	Ziekenhuissite niet numeriek
405103	R	Site hospitalier non autorisé	Ziekenhuissite niet toegelaten
405104	B	2 premiers chiffres de la zone différents de zéro	Twee eerste cijfers van de zone verschillend van nul
405111	R-	Site hospitalier absent et ET 40 Z 52 ≠ 0	Ziekenhuissite afwezig en R 40 Z 52 ≠ 0
405120	R	Site hospitalier inconnu dans le fichier de l’OA	Ziekenhuissite niet gekend in bestand VI
405201	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
405202	R-	Identification association bassin de soins avec check-digit erroné.	Identificatie associatie zorggebied met foutief controlecijfer.
405203	R-	Identification association bassin de soins non autorisée.	Identificatie associatie zorggebied niet toegelaten.
405204	B-	Premier chiffre de la zone différent de zéro.	Eerste cijfer van de zone verschillend van nul.
405220	R-	Identification association bassin de soins inconnue dans le fichier de l’OA.	Identificatie associatie zorggebied niet gekend in bestand VI.
405301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
405401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
405501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
405601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
405701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
405801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
405901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
409801	B	Contenu zone différent de zéro et ET 10 Z 22-23 < 0201609	Inhoud zone verschillend van nul en R 10 Z 22-23 < 0201609.
409803	R	Flag tva non autorisé	Flag btw niet toegelaten.
409804	B	Flag tva non numérique	Flag btw niet numeriek.
409902	B	Chiffre de contrôle de l'enregistrement erroné	Controlecijfer van het record foutief.
500101	B	Type d'enregistrement non numérique	Recordtype niet numeriek.
500103	B	Type d'enregistrement non autorisé	Recordtype niet toegelaten.
500110	B	Enregistrement de type 50 non précédé par un enregistrement de type 20, 30, 40, 50, 51 ou 52	Recordtype 50 niet voorafgegaan door een recordtype 20, 30, 40, 50, 51 of 52.
500111	B	Enregistrement de type 50 non suivi par un enregistrement de type 50, 51, 52 ou 80	Recordtype 50 niet gevolgd door een recordtype 50, 51, 52 of 80.
500112	R	Enregistrement de type 52 avec les données de lecture du document d’identité fait défaut alors qu'il est indispensable	Recordtype 52 met de leesgegevens van identiteitsdocument ontbreekt terwijl het noodzakelijk is.
500113	R	Enregistrement de type 52 avec numéro appareil fait défaut alors qu'il est indispensable.	Recordtype 52 met nummer toestel ontbreekt terwijl het noodzakelijk is.
500114	R-	Enregistrement rejeté parce qu'il manque une lecture de l'eID (ET21).	Record verworpen omdat er een lezing eID (RT21) ontbreekt.	Type d'erreur en phase test + monitoring : E
500115	R	Enregistrement rejeté parce qu'il manque une lecture de l'eID (ET21) à la date attendue.	Record verworpen omdat er een lezing eID (RT21) ontbreekt op de verwachte datum.
500116	R	Enregistrement de type 52 fait défaut alors qu'il est indispensable.	Recordtype 52 met nummer akkoord ontbreekt terwijl het noodzakelijk is.
500118	R	Prestation soins infirmiers refusée car erreur dans une autre prestation soins infirmiers le même jour	Prestatie verpleegkunde verworpen wegens een fout in een andere prestatie verpleegkunde op dezelfde dag.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage/Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs.
500119	R	Enregistrement rejeté suite à une erreur dans un autre enregistrement faisant partie du bloc	Record verworpen om reden van fout in andere record die deel uitmaakt van dit geheel.
500120	R	Enregistrement rejeté suite à une erreur dans l'enregistrement 52 correspondant	Record verworpen om reden van fout in het betreffende record 52.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage/Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs. Deze foutcode mag pas gebruikt worden vanaf 1/6/2016 en enkel in geval van een fout in R 52 Z 18. Vanaf het ogenblik dat de lectuur van het elektronisch identiteitsdocument verplicht is, wordt deze foutcode ook gebruikt ingeval van fouten in andere zones van record 52/Ce code erreur peut seulement être utilisé à partir du 1/6/2016 et uniquement en cas d’erreurs dans l’ET 52 Z 18. A partir du moment où la lecture du document d’identité électronique sera obligatoire, ce code erreur sera aussi utilisé en cas d’erreurs dans les autres zones de l’enregistrement 52.
500127	R	Enregistrement à zéro (ET 50 Z 54b = 1) rejeté suite à une erreur dans (ou au rejet de) l’enregistrement avec le montant global prospectif	Nulrecord (R 50 Z 54b = 1) verworpen om reden van fout in (of verwerping van) het record met het globaal prospectief bedrag.
500128	R	Enregistrement rejeté suite à une erreur dans un enregistrement à zéro (ET 50 Z 54b = 1) du séjour soins à basse variabilité	Record verworpen om reden van fout in een nulrecord (R 50 Z 54b = 1) van het verblijf laagvariabele zorg.
500129	R	Enregistrement rejeté suite à une erreur dans un enregistrement "montant par admission", "montant par jour" ou "intervention personnelle" de la journée d'entretien	Record verworpen om reden van fout in een record "bedrag per opname", "bedrag per dag" of "persoonlijk aandeel" van de ligdag.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage/Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs.
500130	R	Prestation refusée - voir motif du refus dans la zone de commentaires du fichier de décompte (Z 149) ou dans courrier séparé	Verstrekking geweigerd - reden van weigering in de zone commentaar van het afrekeningsbestand (Z 149) of in apart schrijven.
500201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek.
500203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.
500210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.
500301	B	Norme prestation non numérique	Norm verstrekking niet numeriek.
500303	R	Norme prestation non autorisée	Norm verstrekking niet toegelaten.
500317	R	Norme implant = 0 dans un enregistrement non précédé d’un enregistrement avec norme 9	Norm implantaat = 0 in een record niet voorafgegaan door een record met norm 9
500341	R	Norme prestation incompatible avec le (pseudo-) code nomenclature	Norm verstrekking niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
500342	R	Norme prestation non autorisée car réadmission dans les 10 jours	Norm verstrekking niet toegelaten wegens heropname binnen de 10 dagen.
500343	R	Norme prestation = 1 ou 2 incompatible avec le (pseudo-)code nomenclature	Norm verstrekking = 1 of 2 niet in overeenstemming met (pseudo-) nomenclatuurcodenummer.
500344	R	Norme prestation = 9 ou 8 et montant dans la zone 19 et/ou zone 27 ≠ 0	Norm verstrekking = 9 of 8 en bedrag in zone 19 en/of zone 27 ≠ 0.
500347	R	Norme prestation = 6 et montant intervention de l’assurance (ET 50 Z 19) n'est pas inférieur au "prix INAMI".	Norm verstrekking = 6 en bedrag verzekeringstegemoetkoming (R 50 Z 19) is niet kleiner dan de "RIZIV-prijs".
500348	R	Norme prestation = 7 et montant dans la zone 19 ≠ 0	Norm verstrekking = 7 en bedrag in zone 19 ≠ 0.
500349	R	Norme prestation ≠ 6 et montant intervention de l'assurance est inférieur au "prix INAMI".	Norm verstrekking ≠ 6 en bedrag verzekeringstegemoetkoming is kleiner dan de “RIZIV-prijs”.
500401	B	(Pseudo-)code nomenclature non numérique	(Pseudo-)nomenclatuurcodenummer niet numeriek.
500402	R	(Pseudo-)code nomenclature avec check-digit erroné	(Pseudo-)nomenclatuurcodenummer met foutief controlecijfer.
500403	R	(Pseudo-)code nomenclature non autorisé	(Pseudo-)nomenclatuurcodenummer niet toegelaten.
500404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
500410	R	(Pseudo-)code nomenclature incompatible avec le type de facture	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met type factuur.
500411	R	Code passeport diabétique (0102852) non précédé du code DMG (0102771) pour une maison médicale et ET 50 Z 5 < 20140101	Code diabetespas (0102852) niet voorafgegaan door code GMD (0102771) voor medisch huis en R 50 Z 5 < 20140101.
500412	R	Enregistrement supplément d’honoraires non précédé par l’enregistrement concertation oncologique multidisciplinaire ou participation à la concertation	Record bijkomend honorarium niet voorafgegaan door de record multidisciplinair oncologisch consult of deelname aan het consult.
500413	R	Ordre des prestations incorrect	Volgorde van verstrekkingen niet juist.
500414	R	(Pseudo-)code nomenclature incompatible avec le type d'enregistrement	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met recordtype.
500415	R	Enregistrement prothèse dentaire non précédé par les enregistrements avec les différentes étapes de fabrication	Record tandprothese niet voorafgegaan door de records met de verschillende fases van vervaardiging.
500417	R	Honoraire forfaitaire pour dispensateur de soins infirmiers et enregistrement précédent n'est pas de type 50 avec la norme 9	Forfaitair honorarium voor verstrekkers van verpleegkundige zorgen en voorafgaande record geen type 50 met norm 9.
500418	R	Enregistrement de type 50 avec honoraires forfaitaires pour soins infirmiers incompatible avec l'enregistrement statistique précédent	Recordtype 50 met forfaitair honorarium voor verpleegkundige zorgen niet in overeenstemming met voorafgaande statistische record.
500420	R	(Pseudo-)code nomenclature non valable à la date mentionnée dans l'ET 50 Z 5 et/ou ET 50 Z 6.	(Pseudo-)nomenclatuurcodenummer niet gekend op datum vermeld in R 50 Z 5 en/of R 50 Z 6.
500421	R	(Pseudo-)code nomenclature incompatible avec la mutualité de destination	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met ziekenfonds van bestemming.
500422	R	(Pseudo-)code nomenclature refusé suite à l’inscription spécifique du prestataire au service MyCarenet	(Pseudo-)nomenclatuurcodenummer verworpen wegens specifieke inschrijving van de verstrekker aan de dienst MyCarenet.
500423	R	Prestation déjà facturée	Verstrekking reeds gefactureerd.
500424	R	Prestation de soins infirmiers, de kinésithérapie, de logopédie ou de psychiatrie incompatible avec un séjour en MRS, MRPA ou MSP	Verstrekking verpleegkunde, kinesitherapie, logopedie of psychiatrie niet in overeenstemming met verblijf in RVT, ROB of PVT.
500425	R	(Pseudo-)code nomenclature incompatible avec le numéro de l’établissement qui facture (ET 20 Z 14).	(Pseudo)nomenclatuurcodenummer niet in overeenstemming met nummer facturerende instelling (R 20 Z 14).
500426	R	Soins dentaires préventifs tarifiés différemment car pas de contacts l’année précédente	Preventieve tandzorgen verschillend getarifeerd wegens geen contact in het voorbije jaar.
500427	R	Code passeport diabétique (0102852) présent et passeport diabétique absent dans le fichier de l'OA pour une maison médicale	Code diabetespas (0102852) aanwezig en diabetespas afwezig in bestand van de V.I. voor medisch huis.
500428	R	(Pseudo-)code nomenclature incompatible avec le numéro de l’appareil (ET 52 Z 18)	(Pseudo)nomenclatuurcodenummer niet in overeenstemming met nummer toestel (R 52 Z 18).
500429	R	Code nomenclature non permis pour un patient avec relation thérapeutique fixe appartenant à pratique New Deal et zone 17-18 ≠ 107575 et zone 32 ≠ N et tiers facturant ≠ poste de garde.	Nomenclatuurcode niet toegelaten voor patiënt met vaste behandelrelatie behorend tot praktijk New Deal en zone 17-18 ≠ 107575 en zone 32 ≠ N en facturerende derde ≠ wachtpost.
500430	R	Prestation refusée à la demande de l’établissement	Verstrekking geweigerd op aanvraag van de instelling.
500431	R	Tiers-payant interdit pour cette prestation	Derdebetalersregeling verboden voor deze prestatie.
500432	R	(Pseudo-)code nomenclature non autorisé dans efac	(Pseudo-)nomenclatuurcodenummer niet toegelaten in efac.
500433	R	Code nomenclature DMG non autorisé dans efac	Nomenclatuurcode GMD niet toegelaten in efac.
500434	R	Prestation "en attente" de traitement par le médecin-conseil	Verstrekking "in afwachting" van behandeling door de adviserend geneesheer.	Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs. Si le médecin conseil marque son accord pour la prestation, un paiement complémentaire suivra. / Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage. Als de adviserend geneesheer zijn akkoord geeft voor de verstrekking, zal een bijkomende betaling volgen.
500435	R	Prestation chirurgicale dans le même champ opératoire qu’une autre prestation chirurgicale	Heelkundige ingreep in dezelfde opereerstreek als een andere heelkundige ingreep.
500436	R	Plusieurs prestations chirurgicales : seule la prestation principale est facturable à 100%.	Meerdere heelkundige verstrekkingen : enkel hoofdprestatie aan 100% aanrekenbaar.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage.
500437	R	Document réglementaire exigé pour avis au médecin-conseil fait défaut ou érronément complété.	Reglementair vereist document ter kennisgeving aan de adviserend geneesheer ontbreekt of is foutief ingevuld.
500438	R	Prestation doit obligatoirement être cumulée avec une autre prestation effectuée le même jour	Verstrekking moet verplicht vergezeld worden van een andere verstrekking op dezelfde dag.
500439	R	Prestation doit obligatoirement être cumulée avec une autre prestation	Verstrekking moet verplicht vergezeld worden van een andere verstrekking.
500440	R	(Pseudo-)code nomenclature incompatible avec le code implant (ET 50 Z 43)	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met code implantaat (R 50 Z 43)
500441	R	(Pseudo-)code nomenclature incompatible avec la qualité du bénéficiaire	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met hoedanigheid van rechthebbende.
500442	R	Demande de renouvellement anticipée refusée	Aanvraag tot vervroegde vernieuwing geweigerd
500443	R	(Pseudo-)code nomenclature incompatible avec l'âge du bénéficiaire.	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met leeftijd rechthebbende.
500444	R	Prestation non cumulable avec une autre prestation effectuée le même jour.	Verstrekking niet cumuleerbaar met een andere verstrekking op dezelfde dag.
500445	R	Prestation non cumulable avec une autre prestation effectuée pendant la même période	Verstrekking niet cumuleerbaar met een andere verstrekking tijdens eenzelfde periode.
500446	R	Prestation pour laquelle un accord médical est requis et une justification manque	Verstrekking waarvoor akkoord adviserend geneesheer vereist is en een verantwoording ontbreekt.
500447	R	Prestation non remboursable (le délai de renouvellement n'est pas atteint)	Verstrekking niet terugbetaalbaar (vernieuwingstermijn niet overschreden).
500448	R	(Pseudo-)code nomenclature incompatible avec la décision du médecin-conseil	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met beslissing van de adviserend geneesheer.
500449	R	Prestation pour laquelle un accord médical est requis et cet accord a été refusé	Verstrekking waarvoor een akkoord adviserend geneesheer vereist is en dit akkoord is geweigerd.
500450	R	(Pseudo-)code nomenclature incompatible avec l'affiliation du bénéficiaire dans une maison médicale	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met aansluiting rechthebbende in een medisch huis.
500451	R	(Pseudo-)code nomenclature forfait par prescription biologie clinique ambulatoire non accompagné de prestations	(Pseudo-)nomenclatuurcodenummer forfait per voorschrift ambulante klinische biologie zonder verstrekking.
500452	E	Première prestation facturée n'est pas la première prestation de base	Eerste gefactureerde verstrekking is niet de eerste basisverstrekking.
500453	R	Honoraires supplémentaires soins infirmiers « prestations multiples » (428035, 428050, 428072) incompatible avec les enregistrements statistiques (ET 50 Z 3 = 9)	Bijkomend honorarium verpleegkundige zorgen "herhaaldelijke verstrekkingen" (428035, 428050, 428072) niet in overeenstemming met statistische records (R 50 Z 3 = 9).
500454	R	(Pseudo-)code nomenclature incompatible avec le taux de remboursement	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met terugbetalingstarief.
500455	R	(Pseudo-)code nomenclature incompatible avec le numéro de l'établissement de séjour (ET 20 Z 15)	(Pseudo-)nomenclatuurcodenummer onverenigbaar met nummer inrichting van verblijf (RT 20 Z 15)
500456	R	(Pseudo-)code nomenclature incompatible avec la cause du traitement	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met reden van behandeling.
500457	R	(Pseudo-)code nomenclature incompatible avec la durée d'hospitalisation	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met duur van opname.
500458	R	Soins infirmiers à domicile, forfaits et pseudo-codes : - nombre de 1ères prestations de base < nombre de forfaits ou - nombre de 2èmes prestations de base < nombre de forfaits C ou - forfait sans toilette	Thuisverpleging forfaits en pseudo-codenummers : - aantal 1ste basisverstrekkingen < aantal forfaits of - aantal 2de basisverstrekkingen < aantal forfaits C of - forfait zonder toilet.
500459	R	(Pseudo)-code nomenclature incompatible avec les prestations de base pour soins infirmiers mentionnées	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met basisverstrekkingen voor verpleegkundige zorgen.
500460	R	(Pseudo-)code nomenclature non autorisé pour les habitants de la Flandre	(Pseudo-)nomenclatuurcodenummer niet toegelaten voor inwoners van Vlaanderen.
500461	R	(Pseudo-)code nomenclature non autorisé dans ce circuit	(Pseudo-)nomenclatuurcodenummer niet toegelaten in dit circuit.
500462	R	(Pseudo-)code nomenclature non autorisé car compétence transférée aux Communautés/Régions	(Pseudo-)nomenclatuurcodenummer niet toegelaten omdat bevoegdheid aan de Gemeenschappen/Gewesten werd overgedragen.
500463	R	Prestation non accompagnée de la prestation maître.	Verstrekking niet vergezeld van de hoofdprestatie.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage.
500464	R	Prestation peut uniquement être facturée après qu’une ou plusieurs prestations aient d’abord été ou soient facturées	Verstrekking kan pas gefactureerd worden nadat eerst één of meerdere andere verstrekkingen werden of worden gefactureerd.
500465	R	Prestation non précédée par la prestation exigée et la notification fait défaut	Verstrekking niet voorafgegaan door vereiste prestatie en notificatie ontbreekt.
500466	R	Prestation pour laquelle un accord CTD (Conseil Technique Dentaire) est exigé et l’accord fait défaut	Verstrekking waarvoor akkoord TTR (Technisch Tandheelkundige Raad) vereist is en het akkoord ontbreekt.
500467	R	Prestation non autorisée à cause de la suspension temporaire des paiements en raison du non respect de certaines obligations administratives dans le cadre de la convention	Verstrekking niet toegelaten door het tijdelijk opschorten van de betalingen wegens het niet naleven van bepaalde administratieve verplichtingen in het kader van de overeenkomst.
500468	R	(Pseudo-)code nomenclature incompatible avec la décision du CTD (Conseil Technique Dentaire)	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met beslissing van de TTR (Technisch Tandheelkundige Raad).
500469	R	Prestation déjà remboursée et le remboursement n’est autorisé qu’une fois par vie	Prestatie reeds uitbetaald en de terugbetaling is slechts een keer per leven toegestaan.
500470	R	Pseudo-code nomenclature montant global prospectif incompatible avec un code nomenclature d’un enregistrement à zéro (ET 50 Z 54b = 1) du séjour car il s’agit d’une exclusion	Pseudo-nomenclatuurcodenummer globaal prospectief bedrag niet in overeenstemming met een nomenclatuurcodenummer van een nulrecord (R 50 Z 54b = 1) van het verblijf want het gaat om een exclusie.
500471	R	Pseudo-code nomenclature montant global prospectif incompatible avec un code nomenclature d’un enregistrement à zéro (ET 50 Z 54b = 1) du séjour car ET 50 Z 3 = 5 pour la même intervention principale	Pseudo-nomenclatuurcodenummer globaal prospectief bedrag niet in overeenstemming met een nomenclatuurcodenummer van een nulrecord (R 50 Z 54b = 1) van het verblijf want R 50 Z 3 = 5 voor dezelfde hoofdingreep.
500472	R	Pseudo-code nomenclature montant global prospectif rejeté car le(s) enregistrement(s) à zéro (ET 50 Z 54b = 1) du séjour avec la nomenclature d’inclusion est absent ou rejeté	Pseudo-nomenclatuurcodenummer globaal prospectief bedrag verworpen want de nulrecord(s) (R 50 Z 54b = 1) van het verblijf met de inclusienomenclatuur is afwezig of verworpen.
500473	R	Code nomenclature de l’enregistrement à zéro (ET 50 Z 54b = 1) fait partie de la nomenclature d'exclusion	Nomenclatuurcodenummer van het nulrecord (R 50 Z 54b = 1) maakt deel uit van de exclusienomenclatuur.
500474	R	(Pseudo-)code nomenclature non autorisé parce que les conditions ne sont pas remplies	(Pseudo-)nomenclatuurcode niet toegelaten omdat niet voldaan is aan de voorwaarden.
500475	R	Code d'intervention soins directs en combinaison avec pseudo-code soins indirects.	Interventiecode directe zorg wordt vermeld bij indirecte zorg.
500476	R	(Pseudo-)code nomenclature uniquement autorisé pour un groupement projet pilote soins infirmiers (ET 10 Z 14).	(Pseudo-)nomenclatuurcode enkel toegelaten voor een groepering pilootproject verpleegkunde (R 10 Z 14).
500477	R	(Pseudo-)code nomenclature non autorisé pour un groupement projet pilote soins infirmiers (ET 10 Z 14).	(Pseudo-)nomenclatuurcode niet toegelaten voor een groepering pilootproject verpleegkunde (R 10 Z 14).
500478	R	Pseudo-code soins directs non suivi d'au moins 1 code d'intervention soins directs.	Pseudocode directe zorg niet gevolgd door minstens 1 interventiecode directe zorg.
500479	R	Pseudo-code soins indirects non suivi d'au moins 1 code d'intervention soins indirects.	Pseudocode indirecte zorg niet gevolgd door minstens 1 interventiecode indirecte zorg.
500480	R	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
500481	R	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
500482	E	Prestation soumise à obligation d’enregistrement n'a pas (encore) été enregistrée.	Verstrekking met registratieplicht werd (nog) niet geregistreerd.
500483	E	Pas d'enregistrement trouvé à la date première prestation effectuée, mais bien à une autre date	Geen registratie gevonden op datum eerste verrichte verstrekking, maar wel op een andere datum.
500484	E	Enregistrement trouvé à la date première prestation effectuée, mais pour une autre prestation	Registratie gevonden op datum eerste verrichte verstrekking, maar voor een andere prestatie.
500485	E	Enregistrement trouvé à la date première prestation effectuée, mais pour un autre code implant	Registratie gevonden op datum eerste verrichte verstrekking, maar voor een andere implantaatcode.
500486	E	Enregistrement trouvé à la date première prestation effectuée, mais pour un autre code notification	Registratie gevonden op datum eerste verrichte verstrekking, maar voor een andere notificatiecode.
500487	R	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
5004A0	R	(Pseudo-)code nomenclature non autorisé parce qu’aucune prestation courante de kinésithérapie, aucune prestation F et aucune 2e séance n’est autorisée lors d’un accord médecin conseil pathologies lourdes.	(Pseudo-)nomenclatuurcodenummer niet toegelaten omdat bij een akkoord adviserend geneesheer zware aandoeningen geen courante kinesitherapie, geen F-prestaties en geen 2de zittingen toegelaten zijn.
5004A1	R	Ce (pseudo-)code nomenclature peut seulement être utilisé comme prestation relative (Z 17-18).	Deze (pseudo-)nomenclatuurcode kan enkel als betrekkelijke verstrekking (Z17-18) worden gebruikt.
5004D0	R	Prestation non cumulable à 100 % avec une autre prestation	Verstrekking niet cumuleerbaar aan 100% met een andere verstrekking.
5004E0	R	Prestation CT doit obligatoirement être cumulée avec une prestation PETou SPECT le même jour sur le même appareil (ET 52 Z 18)	Prestatie CT moet verplicht vergezeld worden van een prestatie PET of SPECT op hetzelfde dag op dezelfde toestel (R 52 Z 18).
5004F0	R	Pseudo-)code nomenclature incompatible avec l’âge du bénéficiaire et l’accord fait défaut.	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met leeftijd rechthebbende en akkoord ontbreekt.
5004G0	R	Prestation non cumulable avec prestation de kinésithérapie	Verstrekking niet cumuleerbaar met kinesitherapieverstrekking.
5004G1	R	Prestation non cumulable avec kinésithérapie pathologie lourde	Verstrekking niet cumuleerbaar met kinesitherapie zware pathologie
5004G2	R	Prestation non cumulable : est déjà prévue dans convention de rééducation	Verstrekking niet cumuleerbaar: is reeds voorzien in revalidatieovereenkomst
5004G3	R	Prestation non cumulable avec forfait palliatif	Verstrekking niet cumuleerbaar met palliatief forfait
5004G4	R	Prestation non cumulable si prestataires identiques	Verstrekking niet cumuleerbaar als de verstrekkers identiek zijn
5004G5	R	Prestation non cumulable avec une autre prestation effectuée précédemment	Verstrekking niet cumuleerbaar met een verstrekking uit het verleden
5004K0	R	Prestation pour laquelle un accord préalable est refusé par le médecin-conseil	Verstrekking waarvoor een voorafgaandelijk akkoord geweigerd is door de adviserend geneesheer.
5004K2	R	Prestation pour laquelle une demande préalable fait défaut	Verstrekking waarvoor een voorafgaandelijk akkoord ontbreekt.
5004K3	R	Prestation pour laquelle une notification au médecin-conseil ou une motivation médicale fait défaut	Verstrekking waarvoor een kennisgeving aan de adviserend geneesheer of een medische motivatie ontbreekt.
5004K4	R	Prestation refusée par le médecin-conseil	Verstrekking geweigerd door de adviserend geneesheer.
5004K5	R	Prestation pour laquelle un trajet de soins est exigé	Verstrekking waarvoor een zorgtraject vereist is.
5004K6	R	Prestation pour laquelle un trajet de soins n'est pas autorisé	Verstrekking waarbij een zorgtraject niet toegelaten is.
5004K7	R	Pour cette prestation, un GMD est requis et ce dernier est manquant	Voor deze prestatie is een GMD vereist en dat ontbreekt.
5004L0	R	Pas d'accord médecin-conseil ou nombre de séances dépassé	Geen akkoord adviserend geneesheer of aantal zittingen is overschreden.
5004L1	R	Pas d'accord médecin-conseil / plafond dépassé	Geen akkoord adviserend geneesheer / plafond is overschreden.
500501	B	Date première prestation effectuée non numérique ou format erroné	Datum eerste verrichte verstrekking niet numeriek of formaat foutief.
500503	R	Date première prestation effectuée non autorisée	Datum eerste verrichte verstrekking niet toegelaten.
500510	R	Date première prestation effectuée postérieure à la date de réception de l'envoi.	Datum eerste verrichte verstrekking groter dan ontvangstdatum van de zending.
500511	R	Date première prestation effectuée antérieure à la date d'admission (ET 20 Z 5)	Datum eerste verrichte verstrekking kleiner dan datum van opname (R 20 Z 5).
500512	R	Date première prestation effectuée ≠ lundi et il s'agit d'une prestation de telemonitoring (kiné).	Datum eerste verrichte verstrekking ≠ maandag en het betreft een verstrekking telemonitoring (kine).
500513	R	Date première prestation effectuée postérieure à la date de sortie (ET 20 Z 6)	Datum eerste verrichte verstrekking groter dan datum van ontslag (R 20 Z 6).
500514	R	Date première prestation effectuée différente de la date d'admission ou transfert en service aigu	Datum eerste verrichte verstrekking verschillend van de opnamedatum of transfert naar acute dienst.
500515	R	Date du montant global prospectif diffèrente de la date d'admission (ET 20 Z 5)	Datum van het globaal prospectief bedrag verschillend van de datum van opname (R 20 Z 5).
500516	R	Date première prestation effectuée postérieure à la date de facturation (ET 20 Z 47), excepté pour les maisons médicales	Datum eerste verrichte verstrekking groter dan datum van facturering (R 20 Z 47), uitgezonderd voor de medische huizen.
500517	R	Pour les honoraires forfaitaires pour soins infirmiers, la date première prestation effectuée est différente des autres dates première prestation effectuée faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is datum eerste verrichte verstrekking verschillend van andere data eerste verrichte verstrekking die deel uitmaken van het blok.
500518	R	Date de l’intervention principale postérieure de 2 jours ou plus à la date d’admission et ET 50 Z 54b = 1	Datum van de hoofdingreep 2 dagen of meer groter dan de datum van opname en R 50 Z 54b = 1.
500522	R	CT1 - CT2 (ET 20 Z 27) à la date de la première prestation effectuée différent du CT1 - CT2 dans le fichier de l'O.A.	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste verrichte verstrekking verschillend van C.G.1 - C.G.2 in bestand V.I.
500523	R	CT1 - CT2 (ET 20 Z 27) à la date de la première prestation effectuée différent du CT1-CT2 mentionné dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation)	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste verrichte verstrekking verschillend van C.G.1 - C.G.2 op het Carenet bericht 721900 of 730000 (of doc van opname).
500524	E	CT1 - CT2 (ET 20 Z 27) à la date de la première prestation effectuée différent du CT1 - CT2 mentionné le fichier de l'O.A ou le message Carenet 721900 ou 730000 (ou doc d’hospitalisation) et pas d'influence sur la facturation	C.G.1 - C.G.2 (R 20 Z 27) op datum eerste verrichte verstrekking verschillend van C.G.1 - C.G.2 in bestand V.I. of op het Carenet bericht 721900 of 730000 (of doc van opname) en geen invloed op facturering.
500525	R	Date de prestation en dehors de la période d’engagement de paiement.	Datum prestatie buiten de periode van betalingsverbintenis.
500526	R	Bénéficiaire non hospitalisé à la date première prestation effectuée	Rechthebbende niet opgenomen op datum eerste verrichte verstrekking.
500527	R	Date de prestation se trouve en dehors de la période autorisée	Datum prestatie valt buiten de toegestane periode.
500529	R	Date première prestation effectuée n'est pas le premier jour du mois	Datum eerste verrichte verstrekking is niet de eerste dag van de maand.
500540	R	Bénéficiaire non en règle à la date première prestation effectuée	Rechthebbende niet in regel op datum eerste verrichte verstrekking.
500541	R	Hospitalisation inconnue (pas de message Carenet 721xxx , pas de 721 bis)	Opname niet gekend (geen Carenet bericht 721xxx, geen 721 bis).
500542	R	Hospitalisation non reconnue (pas de message Carenet 723000, pas de 723)	Opname niet erkend (geen Carenet bericht 723000, geen 723).
500543	R	Fin d'hospitalisation absente (pas de message Carenet 727xxx, pas de 727)	Einde opname afwezig (geen Carenet bericht 727xxx, geen 727).
500544	R	Déjà remboursé (double facturation)	Reeds terugbetaald (dubbele facturering).
500545	R	Bénéficiaire hospitalisé à la date première prestation effectuée.	Rechthebbende opgenomen op datum eerste verrichte verstrekking.	Exceptions/uitzonderingen: * Pour le code nomenclature 450214 pas de contrôle/geen controle voor de nomenclatuurcode 450214 * Si la valeur Z 48 = 2, pas de contrôle/geen controle indien de waarde in Z 48 = 2
500546	R	Période de péremption échue	Verjaringstermijn verstreken.
500547	R	Date première prestation effectuée postérieure de plus d'1 mois par rapport au mois facturé (ET 10 Z 23)	Datum eerste verrichte verstrekking meer dan 1 maand groter dan gefactureerde maand (R 10 Z 23).
500548	R	Date première prestation effectuée incompatible avec la période de l'accord médecin-conseil	Datum eerste verrichte verstrekking niet in overeenstemming met periode akkoord adviserend geneesheer.
500549	R	Patient décédé avant ou à la date de prestation	Patiënt overleden vóór of op datum van prestatie.
500551	E	Date premier jour facturé ≥ 1/1/2008 et CT2 = 900 ou 901	Datum eerste gefactureerde dag ≥ 1/1/2008 en CG2 = 900 of 901
500552	R	Date première prestation incompatible avec le (pseudo-)code nomenclature (jour férié/week-end/pont)	Datum eerste verrichte verstrekking niet in overeenstemming met (pseudo-)nomenclatuurcodenummer (feestdag/weekend/brugdag).
500555	R	Date première prestation postérieure à la date de création (ET 10 Z 25-26)	Datum eerste verrichte verstrekking groter dan datum van opstelling (R 10 Z 25-26)
500601	B	Date dernière prestation effectuée non numérique ou format erroné	Datum laatste verrichte verstrekking niet numeriek of formaat foutief.
500603	R	Date dernière prestation effectuée non autorisée	Datum laatste verrichte verstrekking niet toegelaten.
500610	R	Date dernière prestation effectuée postérieure à la date actuelle, excepté pour les maisons médicales (différence = maximum 1 mois)	Datum laatste verrichte verstrekking groter dan huidige datum, uitgezonderd voor de medische huizen (verschil = maximum 1 maand).
500611	R	Date dernière prestation effectuée antérieure à la date d'admission (ET 20 Z 5)	Datum laatste verrichte verstrekking kleiner dan datum van opname (R 20 Z 5).
500612	R	Date dernière prestation effectuée antérieure à la date première prestation effectuée	Datum laatste verrichte verstrekking kleiner dan datum eerste verrichte verstrekking.
500613	R	Date dernière prestation effectuée postérieure à la date de sortie (ET 20 Z 6) (pas d'application si pseudo-code nomenclature 0960046)	Datum laatste verrichte verstrekking groter dan datum van ontslag (R 20 Z 6) (niet van toepassing indien pseudo-nomenclatuurcodenummer 0960046).
500614	R	Date dernière prestation effectuée différente de la date d'admission ou transfert en service aigu	Datum laatste verrichte verstrekking verschillend van de opnamedatum of transfert naar acute dienst
500615	R	Date dernière prestation effectuée pas égale à la date première prestation effectuée	Datum laatste verrichte verstrekking niet gelijk aan datum eerste verrichte verstrekking
500617	R	Pour les honoraires forfaitaires pour soins infirmiers, la date dernière prestation effectuée est différente des autres dates dernière prestation effectuée faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is datum laatste verrichte verstrekking verschillend van andere data laatste verrichte verstrekking die deel uitmaken van het blok.
500618	R	Période entre la date première prestation effectuée et la date dernière prestation effectuée trop longue	Periode tussen datum eerste verrichte verstrekking en datum laatste verrichte verstrekking te lang.
500622	R	CT1 - CT2 (ET 20 Z 27) à la date dernière prestation effectuée différent du CT1 - CT2 dans le fichier de l'O.A.	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste verrichte verstrekking verschillend van C.G.1 - C.G.2 in bestand V.I.
500623	R	CT1 - CT2 (ET 20 Z 27) à la date dernière prestation effectuée différent du CT1 - CT2 mentionné dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation)	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste verrichte verstrekking verschillend van C.G.1 - C.G.2 op het Carenet bericht 721900 of 730000 (of doc van opname).
500624	E	CT1 - CT2 (ET 20 Z 27) à la date dernière prestation effectuée différent du CT1 - CT2 mentionné dans le fichier de l'O.A. ou dans le message Carenet 721900 ou 730000 (ou doc d’hospitalisation) et pas d'influence sur la facturation	C.G.1 - C.G.2 (R 20 Z 27) op datum laatste verrichte verstrekking verschillend van C.G.1 - C.G.2 in bestand V.I. of op het Carenet bericht 721900 of 730000 (of doc van opname) en geen invloed op facturering.
500625	R	Date de prestation en dehors de la période d’engagement de paiement.	Prestatiedatum buiten de periode van betalingsverbintenis.
500626	R	Bénéficiaire non hospitalisé à la date dernière prestation effectuée	Rechthebbende niet opgenomen op datum laatste verrichte verstrekking.
500628	R	Période facturée ne correspond pas à la réglementation	Gefactureerde periode niet in overeenstemming met de reglementering.
500629	R	Date dernière prestation effectuée n'est pas le dernier jour du mois	Datum laatste verrichte verstrekking is niet de laatste dag van de maand.
500640	R	Bénéficiaire non en règle à la date dernière prestation effectuée	Rechthebbende niet in regel op datum laatste verrichte verstrekking.
500641	R	Hospitalisation inconnue (pas de message Carenet 721xxx, pas de 721bis)	Opname niet gekend (geen Carenet bericht 721xxx, geen 721 bis).
500642	R	Hospitalisation non reconnue (pas de message Carenet 723000, pas de 723)	Opname niet erkend (geen Carenet bericht 723000, geen 723).
500643	R	Fin d'hospitalisation absente (pas de message Carenet 727xxx, pas de 727)	Einde opname afwezig (geen Carenet bericht 727xxx, geen 727).
500644	R	Déjà remboursé (double facturation)	Reeds terugbetaald (dubbele facturering).
500645	R	Bénéficiaire hospitalisé à la date dernière prestation effectuée (prestations ambulatoires).	Rechthebbende opgenomen op datum laatste verrichte verstrekking (ambulante verstrekkingen).
500646	R	Période de péremption échue	Verjaringstermijn verstreken.
500647	R	Date dernière prestation effectuée postérieure de plus d'1 mois par rapport au mois facturé (ET 10 Z 23)	Datum laatste verrichte verstrekking meer dan 1 maand groter dan gefactureerde maand (R 10 Z 23).
500648	R	Date dernière prestation effectuée incompatible avec la période de l'accord médecin-conseil	Datum laatste verrichte verstrekking niet in overeenstemming met periode akkoord adviserend geneesheer.
500649	R	Patient décédé avant ou à la date de prestation	Patiënt overleden vóór of op datum van prestatie.
500656	R	Période de prestation à scinder suite à la modification relative aux conventions internationales	Prestatieperiode te splitsen, gevolg van de wijziging met betrekking tot de internationale verdragen.
5006A0	R	Pour la biologie clinique, date dernière prestation effectuée pas égale à la date première prestation effectuée et ET 50 Z 5 ≥ 20130301	Voor de klinische biologie, datum laatste verrichte verstrekking niet gelijk aan datum eerste verrichte verstrekking en R 50 Z 5 ≥ 20130301.
500701	B	Numéro mutualité d'affiliation non numérique	Nummer ziekenfonds van aansluiting niet numeriek.
500703	R	Numéro mutualité d'affiliation non autorisé	Nummer ziekenfonds van aansluiting niet toegelaten.
500712	R	Numéro mutualité d'affiliation différent de l'ET 20 Z 7. Ce code erreur ne s'applique pas aux unions nationales 2, 4 et 5	Nummer ziekenfonds van aansluiting verschillend van R 20 Z 7. Deze foutcode is niet van toepassing voor landsbonden 2, 4 en 5.
500717	R	Pour les honoraires forfaitaires pour soins infirmiers, le numéro mutualité d'affiliation est différent des autres numéros de mutualité d'affiliation faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is nummer ziekenfonds van aansluiting verschillend van andere nummers van ziekenfonds van aansluiting die deel uitmaken van het blok.
500742	R	Bénéficiaire non connu à la mutualité d'affiliation.	Rechthebbende niet gekend in ziekenfonds van aansluiting.
500801	B	Numéro d'identification du bénéficiaire non numérique.	Identificatienummer rechthebbende niet numeriek.
500802	R	Numéro d'identification du bénéficiaire avec check-digit erroné	Identificatienummer rechthebbende met foutief controlecijfer.
500803	R	Numéro d'identification du bénéficiaire non autorisé	Identificatienummer rechthebbende niet toegelaten.
500810	R	Numéro d'identification du bénéficiaire absent	Identificatienummer rechthebbende afwezig.
500812	F	Numéro d'identification du bénéficiaire différent de celui de l'ET 20 Z 8	Identificatienummer rechthebbende verschillend van dit in R 20 Z 8.
500813	R	Numéro d'identification du bénéficiaire = numéro d’inscription à la sécurité sociale et ET 20 et 80 Z 32 ≠ 1.	Identificatienummer rechthebbende = inschrijvingsnummer bij de Sociale Zekerheid en Z 32 R 20 en R 80 ≠ 1.
500814	R	Numéro d'identification du bénéficiaire = numéro d'affiliation à l'OA et ET 20 et 80 Z 32 ≠ 0.	Identificatienummer rechthebbende = aansluitingsnummer bij de VI en Z 32 R 20 en R 80 ≠ 0.
500817	R	Pour les honoraires forfaitaires pour soins infirmiers, le numéro d'identification du bénéficiaire est différent des autres numéros d'identification du bénéficiaire faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is identificatienummer rechthebbende verschillend van andere identificatienummers rechthebbende die deel uitmaken van het blok.
500820	R	Numéro d'identification du bénéficiaire inconnu dans le fichier de l'O.A.	Identificatienummer rechthebbende niet gekend in bestand V.I.
500822	R	Bénéficiaire non affilié à la maison médicale à la date du forfait facturé	Rechthebbende niet aangesloten bij het medische huis op datum van het gefactureerd forfait.
500840	E	Bénéficiaire non en règle (gros risques et/ou petits risques) pour la période facturée	Rechthebbende niet in regel (grote risico's en/of kleine risico's) voor de gefactureerde periode.
500841	E	Bénéficiaire non en règle (petits risques) pour la période facturée	Rechthebbende niet in regel (kleine risico's) voor de gefactureerde periode.
500843	R	Bénéficiaire non en règle et la carte SIS n'est pas valable	Rechthebbende niet in regel en SIS-kaart ongeldig.
500844	R	(Pseudo-)code nomenclature non autorisé pour ce bénéficiaire	(Pseudo-)nomenclatuurcodenummer niet toegelaten voor deze rechthebbende.
500861	E	Bénéficiaire sanctionné	Rechthebbende gesanctioneerd.
500901	B	Code sexe bénéficiaire non numérique	Code geslacht rechthebbende niet numeriek.
500903	R	Code sexe bénéficiaire non autorisé	Code geslacht rechthebbende niet toegelaten.
500912	R	Code sexe bénéficiaire différent de celui de l'ET 20 Z 9	Code geslacht rechthebbende verschillend van die in R 20 Z 9.
500917	R	Pour les honoraires forfaitaires pour soins infirmiers, le code sexe bénéficiaire est différent des autres codes sexe bénéficiaire faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is code geslacht verschillend van andere codes geslacht die deel uitmaken van het blok.
500921	R	Code sexe inconnu pour ce bénéficiaire (ET 50 Z 8)	Code geslacht rechthebbende niet gekend voor de rechthebbende (R 50 Z 8).
500942	R	Code sexe bénéficiaire incompatible avec le (pseudo-)code nomenclature	Code geslacht niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
501001	B	Code accouchement non numérique	Code bevalling niet numeriek.
501003	R	Code accouchement non autorisé	Code bevalling niet toegelaten.
501011	R	Code accouchement incompatible avec le (pseudo-)code nomenclature	Code bevalling niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
501012	R	Code accouchement incompatible avec le type de facture	Code bevalling niet in overeenstemming met type factuur.
501017	R	Pour les honoraires forfaitaires pour soins infirmiers, le code accouchement est différent des autres codes accouchement faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is code bevalling verschillend van andere codes bevalling die deel uitmaken van het blok.
501101	B	Référence numéro de compte financier non numérique	Verwijzing financieel rekeningnummer niet numeriek.
501103	B	Référence numéro de compte financier non autorisé	Verwijzing financieel rekeningnummer niet toegelaten.
501110	B	Référence numéro de compte financier incohérent avec la valeur dans la zone code indice (l'ET 10 Z 3)	Verwijzing financieel rekeningnummer niet in overeenstemming met de waarde in de zone indexcode (R 10 Z 3).
501111	R	La référence numéro de compte financier réfère à un compte financier et ce compte financier n’est pas mentionné dans l’enregistrement 10	De verwijzing financieel rekeningnummer verwijst naar een financiële rekening en deze financiële rekening werd niet vermeld in recordtype 10.
501117	R	Pour les honoraires forfaitaires pour soins infirmiers, la référence numéro de compte financier est différente des autres références numéro de compte financier faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is verwijzing financieel rekeningnummer verschillend van andere verwijzingen financieel rekeningnummer die deel uitmaken van het blok.
501201	B	Code urgence non numérique	Code hoogdringendheid niet numeriek.
501203	R	Code urgence non autorisé	Code hoogdringendheid niet toegelaten.
501217	R	Pour les honoraires forfaitaires pour soins infirmiers, le code urgence est différent des autres codes urgence faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is code hoogdringendheid verschillend van andere codes hoogdringendheid die deel uitmaken van het blok.
501240	R	Code urgence incompatible avec le (pseudo-)code nomenclature	Code hoogdringendheid niet in overeenstemming met (pseudo-)nomenclatuurcodenummer
501301	B	Code service non numérique	Dienstcode niet numeriek.
501303	R	Code service non autorisé	Dienstcode niet toegelaten.
501304	B	Dernier chiffre de la zone différent de zéro (exception : 002)	Laatste cijfer van de zone verschillend van nul (uitzondering : 002).
501311	R	Code service incompatible avec la mutualité de destination (ET 20 Z 18)	Dienstcode niet in overeenstemming met ziekenfonds van bestemming (R 20 Z 18).
501312	R	Code service incompatible avec le type de facture	Dienstcode niet in overeenstemming met type factuur.
501317	R	Pour les honoraires forfaitaires pour soins infirmiers, le code service est différent des autres codes service faisant partie du bloc	Voor forfaitair honorarium voor verpleegkundige zorgen is dienstcode verschillend van andere dienstcodes die deel uitmaken van het blok.
501320	R	Code service n'existe pas pour l'établissement dont le numéro est repris dans l'ET 20 Z 15	Dienstcode niet gekend voor de inrichting waarvan het nummer opgenomen is in R 20 Z 15.
501321	R	Code service incompatible avec dossier administratif : messages Carenet 721xxx , 725xxx (ou doc 721bis, 723 et 727)	Dienstcode niet in overeenstemming met administratief dossier : Carenet berichten 721xxx, 725xxx (of doc 721bis, 723 en 727).
501349	R	Code service incompatible avec le (pseudo-)code nomenclature	Dienstcode niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
5013A0	R	Code service incompatible avec message Carenet 725xxx Z 309 (992)= service où séjournait le patient avant son départ en congé thérapeutique	Dienstcode niet in overeenstemming met Carenet bericht 725xxx Z 309 (992) = dienst waar de patiënt verbleef voor vertrek op therapeutisch verlof.
5013A1	R	Zone 309 du message Carenet 725xxx ≠ 992 à la date de prestation	Zone 309 van Carenet bericht 725xxx ≠ 992 op datum van verstrekking.
501401	B	Lieu de prestation non numérique	Plaats van verstrekking niet numeriek.
501402	R	Lieu de prestation avec check-digit erroné	Plaats van verstrekking met foutief controlecijfer.
501403	R	Lieu de prestation non autorisé	Plaats van verstrekking niet toegelaten.
501404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
501417	R	Pour les honoraires forfaitaires pour soins infirmier, le lieu de prestation est différent des autres lieux de prestation faisant partie du bloc	Voor verpleegkundige zorgen voor forfaitair honorarium is plaats van verstrekking verschillend van andere plaatsen van verstrekking die deel uitmaken van het blok.
501420	R	Lieu de prestation inconnu dans le fichier de l'O.A.	Plaats van verstrekking niet gekend in bestand V.I.
501422	R	Code qualification inconnu à la date de prestation	Kwalificatiecode niet gekend op datum van verstrekking.
501428	R	Lieu de prestation incompatible avec le numéro de l’appareil (ET 52 Z 18)	Plaats van verstrekking niet in overeenstemming met nummer toestel (R 52 Z 18).
501440	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature	Plaats van verstrekking niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
501441	R	Qualification du laboratoire ou de la banque de tissus incompatible avec le (pseudo-)code nomenclature	Kwalificatie laboratorium of weefselbank niet in overeenstemming met (pseudo-)nomenclatuur-codenummer.
501442	R	Lieu de prestation incompatible avec la prestation relative.	Plaats van verstrekking niet in overeenstemming met de betrekkelijke verstrekking.
5014A0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = réseau de santé mentale	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = netwerk geestelijke gezondheidszorg.
5014A1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = équipe mobile	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = mobiel team.
5014A5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 212 ou 219	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 212 of 219.
5014A6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 213 ou 215	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 213 of 215.
5014A7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 200	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 200.
5014A8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 210	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 210.
5014A9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 211	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 211.
5014B0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 212	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 212.
5014B1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 213	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 213.
5014B2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 215	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 215.
5014B3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 216	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 216.
5014B4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 218	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 218.
5014B5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 219	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 219.
5014B6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 220	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 220.
5014B7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 221	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 221.
5014B8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 222	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 222.
5014B9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 223	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 223.
5014C1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = laboratoire	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = laboratorium.
5014C2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = centre de dialyse	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = centrum voor dialyse.
5014C3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = centre de génétique humaine	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = centrum voor antropogenetica.
5014C4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 560	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 560.
5014C5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 561	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 561.
5014C6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 562	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 562.
5014C7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 563	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 563.
5014C8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 564	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 564.
5014C9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 565 à 569	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 565 tot 569.
5014D1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 110	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 110.
5014D2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 111	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 111.
5014D3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 112	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 112.
5014D4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 113	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 113.
5014D7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 120	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 120.
5014D8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 121	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 121.
5014D9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 122	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 122.
5014E0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 120 of 123.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 120 of 123.
5014E1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 120 of 127.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 120 of 127.
5014F0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 123	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 123.
5014F1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 124	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 124.
5014F2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 124 ou 125	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 124 of 125.
5014F3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 130	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 130.
5014F4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 131	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 131.
5014F5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 132	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 132.
5014F6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 133	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 133.
5014F7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 134	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 134.
5014F8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 135	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 135.
5014F9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 136	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 136.
5014G0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 137	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 137.
5014G1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 138	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 138.
5014G3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 140 ou 141	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 140 of 141.
5014G4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 141	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 141.
5014G5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 150	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 150.
5014G6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 151 ou 152	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 151 of 152.
5014G7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 152	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 152.
5014G8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 153	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 153.
5014G9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 154	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 154.
5014H0	R	Lieu de prestation incompatible avec (pseudo-)code nomenclature = hôpital	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = ziekenhuis.
5014H1	R	Lieu doit être l'hopital militaire	Plaats van verstrekking moet het militair ziekenhuis zijn.
5014H3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = centre de transfusion sanguine agréé	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = erkende bloedinstelling.
5014H4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = centre de rééducation	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = revalidatiecentrum.
5014H5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = MRS, MRPA, MSP, IHP	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = RVT, ROB, PVT, BW.
5014H6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = maison médicale	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = medisch huis.
5014H7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = centre agréé pour implantation défibrillateurs cardiaques	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = erkend centrum voor de implantatie van hartdefibrillatoren.
5014H8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = centre de référence en matière d'épilepsie réfractaire	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = referentiecentrum voor refractaire epilepsie.
5014H9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = centre agréé pour la rééducation cardiaque	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = erkend centrum voor hartrevalidatie.
5014I0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = numéro d'identification pour la facturation et l'attestation de l'anatomopathologie	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = identificatienummer voor de facturering en de attestering van de pathologische anatomie.
5014I1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = numéro d’identification du service ambulancier agréé	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = nummer van de erkende ambulancedienst.
5014I2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 155	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 155.
5014I3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 156	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 156.
5014I4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 157	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 157.
5014I5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 158	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 158.
5014I6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 159	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 159.
5014I7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 160	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 160.
5014I8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 161	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 161.
5014I9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 162	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 162.
5014J0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 126	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 126.
5014J1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 127	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 127.
5014J2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 163	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 163.
5014J3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 164	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 164.
5014J4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 165	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 165.
5014J5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 166	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 166.
5014J6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 167	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 167.
5014J7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 168	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 168.
5014J8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 169	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 169.
5014J9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 170	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 170.
5014K0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 171	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 171.
5014K1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 172	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 172.
5014K2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 173	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 173.
5014K3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 174	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 174.
5014K4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 175	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 175.
5014K5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 176	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 176.
5014K6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 177	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 177.
5014K7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 178	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 178.
5014K8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 179	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 179.
5014M0	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 190	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 190.
5014M1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 191 ou 192	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 191 of 192.
5014M2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 192	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 192.
5014M3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 193	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 193.
5014M4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 194	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 194.
5014M5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 195	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 195.
5014M6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 196	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 196.
5014M7	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 197	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 197.
5014M8	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 198.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 198.
5014M9	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 198 ou 570.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 198 of 570.
5014N1	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 110 ou 112.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 110 of 112.
5014N2	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 136 ou 137.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 136 of 137.
5014N3	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 180.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 180.
5014N4	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 181.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 181.
5014N5	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 182.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 182.
5014N6	R	Lieu de prestation incompatible avec le (pseudo-)code nomenclature = 183.	Plaats van verstrekking niet in overeenstemming met het (pseudo-)nomenclatuurcodenummer = 183.
501501	B	Numéro d'identification du dispensateur non numérique	Identificatienummer verstrekker niet numeriek.
501502	R	Numéro d'identification du dispensateur avec check-digit erroné	Identificatienummer verstrekker met foutief controlecijfer.
501503	R	Numéro d'identification du dispensateur non autorisé	Identificatienummer verstrekker niet toegelaten.
501504	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
501505	R	Numéro d'identification du dispensateur fait défaut, bien qu'il soit indispensable	Identificatienummer verstrekker ontbreekt terwijl het noodzakelijk is.
501512	R	Numéro d'identification du dispensateur dans l'enregistrement avec les honoraires forfaitaires pour soins infirmiers différent du numéro d'identification du dispensateur dans l'enregistrement avec la première prestation de base	Identificatienummer verstrekker in record met forfaitair honorarium voor verpleegkundige zorgen verschillend van identificatienummer verstrekker in record met de eerste basisverstrekking.
501520	R	Numéro d'identification du dispensateur inconnu dans le fichier de l'O.A. à la date de prestation	Identificatienummer verstrekker niet gekend in bestand V.I. op datum van verstrekking.
501521	R	Numéro d'identification du dispensateur clôturé ou sanction	Identificatienummer verstrekker afgesloten of sanctie.
501522	R	Code qualification inconnu pour ce dispensateur à la date de prestation	Kwalificatiecode niet gekend voor de verstrekker op datum van verstrekking.
501530	R	Prestataire ‘médecin’, ‘dentiste’ ou ‘kinésithérapeute’ pas autorisé à facturer électroniquement avec un numéro de groupe en tant que numéro tiers payant (ET 10 Z 14).	Verstrekker ‘arts’, ‘tandarts’ of ‘kinesitherapeut’ niet toegestaan voor een elektronische facturatie met een groepsnummer als nummer derdebetalende (RT 10 Z 14).
501531	R	Dispensateur ne remplit pas les conditions pour appliquer le tiers payant	Verstrekker voldoet niet aan de voorwaarden om het systeem derdebetaler toe te passen.
501540	R	Dispensateur non habilité pour porter en compte la prestation	Verstrekker niet bevoegd om verstrekking in rekening te brengen.
501541	R	(Accréditation) Dispensateur non habilité pour porter en compte la prestation	(Accreditatie) Verstrekker niet bevoegd om verstrekking in rekening te brengen.
501542	R	Numéro d'identification du dispensateur doit être égal à zéro	Identificatienummer verstrekker moet gelijk zijn aan nul
501544	R	Le numéro d’identification du dispensateur n’est pas celui du médecin généraliste qui gère le DMG ou d’un médecin généraliste qui fait partie d’un groupement enregistré de médecins généralistes dont un membre gère le DMG.	Het identificatienummer van de verstrekker is niet dat van de huisarts die het GMD beheert of van een huisarts die deel uitmaakt van een geregistreerde groepering van huisartsen waarvan een lid het GMD beheert.
5015A0	R	Dentiste temporairement non habilité pour porter en compte la radiographie	Tandarts tijdelijk niet bevoegd om de radiografie in rekening te brengen.
5015A1	R	Le prestataire est égal à celui de la prestation principale	De verstrekker is gelijk aan de verstrekker van de hoofdprestatie.
5015A2	R	Le prestataire n'est pas égal à celui de la prestation principale	De verstrekker is niet gelijk aan de verstrekker van de hoofdprestatie
5015A3	R	Le prestataire n'est pas le pseudo-prestataire 01.00001.06.999	De verstrekker is niet de pseudoverstrekker 01.00001.06.999.
5015A4	R	Le prestataire n'est pas égal à celui de la prestation physique (kine).	De verstrekker is niet gelijk aan de verstrekker van de fysieke verstrekking (kine).
5015B0	R	Dispensateur sanctionné	Verstrekker gesanctioneerd.
501601	B	Norme dispensateur non numérique	Norm verstrekker niet numeriek.
501603	R	Norme dispensateur non autorisée	Norm verstrekker niet toegelaten.
501614	R	Il s'agit d'un honoraire forfaitaire pour soins infirmiers, norme dispensateur = 1 et plusieurs dispensateurs dans les différents ET 50 précédents avec la norme 9	Het betreft een forfaitair honorarium voor verpleegkundige zorgen, norm verstrekker = 1 en verschillende verstrekkers in R 50 met norm 9 die voorafgaan.
501615	R	Il s'agit d'un honoraire forfaitaire pour soins infirmiers, norme dispensateur = 9 et dans les différents enregistrements de type 50 précédents avec la norme 9, il n'y a aucun dispensateur différent de celui mentionné dans la zone 15	Het betreft een forfaitair honorarium voor verpleegkundige zorgen, norm verstrekker = 9 en in de verschillende recordtypes 50 met norm 9 die voorafgaan is geen enkele verstrekker verschillend van diegene vermeld in zone 15.
501616	R	La norme dispensateur = 1 pour le forfait et ≠ 1 pour les pseudo-codes (ou = 1 pour les soins (in)directs et ≠ 1 pour les codes d'intervention).	Norm verstrekker = 1 voor het forfait en ≠ 1 voor de pseudocodes (of = 1 voor de (in)directe zorg en ≠ 1 voor de interventiecodes).
501617	R	La norme dispensateur = 2 pour le forfait et ≠ 2 pour les pseudo-codes (ou = 2 pour les soins (in)directs et ≠ 2 pour les codes d'intervention).	Norm verstrekker = 2 voor het forfait en ≠ 2 voor de pseudocodes (of = 2 voor de (in)directe zorg en ≠ 2 voor de interventiecodes).
501618	R	La norme dispensateur = 9 pour les soins (in)directs et dans tous les codes d’intervention correspondants, le code norme est identique.	Norm verstrekker = 9 voor de (in)directe zorg en in de bijhorende interventiecodes is de normcode overal dezelfde.
501640	R	Norme dispensateur incompatible avec le (pseudo-)code nomenclature	Norm verstrekker niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
501641	R	Norme dispensateur incompatible avec numéro d'identification dispensateur auxiliaire (ET 50 Z 49)	Norm verstrekker niet in overeenstemming met identificatienummer bijkomende verstrekker (R 50 Z 49).
501642	R	Norme dispensateur incompatible avec numéro d'identification dispensateur (ET 50 Z 15)	Norm verstrekker niet in overeenstemming met identificatienummer verstrekker (R 50 Z 15)
501701	B	Prestation relative non numérique	Betrekkelijke verstrekking niet numeriek.
501702	R	Prestation relative avec check-digit erroné	Betrekkelijke verstrekking met foutief controlecijfer.
501703	R	Prestation relative non autorisée	Betrekkelijke verstrekking niet toegelaten.
501704	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
501713	R	La prestation relative pour les soins directs = 421396 (à distance) et au moins 1 des codes d'intervention correspondants n'est pas possible à distance.	Betrekkelijke verstrekking bij directe zorg = 421396 (op afstand) en minstens 1 van de bijhorende interventiecodes is niet mogelijk op afstand.
501720	R	Prestation relative non valable à la date de la prestation	Betrekkelijke verstrekking niet gekend op datum van verstrekking.
501721	R	Prestation relative non facturée	Betrekkelijke verstrekking niet gefactureerd.
501740	R	Prestation relative absente	Betrekkelijke verstrekking afwezig.
501742	R	Prestation relative doit être égale à zéro	Betrekkelijke verstrekking moet gelijk zijn aan nul.
501743	R	Prestation relative ≠ 107575 tandis que la zone 32 = N	Betrekkelijke verstrekking ≠ 107575 terwijl zone 32 = N
501746	S	Code prestation relative exprimant une situation où un accord médecin-conseil est requis et cette condition n’est pas remplie ou une justification manque	Code betrekkelijke verstrekking die een situatie weergeeft waarvoor een akkoord van de adviserend geneesheer vereist is en deze voorwaarde is niet vervuld of een verantwoording ontbreekt
501753	R	Prestation relative incompatible avec le (pseudo-)code nomenclature	Betrekkelijke verstrekking niet in overeenstemming met (pseudo-)nomenclatuur-codenummer.
501901	B	Montant intervention de l'assurance non numérique	Bedrag verzekeringstegemoetkoming niet numeriek.
501903	R	Montant intervention de l'assurance non autorisé	Bedrag verzekeringstegemoetkoming niet toegelaten.
501905	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
501906	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
501920	R	Montant intervention de l'assurance incompatible avec l’engagement de paiement (ET 51 Z 42-45)	Bedrag verzekeringstegemoetkoming niet in overeenstemming met betalingsverbintenis (R 51 Z 42-45).
501940	R	Montant intervention de l'assurance erroné.	Bedrag verzekeringstegemoetkoming niet juist.
501941	R	Montant intervention de l'assurance incompatible avec l'étape de fabrication de la prothèse dentaire	Bedrag verzekeringstegemoetkoming niet in overeenstemming met de fase van vervaardiging van de tandprothese.
501942	R	Somme des montants intervention de l'assurance dépasse le plafond	Som bedragen verzekeringstegemoetkoming overschrijdt plafond.
501943	R	Montant intervention de l'assurance erroné sans communication d’engagement de paiement.	Bedrag verzekeringstegemoetkoming niet juist, zonder mededeling betalingsverbintenis
501944	R	Montant intervention de l'assurance erroné avec communication d’engagement de paiement.	Bedrag verzekeringstegemoetkoming niet juist, met mededeling betalingsverbintenis
501946	R	Montant intervention de l'assurance interdit avec ET 50 Z 33 = 2, 3, 7, 9	Bedrag verzekeringstegemoetkoming verboden met R 50 Z 33 = 2, 3, 7, 9
501948	R	Montant intervention de l'assurance interdit avec ET 50 Z 98 = 1 ou 2	Bedrag verzekeringstegemoetkoming verboden met R 50 Z 98 = 1 of 2.
501949	R	Montant intervention de l'assurance différent de 0 et ET 50 Z 54b = 1	Bedrag verzekeringstegemoetkoming verschillend van nul en R 50 Z 54b = 1.
5019A0	R	Honoraire forfaitaire par admission non réduit et ET 50 Z 3 = 3	Geen gereduceerd forfaitair honorarium per opname en R 50 Z 3 = 3.
5019A1	R	Honoraire forfaitaire par admission réduit et ET 50 Z 3 ≠ 3	Gereduceerd forfaitair honorarium per opname en R 50 Z 3 ≠ 3.
502001	B	Date de prescription non numérique ou format erroné	Datum voorschrift niet numeriek of formaat foutief.
502003	R	Date de prescription non autorisée	Datum voorschrift niet toegelaten.
502004	R	Date de prescription fait défaut alors qu'elle est indispensable	Datum voorschrift ontbreekt terwijl het noodzakelijk is.
502010	R	Date de prescription antérieure à la date d'admission	Datum voorschrift kleiner dan datum van opname.
502011	R	Date de prescription absente et numéro de prescripteur présent	Datum voorschrift afwezig en identificatienummer voorschrijver aanwezig
502012	R	Date de prescription présente et numéro de prescripteur absent (ou norme prescripteur = 3)	Datum voorschrift aanwezig en identificatienummer voorschrijver afwezig (of norm voorschrijver = 3)
502013	R	Date de prescription postérieure à la date de sortie	Datum voorschrift groter dan datum van ontslag.
502014	R	Date de prescription postérieure à la date de prestation et soins nécessitant une prescription	Datum voorschrift groter dan datum van verstrekking en zorgen waarvoor een voorschrift nodig is.
502015	R	Date de prescription postérieure à l'écart autorisé par rapport à la date de prestation pour les soins nécessitant une prescription	Datum voorschrift groter dan de toegestane afwijking met de datum van verstrekking voor zorgen waarvoor een voorschrift nodig is.
502020	R	Date de prescription inconnue dans le fichier de l'O.A.	Datum voorschrift niet gekend in bestand V.I.
502021	R	Date de prescription différente de la date sur le 703ter dans le fichier de l'O.A. ou dans le message MyCarenet 410000	Datum voorschrift verschillend van datum op 703ter in bestand V.I. of in het MyCarenetbericht 410000.
502022	R	La prescription fait défaut	Voorschrift ontbreekt.
502041	R	Hospitalisation inconnue à la date de prescription	Opname niet gekend op datum voorschrift.
502045	R	Bénéficiaire hospitalisé à la date de prescription (prestations ambulatoires)	Rechthebbende opgenomen op datum voorschrift (ambulante verstrekkingen).
502049	R	Patient décédé avant la date de prescription.	Patiënt overleden vóór datum van voorschrift.
502201	B	Nombre d'unités non numérique	Aantal eenheden niet numeriek.
502203	R	Nombre d'unités non autorisé	Aantal eenheden niet toegelaten.
502205	B	Première position de la zone différente de + ou -	Eerste positie van de zone verschillend van + of -.
502206	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
502212	R	Signe nombre d'unités incompatible avec le signe de la zone montant intervention de l'assurance (ET 50 Z 19)	Teken aantal eenheden niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 50 Z 19).
502240	R	Nombre d'unités incompatible avec la période facturée (ET 50 Z 5 et Z 6).	Aantal eenheden niet in overeenstemming met de gefactureerde periode (R 50 Z 5 en Z 6).
502241	R	Nombre d'unités doit être égal à 1	Aantal eenheden moet gelijk zijn aan 1.
502242	R	Nombre d'unités doit être supérieur à 1	Aantal eenheden moet groter zijn dan 1.
502243	R	Nombre de prestations élevé improbable	Onwaarschijnlijk groot aantal verstrekkingen.
502248	R	Zone non négative et il s'agit d'une note de crédit	Zone niet negatief en het gaat om een kredietnota.
502254	R	Plus de 2 prestations à distance consécutives (kiné ou sage-femme) ou plus de 4 prestations de télémonitoring consécutives pour la même pathologie (kiné).	Meer dan 2 opeenvolgende verstrekkingen op afstand (kine of vroedvrouw) of meer dan 4 opeenvolgende verstrekkingen telemonitoring voor dezelfde pathologie (kine).
502255	R	Nombre d'unités maximum de prestation dépassé pendant la période facturée.	Maximum aantal eenheden overschreden tijdens de gefactureerde periode.
502256	R	Nombre d'unités maximum de prestation dépassé pendant la période accordée.	Maximum aantal eenheden overschreden tijdens de toegestane periode.
502257	R	Délai ou nombre d’unités maximum de prestation dépassé pendant la période accordée parce qu’une prestation est déjà payée avec une date de prestation postérieure	Wachttijd of maximum aantal eenheden overschreden tijdens de toegestane periode want een prestatie met latere verstrekkingsdatum is reeds uitbetaald.
502258	R	Nombre maximum de prestations dépassé pour cette dent , ce quadrant ou cette mâchoire	Maximaal aantal verstrekkingen voor deze tand, dit quadrant of kaak overschreden.
5022A1	R	Nombre d'unités maximum de prestation dépassé pour ce numéro d'accord	Maximum aantal eenheden overschreden voor dit nummer akkoord.
502301	B	Code dérogation nombre maximal ou prestation identique non numérique et ET 50 Z 5 ≥ 20180301	Code afwijking maximaal aantal of identieke prestatie niet numeriek en R 50 Z 5 ≥ 20180301.
502303	R	Code dérogation nombre maximal ou prestation identique non autorisé et ET 50 Z 5 ≥ 20180301	Code afwijking maximaal aantal of identieke prestatie niet toegelaten en R 50 Z 5 ≥ 20180301.
502401	B	Numéro d'identification du prescripteur non numérique	Identificatienummer voorschrijver niet numeriek.
502402	R	Numéro d'identification du prescripteur avec check-digit erroné	Identificatienummer voorschrijver met foutief controlecijfer.
502403	R	Numéro d'identification du prescripteur non autorisé	Identificatienummer voorschrijver niet toegelaten.
502404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
502405	R	Numéro d'identification du prescripteur fait défaut, bien qu'il soit indispensable	Identificatienummer voorschrijver ontbreekt terwijl het noodzakelijk is.
502420	R	Numéro d'identification du prescripteur inconnu dans le fichier de l'O.A.	Identificatienummer voorschrijver niet gekend in bestand V.I.
502421	R	Numéro d'identification du prescripteur clôturé ou sanction à la date de prescription	Identificatienummer voorschrijver afgesloten of sanctie op datum van voorschrift.
502422	R	Code qualification inconnu pour ce prescripteur à la date de prescription	Kwalificatiecode niet gekend voor voorschrijver op datum voorschrift.
502440	R	Prescripteur non habilité à prescrire à la date de prescription.	Voorschrijver niet bevoegd voor te schrijven op datum voorschrift.
502442	R	Numéro d'identification du prescripteur doit être égal à zéro	Identificatienummer voorschrijver moet gelijk zijn aan nul
5024A0	R	Prescripteur différent du prestataire de la prestation principale.	De voorschrijver is niet gelijk aan de verstrekker van de hoofdprestatie.
5024B0	R	Prescripteur sanctionné.	Voorschrijver gesanctioneerd.
502601	B	Norme prescripteur non numérique	Norm voorschrijver niet numeriek.
502603	R	Norme prescripteur non autorisée	Norm voorschrijver niet toegelaten.
502619	R	Norme prescripteur incompatible avec le nombre de prescripteurs	Norm voorschrijver niet in overeenstemming met aantal voorschrijvers.
502640	R	Norme prescripteur incompatible avec le (pseudo-) code nomenclature	Norm voorschrijver niet in overeenstemming met (pseudo-)nomenclatuurnummer.
502641	R	Norme prescripteur incompatible avec le numéro du prescripteur (zone 24) et/ou du dispensateur (zone 15)	Norm voorschrijver niet in overeenstemming met nummer voorschrijver (zone 24) en/of verstrekker (zone 15).
502701	B	Montant intervention personnelle patient non numérique	Persoonlijk aandeel patiënt niet numeriek.
502703	R	Montant intervention personnelle patient non autorisé	Persoonlijk aandeel patiënt niet toegelaten.
502705	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
502706	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
502712	R	Signe intervention personnelle patient incompatible avec le signe de la zone montant intervention de l'assurance (ET 50 Z 19)	Teken persoonlijk aandeel patiënt niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 50 Z 19).
502739	R	Montant ET 50 Z 27 ≠ 0 et ET 50 Z 33 = 2 ou 3	Bedrag R 50 Z 27 ≠ 0 en R 50 Z 33 = 2 of 3.
502740	S	Montant de l’intervention personnelle réglementaire patient trop bas et ET 50 Z 33 = 0	Reglementair bedrag persoonlijk aandeel patiënt te laag en R 50 Z 33 = 0.
502741	R	Montant de l’intervention personnelle incorrect	Bedrag persoonlijk aandeel niet juist.
502742	R	Montant de l'intervention personnelle patient trop élevé	Bedrag persoonlijk aandeel patiënt te hoog.
502743	R	Montant ET 50 Z 27 = 0 et ET 50 Z 33 = 0	Bedrag R 50 Z 27 = 0 en R 50 Z 33 = 0.
502744	S	Montant de l’intervention personnelle patient correct et ET 50 Z 33 = 1	Persoonlijk aandeel patiënt juist en R 50 Z 33 = 1.
502745	E	Montant de la contribution forfaitaire soins d’urgence incorrect (prestations avant le 1/7/2007)	Bedrag forfaitaire bijdrage spoed niet juist (prestaties vóór 1/7/2007)
502746	R	Montant intervention personnelle interdit avec ET 50 Z 33 = 2, 3, 7, 9	Bedrag persoonlijk aandeel verboden met R 50 Z 33 = 2, 3, 7, 9.
502747	R	Montant intervention personnelle présent et incompatible avec norme prestation (ET 50 Z 3)	Bedrag persoonlijk aandeel aanwezig en niet in overeenstemming met norm verstrekking (R 50 Z 3).
502748	R	Montant intervention personnelle interdit avec ET 50 Z 98 = 1 ou 2	Bedrag persoonlijk aandeel verboden met R 50 Z 98 = 1 of 2.
502749	R	Montant ET 50 Z 27 différent de 0 et ET 50 Z 54b = 1	Bedrag persoonlijk aandeel verschillend van nul en R 50 Z 54b = 1.
502901	B	Code dent traitée non numérique	Code behandelde tand niet numeriek.
502903	R	Code dent traitée non autorisé	Code behandelde tand niet toegelaten.
502940	R	Code dent traitée absent	Code behandelde tand afwezig.
502953	R	Code dent traitée incompatible avec le (pseudo-)code nomenclature	Code behandelde tand niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
503001	B	Montant supplément non numérique	Bedrag supplement niet numeriek.
503003	R	Montant supplément non autorisé	Bedrag supplement niet toegelaten.
503005	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
503006	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
503012	R	Signe montant supplément incompatible avec le signe de la zone montant intervention de l'assurance (ET 50 Z 19)	Teken bedrag supplement niet in overeenstemming met teken van de zone bedrag verzekeringstegemoetkoming (R 50 Z 19).
503020	R	Montant supplément différent de zéro et patient protégé (message Carenet 721900 zone 323 ou 730000 zone 324 = 01 ou 02) et ET 50 Z 5 < 20130101	Bedrag supplement verschillend van nul en beschermde patiënt (Carenet bericht 721900 zone 323 of 730000 zone 324 = 01 of 02) en R 50 Z 5 < 20130101.
503040	S	Montant supplément erroné	Bedrag supplement niet juist.
503041	S	Montant supplément doit être mentionné pour la prestation reprise en zone 4	Bedrag supplement moet vermeld worden voor verstrekking opgegeven in zone 4.
503042	S	Montant supplément est supérieur au maximum autorisé	Bedrag supplement overschrijdt toegelaten maximum.
503043	R	Montant supplément est supérieur au maximum autorisé	Bedrag supplement overschrijdt toegelaten maximum.
503044	R	Montant supplément ≠ 0 et le montant patient devrait figurer dans la zone intervention personnelle (R 50 Z 27)	Bedrag supplement ≠ 0 en bedrag patiënt moet vermeld worden in zone persoonlijk aandeel (R 50 Z 27).
503045	R	Montant supplément différent de zéro et le patient séjourne dans une chambre commune ou à 2 lits	Bedrag supplement verschillend van nul en de patiënt verblijft in een gemeenschappelijke kamer of tweepersoonskamer.
503046	R	Montant supplément différent de zéro et il s’agit de prestations de remodelage (phase 2) ou de tatouage (phase 3) de la reconstruction mammaire	Bedrag supplement verschillend van nul en het gaat om prestaties van remodellage (fase 2) of van tatoeage (fase 3) van de borstreconstructie.
503047	R	Montant supplément différent de zéro et ET 50 Z 35 = 1 et ET 50 Z 33 ≠ 5	Bedrag supplement verschillend van nul en R 50 Z 35 = 1 en R 50 Z 33 ≠ 5.
503048	R	Montant supplément différent de zéro et ET 50 Z 4 = pseudo-code nomenclature du montant global prospectif	Bedrag supplement verschillend van nul en R 50 Z 4 = pseudo-nomenclatuurcodenummer van het globaal prospectief bedrag.
503049	R	Montant supplément ≠ 0 et ET 50 Z 33 = 9 et type facture (ET 20 Z 10) = 1 ou 5	Bedrag supplement ≠ 0 en R 50 Z 33 = 9 en type factuur (R 20 Z 10) = 1 of 5.
503201	B-	Exception tiers payant non numérique	Uitzondering derdebetalersregeling niet numeriek
503203	R	Exception tiers payant non autorisée et ET 50 Z 5 < 20220501	Uitzondering derdebetalersregeling niet toegelaten en R 50 Z 5 < 20220501
503211	R	Contenu zone différent de zéro et ET 50 Z 5 ≥ 20220501 et < 20240401	Inhoud zone verschillend van nul en R 50 Z 5 ≥ 20220501 en < 20240401
503221	R	Il s'agit d'une exception à l'interdiction du règlement tiers payant mais l'attestation n'est pas fournie avec la facture papier et ET 50 Z 5 < 20220501	Het betreft een uitzondering op verbod tot derdebetalersregeling maar het attest wordt niet meegeleverd met de papieren factuur en R 50 Z 5 < 20220501
503240	R	La mention de l'exception à l'interdiction du règlement tiers payant fait défaut et ET 50 Z 5 < 20220501	Melding van uitzondering op verbod tot derdebetalersregeling ontbreekt en R 50 Z 5 < 20220501
503241	R	Code exception interdiction tiers payant = 2 et il s’agit d’une prestation de l’art.5 §2 de la nomenclature et ET 50 Z 5 ≥ 20151001 et ET 50 Z 5 < 20220501	Code uitzondering op verbod tot derdebetalersregeling = 2 en het gaat om een prestatie van art.5 §2 van de nomenclatuur en R 50 Z 5 ≥ 20151001 en R 50 Z 5 < 20220501
503242	R	Justification ≠ N tandis que zone 17-18 = 107575	Rechtvaardiging ≠ N terwijl zone 17-18 = 107575
503301	B	Code facturation non numérique	Code facturering niet numeriek.
503303	R	Code facturation non autorisé	Code facturering niet toegelaten.
503310	R	Code facturation = 3, 4, 7 ou 8 et type de facture (ET 20 Z 10) ≠ 1 ou 5	Code facturering = 3, 4, 7 of 8 en type factuur (R 20 Z 10) ≠ 1 of 5.
503311	R	Code facturation = 3, 4, 7 ou 8 et prestation non concernée par le MAF	Code facturering = 3, 4, 7 of 8 en prestatie valt buiten MAF.
503320	R	Code facturation = 3 ou 7 et pas de communication par l’OA, " plafond MAF atteint " (message Carenet 721900 Z 313 ou 730000 Z 317= 0)	Code facturering = 3 of 7 en geen mededeling "plafond MAF bereikt" door VI (Carenet bericht 721900 Z 313 of 730000 Z 317= 0).
503321	R	Code facturation ≠ 3, 4, 7, 8 ou 9 et communication, par l’OA, " plafond MAF atteint " (message Carenet 721900 Z 313 ou 730000 Z 317 ≠ 0)	Code facturering ≠ 3, 4, 7, 8 of 9 en mededeling "plafond MAF bereikt" door VI (Carenet bericht 721900 Z 313 of 730000 Z 317 ≠ 0).
503322	R	Code facturation = 6, 7 ou 8 mais pas de reconnaissance ‘interné placé’ connue à l’OA	Code facturering = 6, 7 of 8 maar geen erkenning 'geplaatste geïnterneerde' gekend bij de VI.
503323	R	Code facturation ≠ 6, 7 ou 8 et reconnaissance ‘interné placé’ connue à l’OA	Code facturering ≠ 6, 7 of 8 en erkenning 'geplaatste geïnterneerde' gekend bij de VI.
503324	E	Code facturation = 9 et bénéficiaire n'est pas (encore) connu de l'OA comme appartenant à catégorie sociale spécifique	Code facturering = 9 en rechthebbende is bij de VI (nog) niet gekend als behorend tot specifieke sociale categorie
503325	E	Code facturation ≠ 9 et bénéficiaire appartient à catégorie sociale spécifique	Code facturering ≠ 9 en rechthebbende behoort tot specifieke sociale categorie
503326	R	Code facturation = 9 et il s'agit d'une prestation pour un nouveau-né (ET50 Z10 = 2, 3, 4 ou 5)	Code facturering = 9 en het gaat om een prestatie van een pasgeborene (R50 Z10 = 2, 3, 4 of 5)
503327	R	Réservé (réforme de l’état)	Gereserveerd (staatshervorming)
503328	E	Code facturation = 9 et il s'agit d'une prestation non remboursable	Code facturering = 9 en het gaat om een niet-vergoedbare verstrekking
503401	B	Code membre traité non numérique	Code behandeld lid niet numeriek.
503403	R	Code membre traité non autorisé	Code behandeld lid niet toegelaten.
503411	R	Code membre traité absent alors qu'il est obligatoire	Code behandeld lid afwezig terwijl dat verplicht is.
503501	B	Code prestataire conventionné non numérique	Code geconventioneerde verstrekker niet numeriek.
503503	R	Code prestataire conventionné non autorisé	Code geconventioneerde verstrekker niet toegelaten.
503520	R	Code prestataire conventionné inconnu dans le fichier de l'O.A.	Code geconventioneerde verstrekker niet gekend in bestand V.I.
503540	R	Code prestataire conventionné incompatible avec le (pseudo-) code nomenclature	Code geconventionneerd verstrekker niet in overeenstemming met (pseudo-) nomenclatuurnummer.
503601	B	Heure de prestation non numérique	Uur van prestatie niet numeriek.
503603	R	Heure de prestation non autorisée	Uur van prestatie niet toegelaten.
503801	B	Numéro d'identification administrateur du sang non numérique	Identificatienummer toedienaar bloed niet numeriek.
503802	R	Numéro d'identification administrateur du sang avec check-digit erroné	Identificatienummer toedienaar bloed met foutief controlecijfer.
503803	R	Numéro d'identification administrateur du sang non autorisé	Identificatienummer toedienaar bloed niet toegelaten.
503804	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
503811	R	Numéro d'identification administrateur du sang absent et (pseudo-)code nomenclature correspond à du "sang"	Identificatienummer toedienaar bloed afwezig en (pseudo-)nomenclatuurcodenummer in overeenstemming met "bloed".
503812	R	Numéro d'identification administrateur du sang présent et (pseudo-)code nomenclature ne correspond pas à du "sang"	Identificatienummer toedienaar bloed aanwezig en (pseudo-)nomenclatuurcodenummer niet in overeenstemming met "bloed".
503820	R	Numéro d'identification administrateur du sang inconnu dans le fichier de l'O.A.	Identificatienummer toedienaar bloed niet gekend in bestand V.I.
503821	R	Numéro d'identification administrateur du sang clôturé ou sanction	Identificatienummer toedienaar bloed gesloten of sanctie.
503822	R	Code qualification inconnu pour l'administrateur du sang à la date de prestation	Kwalificatiecode onbekend voor toedienaar bloed op datum van verstrekking.
503840	R	L'administrateur du sang est inapte	Toedienaar bloed ongeschikt.
503901	B	Numéro d'attestation d'administration non numérique	Nummer attest van toediening niet numeriek.
503903	R	Numéro d'attestation d'administration non autorisé	Nummer attest van toediening niet toegelaten.
503911	R	Numéro d'attestation d'administration absent et (pseudo-)code nomenclature correspond à du "sang"	Nummer attest van toediening afwezig en (pseudo-)nomenclatuurcodenummer in overeenstemming met "bloed".
503912	R	Numéro d'attestation d'administration présent et (pseudo-)code nomenclature ne correspond pas à du "sang"	Nummer attest van toediening aanwezig en (pseudo-)nomenclatuurcodenummer niet in overeenstemming met "bloed".
504111	R	Numéro bon de délivrance ou sac absent et (pseudo-)code nomenclature correspond à du "sang"	Nummer afleveringsbon of zak afwezig en (pseudo-)nomenclatuurcodenummer in overeenstemming met "bloed".
504112	R	Numéro bon de délivrance ou sac présent et (pseudo-)code nomenclature ne correspond pas à du "sang"	Nummer afleveringsbon of zak aanwezig en (pseudo-)nomenclatuurcodenummer niet in overeenstemming met "bloed".
504301	B	Code implant non numérique	Code implant niet numeriek.
504302	R	Code implant avec check-digit erroné	Code implant met foutief controlecijfer.
504303	R	Code implant non autorisé	Code implant niet toegelaten.
504311	R	Code implant absent et valeur 1 ou 2 dans la zone « identificationZone43 » du fichier de référence LIST	Code implant afwezig en waarde 1 of 2 in de zone identificationZone43 van het referentiebestand LIST.
504312	R	Code implant présent et valeur 0 dans la zone « identificationZone43 » du fichier de référence LIST	Code implant aanwezig en waarde 0 in de zone identificationZone43 van het referentiebestand LIST.
504313	R	Code identification capteur dans le cadre de la convention diabète absent alors qu'il est obligatoire.	Identificatiecode sensor in het kader van de diabetesovereenkomst afwezig terwijl dat verplicht is.
504314	R	Code identification capteur dans le cadre de la convention diabète présent alors qu'il n'est pas obligatoire	Identificatiecode sensor in het kader van de diabetesovereenkomst aanwezig terwijl dat niet verplicht is.
504320	R	Code implant inconnu dans le fichier de l'O.A. à la date de prestation	Code implant niet gekend in bestand V.I. op datum van verstrekking.
504342	R	Code implant doit être égal à zéro	Code implant moet gelijk zijn aan nul.
504411	R	Libellé du produit absent alors qu'il est exigé	Omschrijving product afwezig terwijl het vereist is.
504412	R	Libellé du produit présent alors qu'il n’est pas exigé	Omschrijving product aanwezig terwijl het niet vereist is.
504601	B	Norme plafond non numérique	Norm plafond niet numeriek.
504603	R	Norme plafond non autorisée	Norm plafond niet toegelaten.
504640	R	Norme plafond = 8 pour une série de prestations pour patients hospitalisés et il s'agit de prestations ambulatoires	Norm plafond = 8 voor een reeks verstrekkingen voor gehospitaliseerde patiënten en ambulante verstrekkingen.
504641	R	Norme plafond incompatible avec le (pseudo-)code nomenclature	Norm plafond niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
504642	R	Norme plafond = 7 non précédée par un enregistrement de type 50 avec norme plafond = 8	Norm plafond = 7 niet voorafgegaan door een R 50 met norm plafond = 8.
504643	R	Norme plafond incompatible avec le numéro de la prestation	Norm plafond niet in overeenstemming met nummer van verstrekking.
504645	R	Norme plafond = 7 et montant O.A. égal au tarif officiel	Norm plafond = 7 en bedrag V.I. gelijk aan officieel tarief.
504646	R	Norme plafond = 8 et montant O.A. inférieur au tarif officiel	Norm plafond = 8 en bedrag V.I. kleiner dan officieel tarief.
504701	B	Valeur de base prestation non numérique	Basiswaarde verstrekking niet numeriek.
504703	R	Valeur de base prestation non autorisée	Basiswaarde verstrekking niet toegelaten.
504705	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
504706	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
504712	R	Signe valeur de base prestation incompatible avec le signe de la zone nombre d'unités (ET 50 Z 22)	Teken basiswaarde verstrekking niet in overeenstemming met teken van de zone aantal eenheden (R 50 Z 22).
504750	R	Valeur de base prestation différente de zéro et ET 50 Z 54b ≠ 1	Basiswaarde verstrekking verschillend van nul en R 50 Z 54b ≠ 1.
504751	R	Valeur de base prestation égale à zéro et ET 50 Z 30-31 ≠ 0 et ET 50 Z 54b = 1	Basiswaarde verstrekking gelijk aan nul en R 50 Z 30-31 ≠ 0 en R 50 Z 54b = 1.
504801	B	Code transplantation non numérique	Code transplantatie niet numeriek.
504803	R	Code transplantation non autorisé	Code transplantatie niet toegelaten.
504840	R	Code transplantation incompatible avec le (pseudo-)code nomenclature	Code transplantatie niet in overeenstemming met (pseudo-)nomenclatuurcodenummer.
504901	B	Numéro d’identification dispensateur auxiliaire non numérique	Identificatienummer bijkomende verstrekker niet numeriek.
504902	R	Numéro d'identification dispensateur auxiliaire avec check-digit erroné	Identificatienummer bijkomende verstrekker met foutief controlecijfer.
504903	R	Numéro d'identification dispensateur auxiliaire non autorisé	Identificatienummer bijkomende verstrekker niet toegelaten.
504904	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
504911	R	Numéro d'identification de l’aide soignant/hygiéniste bucco-dentaire absent et ET 50 Z 16 = 2	Identificatienummer zorgkundige/mondhygiënist afwezig en R 50 Z 16 = 2.
504912	R	Numéro d’identification de l’aide soignant/hygiéniste bucco-dentaire présent et ET 50 Z 16 ≠ 2	Identificatienummer zorgkundige/mondhygiënist aanwezig en R 50 Z 16 ≠ 2.
504913	R	Numéro d'identification du gestionnaire du DMG absent et ET 50 Z 16 = 4	Identificatienummer beheerder van het GMD afwezig en R 50 Z 16 = 4.
504914	R	Numéro d’identification du gestionnaire du DMG présent et ET 50 Z 16 ≠ 4	Identificatienummer beheerder van het GMD aanwezig en R 50 Z 16 ≠ 4.
504915	R	Numéro d'identification dispensateur auxiliaire est identique au numéro d'identification dispensateur (ET 50 Z 15) et ET 50 Z 16 = 4	Identificatienummer bijkomende verstrekker gelijk aan het identificatienummer verstrekker (R 50 Z 15) et R 50 Z 16 = 4.
504916	R	Numéro d'identification du médecin stagiaire en médecine générale absent et ET 50 Z 16 = 2 et ET 10 Z 22-23 ≥ 0201510 ou ET 50 Z 16 = 5 et ET 10 Z 22-23 ≥ 0201601.	Identificatienummer stagedoende geneesheer in huisartsengeneeskunde afwezig en R 50 Z 16 = 2 en R 10 Z 22-23 ≥ 0201510 of R 50 Z 16 = 5 en R 10 Z 22-23 ≥ 0201601
504917	R	Numéro d'identification du médecin stagiaire en médecine générale présent et ET 50 Z 16 ≠ 2 et ET 10 Z 22-23 ≥ 0201510 ou ET 50 Z 16 ≠ 5 et ET 10 Z 22-23 ≥ 0201601	Identificatienummer stagedoende geneesheer in huisartsengeneeskunde aanwezig en R 50 Z 16 ≠ 2 en R 10 Z 22-23 ≥ 0201510 of R 50 Z 16 ≠ 5 en R 10 Z 22-23 ≥ 0201601.
504918	R	Le dispensateur auxiliaire est un infirmier mais différent du dispensateur dans l’ET 50 Z 15	De bijkomende verstrekker is een verpleegkundige maar verschillend van de verstrekker in R 50 Z 15
504920	R	Numéro d'identification dispensateur auxiliaire inconnu dans le fichier de l'O.A.	Identificatienummer bijkomende verstrekker niet gekend in bestand V.I.
504940	R	Numéro d'identification n’est pas celui du gestionnaire du DMG et ET 50 Z 16 = 4.	Identificatienummer is niet dat van de beheerder van het GMD en R 50 Z 16 = 4.
504941	R	Dispensateur auxiliaire non habilité à exécuter la prestation	Bijkomende verstrekker niet bevoegd om de verstrekking uit te voeren.
504942	R	ET 50 Z 16 = 1 et le dispensateur auxiliaire n’est pas un infirmier	R 50 Z 16 = 1 en de bijkomende verstrekker is geen verpleegkundige
504943	R	Pour le forfait (ou les soins (in)directs), ET 50 Z 16 = 1 ou 2 et le dispensateur auxiliaire n’est pas le même pour tous les pseudo-codes (ou codes d'intervention).	Voor het forfait (of de (in)directe zorg), R 50 Z 16 = 1 of 2 en de bijkomende verstrekker is niet dezelfde voor alle pseudocodes (of interventiecodes).
504944	R	Pour le forfait (ou les soins (in)directs), ET 50 Z 16 = 9 et le dispensateur auxiliaire est le même pour tous les pseudo-codes (ou codes d'intervention).	Voor het forfait (of de (in)directe zorg), R 50 Z 16 = 9 en de bijkomende verstrekker is dezelfde voor alle pseudocodes (of interventiecodes).
5049A0	R	Aide-soignant non habilité à éxécuter le traitement dans le cadre des forfaits palliatifs (art 8, § 12, 4°)	Zorgkundige niet bevoegd om handeling uit te voeren in het kader van palliatieve forfaits (art 8, § 12, 4°).
505001	B	Contenu de la zone 50b différent de 0 et ET 50 Z 5 < 20230701.	Inhoud zone 50b verschillend van nul en R 50 Z 5 < 20230701.
505003	R	Pourcentage dans le forfait non autorisé.	Aandeel in forfait niet toegelaten.
505004	B	Pourcentage dans le forfait non numérique et ET 50 Z 5 ≥ 20211001.	Aandeel in forfait niet numeriek en R 50 Z 5 ≥ 20211001.
505008	B	Indication prestation dans le cadre de la lecture eID non autorisée.	Aanduiding prestatie in kader van lectuur eID niet toegelaten.
505009	B	Indication prestation dans le cadre de la lecture eID non numérique et ET 50 Z 5 ≥ 20230701.	Aanduiding prestatie in kader van lectuur eID niet numeriek en R 50 Z 5 ≥ 20230701.
505010	R	Pourcentage dans le forfait absent et il s’agit d’un enregistrement statistique avec une prestation de base (enregistrement avec Z 3 = 9 et avec Z 4 = pseudo-code de la prestation de base)	Aandeel in forfait afwezig en het gaat om een statistische record met basisverstrekking (record met Z 3 = 9 en met Z 4 = pseudo-code basisverstrekking)
505011	R	Somme des zones 50a pour les différents enregistrements statistiques des prestations de base dans un forfait différent de 100	Som van de zones 50a van de verschillende statistische records met basisverstrekkingen binnen één forfait verschillend van 100.
505012	R	Pourcentage dans le forfait présent mais il ne s’agit pas d’enregistrement statistique avec une prestation de base (enregistrement avec Z 3 = 9 et avec Z 4 = pseudo-code de la prestation de base)	Aandeel in forfait aanwezig en het gaat niet om een statistische record met basisverstrekking (record met Z 3 = 9 en met Z 4 = pseudo-code basisverstrekking)
505101	B	Site hospitalier non numérique	Ziekenhuissite niet numeriek.
505103	R	Site hospitalier non autorisé	Ziekenhuissite niet toegelaten.
505104	B	Deux premiers chiffres de la zone différents de zéro	Twee eerste cijfers van de zone verschillend van nul.
505111	R	Site hospitalier fait défaut, bien qu'il soit indispensable.	Ziekenhuissite ontbreekt terwijl ze noodzakelijk is.
505112	R	Site hospitalier présent et ET 50 Z 14 ≠ numéro hôpital commençant par 710/719/720.	Ziekenhuissite aanwezig en R 50 Z 14 ≠ nummer ziekenhuis beginnend met 710/719/720.
505120	R	Site hospitalier inconnu dans le fichier de l’OA.	Ziekenhuissite niet gekend in bestand VI.
505121	R	Site hospitalier ne correspond pas au numéro de l’hôpital dans l’ET 50 Z 14.	Ziekenhuissite niet in overeenstemming met nummer ziekenhuis in R 50 Z 14.	Deze controle wordt niet uitgevoerd in het kader van de vervoerskosten. Ce contrôle n'est pas effectué dans le cadre des frais de transport.
505143	R	Site hospitalier pas le même pour tous les pseudocodes du bloc implants.	Ziekenhuissite niet hetzelfde voor alle pseudocodes uit het blok implantaten.
505201	B	Contenu zone 52b différent de zéro.	Inhoud zone 52b verschillend van nul.
505202	R-	Identification association bassin de soins avec check-digit erroné.	Identificatie associatie zorggebied met foutief controlecijfer.
505203	R	Numéro de référence prescription de renvoi électronique non autorisé.	Referentienummer digitaal verwijsvoorschrift niet toegelaten.
505204	B-	Premier chiffre de la zone différent de zéro.	Eerste cijfer van de zone verschillend van nul.
505208	R	Numéro de référence prescription de renvoi électronique rempli, mais aucune prescription de renvoi électronique valable existe pour les soins attestés.	Referentienummer digitaal verwijsvoorschrift ingevuld, maar er bestaat geen geldig digitaal verwijsvoorschrift voor de geattesteerde zorgen.
505220	R-	Identification association bassin de soins inconnue dans le fichier de l’OA.	Identificatie associatie zorggebied niet gekend in bestand VI.
505303	R	Numéro de course non autorisé	Ritnummer niet toegelaten.
505304	R	Structure du numéro de course ne correspond pas à la description de la structure dans l’ET 50 Z 53-54a	Structuur van het ritnummer niet in overeenstemming met de beschrijving van de structuur in R 50 Z 53-54a.
505305	R	Numéro de course fait défaut, bien qu'il soit indispensable et ET 50 Z 5 ≥ 20150401	Ritnummer ontbreekt terwijl het noodzakelijk is en R 50 Z 5 ≥ 20150401.
505403	R	Flag Gps non autorisé	Flag Gps niet toegelaten.
505404	B	Flag Gps non numérique et ET 50 Z 5 ≥ 20190101	Flag Gps niet numeriek en R 50 Z 5 ≥ 20190101.
505408	B	Contenu zone 54c différent de zéro.	Inhoud zone 54c verschillend van nul.
505409	B	Contenu zone 54b différent de zéro et ET 50 Z 5 < 20190101	Inhoud zone 54b verschillend van nul en R 50 Z 5 < 20190101.
505441	R	Flag Gps incompatible avec le code nomenclature	Flag Gps niet in overeenstemming met het nomenclatuurcodenummer.
505443	R	Flag Gps = 0 et ET 50 Z 19 ou/et ET 50 Z 27 diffèrent de 0 et il s’agit d’un séjour soins à basse variabilité	Flag Gps = 0 en R 50 Z 19 of/en R 50 Z 27 verschillend van nul en het gaat om een verblijf laagvariabele zorg.
505501	B	Contenu zone différent de zéro et ET 50 Z 5 < 20100501	Inhoud zone verschillend van nul en R 50 Z 5 < 20100501.
505502	R	Code notification implant avec check-digit erroné	Notificatiecode implantaat met foutief controlecijfer.
505503	R	Code notification implant non autorisé	Notificatiecode implantaat niet toegelaten.
505504	B	Code notification implant non numérique et ET 50 Z 5 ≥ 20100501	Notificatiecode implantaat niet numeriek en R 50 Z 5 ≥ 20100501.
505511	R	Code notification implant absent et valeur 1 ou 2 dans la zone notificationZone55 du fichier de référence LIST	Notificatiecode implantaat afwezig en waarde 1 of 2 in de zone notificationZone55 van het referentiebestand LIST.
505512	R	Code notification implant présent et valeur 0 dans la zone notificationZone55 du fichier de référence LIST	Notificatiecode implantaat aanwezig en waarde 0 in de zone notificationZone55 van het referentiebestand LIST.
505520	R	Code notification implant inconnu dans le fichier de l'O.A. à la date de prestation	Notificatiecode implantaat niet gekend in bestand V.I. op datum van verstrekking.
505542	R	Code notification implant doit être égal à zéro	Notificatiecode implantaat moet gelijk zijn aan nul.
505701	B	Contenu zone différent de zéro et ET 50 Z 5 < 20150401	Inhoud zone verschillend van nul en R 50 Z 5 < 20150401.
505702	R	Code d’enregistrement avec check-digit erroné	Registratiecode met foutief controlecijfer.
505703	R	Code d’enregistrement non autorisé	Registratiecode niet toegelaten.
505704	B	Code d’enregistrement non numérique et ET 50 Z 5 ≥ 20150901	Registratiecode niet numeriek en R 50 Z 5 ≥ 20150901.
505711	R	Code d’enregistrement absent alors qu'il est obligatoire	Registratiecode afwezig terwijl dat verplicht is.
505712	R	Code d’enregistrement présent alors qu'il n'est pas obligatoire	Registratiecode aanwezig terwijl dat niet verplicht is.
505742	R	Code d’enregistrement doit être égal à zéro et ET 50 Z 5 ≥ 20150901	Registratiecode moet gelijk zijn aan nul en R 50 Z 5 ≥ 20150901.
505801	B	Contenu zone différent de zéro et ET 50 Z 5 < 20150401	Inhoud zone verschillend van nul en R 50 Z 5 < 20150401.
505901	B	Contenu zone différent de zéro et ET 50 Z 5 < 20150401	Inhoud zone verschillend van nul en R 50 Z 5 < 20150401.
509801	B	Contenu zone différent de zéro et ET 10 Z 22-23 < 0201609	Inhoud zone verschillend van nul en R 10 Z 22-23 < 0201609.
509803	R	Flag tva non autorisé	Flag btw niet toegelaten.
509804	B	Flag tva non numérique	Flag btw niet numeriek.
509902	B	Chiffre de contrôle de l'enregistrement erroné	Controlecijfer van het record foutief.
510101	B	Type d'enregistrement non numérique	Recordtype niet numeriek.
510103	B	Type d'enregistrement non autorisé	Recordtype niet toegelaten.
510110	B	Enregistrement de type 51 non précédé par un enregistrement de type 50	Recordtype 51 niet voorafgegaan door een recordtype 50.
510111	B	Enregistrement de type 51 non suivi par un enregistrement de type 50, 52 ou 80	Recordtype 51 niet gevolgd door een recordtype 50, 52 of 80.
510119	R	Enregistrement rejeté suite à une erreur dans l'enregistrement 50 correspondant	Record verworpen om reden van fout in het betreffende record 50.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage/Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs.
510120	R	Enregistrement rejeté suite à une erreur dans l'enregistrement 52 correspondant	Record verworpen om reden van fout in het betreffende record 52.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage/Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs. Deze foutcode mag pas gebruikt worden vanaf het ogenblik dat de lectuur van het elektronisch identiteitsdocument verplicht is/Ce code erreur pourra seulement être utilisé à partir du moment où la lecture du document d’identité électronique sera obligatoire.
510130	R	Prestation refusée - voir motif du refus dans la zone de commentaires du fichier de décompte (Z 149) ou dans courrier séparé	Verstrekking geweigerd - reden van weigering in de zone commentaar van het afrekeningsbestand (Z 149) of in apart schrijven.
510201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek.
510203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.
510210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.
510301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
510401	B	(Pseudo-)code nomenclature non numérique	(Pseudo-)nomenclatuurcodenummer niet numeriek.
510402	R	(Pseudo-)code nomenclature avec check-digit erroné	(Pseudo-)nomenclatuurcodenummer met foutief controlecijfer.
510403	R	(Pseudo-)code nomenclature non autorisé	(Pseudo-)nomenclatuurcodenummer niet toegelaten.
510404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
510412	R	Contenu différent de la zone 4 de l'enregistrement 50 correspondant	Inhoud verschillend van de zone 4 van het overeenkomstig record 50
510414	R	(Pseudo-)code nomenclature incompatible avec le type d'enregistrement	(Pseudo-)nomenclatuurcodenummer niet in overeenstemming met recordtype.
510420	R	(Pseudo-)code nomenclature non valable à la date mentionnée dans l'ET 51 Z 5	(Pseudo-)nomenclatuurcodenummer niet gekend op datum vermeld in R 51 Z 5.
510501	B	Date prestation non numérique ou format erroné	Datum verstrekking niet numeriek of formaat foutief.
510503	R	Date prestation non autorisée	Datum verstrekking niet toegelaten.
510512	R	Contenu différent de la zone 5 de l'enregistrement 50 correspondant	Inhoud verschillend van de zone 5 van het overeenkomstig record 50
510601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
510701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
510801	B	Numéro d'identification du bénéficiaire non numérique	Identificatienummer rechthebbende niet numeriek.
510802	R	Numéro d'identification du bénéficiaire avec check-digit erroné	Identificatienummer rechthebbende met foutief controlecijfer.
510803	R	Numéro d'identification du bénéficiaire non autorisé	Identificatienummer rechthebbende niet toegelaten.
510810	R	Numéro d'identification du bénéficiaire absent	Identificatienummer rechthebbende afwezig.
510812	R	Contenu différent de la zone 8 de l'enregistrement 20 correspondant	Inhoud verschillend van de zone 8 van het overeenkomstig record 20.
510901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
511001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
511101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
511201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
511301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
511401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
511501	B	Numéro d'identification du dispensateur non numérique	Identificatienummer verstrekker niet numeriek.
511502	R	Numéro d'identification du dispensateur avec check-digit erroné	Identificatienummer verstrekker met foutief controlecijfer.
511503	R	Numéro d'identification du dispensateur non autorisé	Identificatienummer verstrekker niet toegelaten.
511504	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
511512	R	Contenu différent de la zone 15 de l'enregistrement 50 correspondant	Inhoud verschillend van de zone 15 van het overeenkomstig record 50.
511601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
511701	B	Contenu zone différent de zéro et ET 50 Z 5 < 20161201	Inhoud zone verschillend van nul en R 50 Z 5 < 20161201.
511702	R	Prestation relative avec check-digit erroné	Betrekkelijke verstrekking met foutief controlecijfer.
511703	R	Prestation relative non autorisée	Betrekkelijke verstrekking niet toegelaten.
511704	R	Prestation relative non numérique	Betrekkelijke verstrekking niet numeriek.
511705	R	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
511712	R	Contenu différent de la zone 17-18 de l'enregistrement 50 correspondant	Inhoud verschillend van de zone 17-18 van het overeenkomstig record 50.
511740	R	Prestation relative absente	Betrekkelijke verstrekking afwezig.
511742	R	Prestation relative doit être égale à zéro	Betrekkelijke verstrekking moet gelijk zijn aan nul.
511801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
511901	B	Montant intervention de l'assurance non numérique	Bedrag verzekeringstegemoetkoming niet numeriek.
511903	R	Montant intervention de l'assurance non autorisé	Bedrag verzekeringstegemoetkoming niet toegelaten.
511905	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
511906	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
511912	R	Contenu différent de la zone 19 de l'enregistrement 50 correspondant	Inhoud verschillend van de zone 19 van het overeenkomstig record 50.
512001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
512101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
512201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
512301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
512401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
512501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
512601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
512701	B	CT1 - CT2 non numérique	C.G.1 - C.G.2 niet numeriek.
512703	R	CT1 - CT2 non autorisé	C.G.1 - C.G.2 niet toegelaten.
512704	B	Quatre premiers chiffres de la zone différents de zéro	Eerste vier cijfers van de zone verschillend van nul.
512712	R	Contenu différent de la zone 27 de l'enregistrement 20 correspondant	Inhoud verschillend van de zone 27 van het overeenkomstig record 20.
512801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
512901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
513901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
514001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
514101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
514201	B	Parties N, V et A des données de référence réseau non numériques	Delen N, V en A van referentiegegevens netwerk niet numeriek.
514203	R	Données de référence réseau non autorisées	Referentiegegevens netwerk niet toegelaten.
514225	R	Numéro d'agrément de la consultation du réseau incorrect	Erkenningsnummer netwerkconsultatie niet correct.
514231	S	Format erroné	Formaat foutief.
514331	S	Format erroné	Formaat foutief.
514332	R	Parties N et V de la zone 42-45 différentes de 0	Delen N en V van de zone 42-45 verschillend van 0.
514431	S	Format erroné	Formaat foutief.
514531	S	Format erroné	Formaat foutief.
514533	R	Partie A de la zone 42-45 différente de 2	Deel A van de zone 42-45 verschillend van 2.
514601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
514701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
514801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
514901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515501	B	Date communication information non numérique ou format erroné	Datum mededeling informatie niet numeriek of formaat foutief.
515503	R	Date communication information non autorisée	Datum mededeling informatie niet toegelaten
515511	R	Date communication information présente et partie A de la zone 42-45 différente de 2	Datum mededeling informatie aanwezig en deel A van de zone 42-45 verschillend van 2.
515525	R	Date communication information postérieure de plus de 2 mois par rapport à la date de prestation (ET 51 Z 5)	Datum mededeling informatie meer dan 2 maand groter dan datum verstrekking (R 51 Z 5).
515601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
515901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
519801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
519902	B	Chiffre de contrôle de l'enregistrement erroné	Controlecijfer van het record foutief.
520101	B	Type d'enregistrement non numérique	Recordtype niet numeriek.
520103	B	Type d'enregistrement non autorisé	Recordtype niet toegelaten.
520110	B	Enregistrement de type 52 non précédé par un enregistrement de type 50 ou 51	Recordtype 52 niet voorafgegaan door een recordtype 50 of 51.
520111	B	Enregistrement de type 52 non suivi par un enregistrement de type 50 ou 80	Recordtype 52 niet gevolgd door een recordtype 50 of 80.
520119	R	Enregistrement rejeté suite à une erreur dans l'enregistrement 50 correspondant	Record verworpen om reden van fout in het betreffende record 50.	Deze foutcode wordt niet in rekening gebracht bij de berekening van het foutenpercentage/Ce code erreur n'est pas pris en compte pour le calcul du pourcentage d'erreurs.
520201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek.
520203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.
520210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.
520301	B	Contenu zone différent de zéro et ET 10 Z 22-23 < 0201701	Inhoud zone verschillend van nul en R 10 Z 22-23 < 0201701.
520303	R	Raison encodage manuel non autorisé	Reden manuele invoering niet toegelaten.
520304	R	Raison encodage manuel fait défaut alors qu'elle est indispensable (ET 52 Z 9 = 4)	Reden manuele invoering ontbreekt terwijl het noodzakelijk is (R 52 Z 9 = 4).
520309	B	Raison encodage manuel non numérique et date de prestation < 01/01/2027.	Reden manuele invoering niet numeriek en datum van verstrekking < 01/01/2027.
520310	R	Raison encodage manuel incompatible avec le type de saisie	Reden manuele invoering niet in overeenstemming met het type van lezing.
520311	R	Raison encodage manuel = 8 et il ne s’agit pas du cas d’un bénéficiaire qui décède lors de la période de confection d’une prothèse dentaire (pseudo-codes spécifiques dans les enregistrements statistiques précédents) et il ne s’agit pas de travail prothétique pour un patient cancéreux ou en cas d’anodontie et/ou d’oligodontie interrompu prématurément (pseudo-codes ‘prestation relative’ spécifiques).	Reden manuele invoering = 8 en het gaat niet om tandprothesen waarbij de rechthebbende overleden is tijdens de confectieperiode (specifieke pseudo-codes in voorafgaande statistische records) en het gaat niet om prothetische werken voor kankerpatiënten of bij anodontie en/of oligodontie die voortijdig afgebroken worden (specifieke pseudo-codes betrekkelijke verstrekking).	Type d'erreur en phase test + monitoring : E
520401	B	(Pseudo-)code nomenclature non numérique	(Pseudo-)nomenclatuurcodenummer niet numeriek.
520412	R	Contenu différent de la zone 4 de l'enregistrement 50 correspondant	Inhoud verschillend van de zone 4 van het overeenkomstig record 50
520501	B	Date prestation non numérique ou format erroné	Datum verstrekking niet numeriek of formaat foutief.
520512	R	Contenu différent de la zone 5 de l'enregistrement 50 correspondant	Inhoud verschillend van de zone 5 van het overeenkomstig record 50
520601	B	Date de lecture document identité électronique non numérique ou format erroné	Datum van lezing elektronisch identiteitsdocument niet numeriek of formaat foutief.
520603	R	Date de lecture document identité électronique non autorisée	Datum van lezing elektronisch identiteitsdocument niet toegelaten.
520604	R	Date de lecture document identité électronique fait défaut alors qu'elle est indispensable.	Datum van lezing elektronisch identiteitsdocument ontbreekt terwijl het noodzakelijk is.
520701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
520801	B	Numéro d'identification du bénéficiaire non numérique	Identificatienummer rechthebbende niet numeriek.
520812	R	Contenu différent de la zone 8 de l'enregistrement 20 correspondant	Inhoud verschillend van de zone 8 van het overeenkomstig record 20.
520903	R	Type de saisie document identité électronique non autorisé	Type van lezing elektronisch identiteitsdocument niet toegelaten.
520904	R	Type de saisie document identité électronique fait défaut alors qu'il est indispensable	Type van lezing elektronisch identiteitsdocument ontbreekt terwijl het noodzakelijk is.
520910	R	Type de saisie incompatible avec le type de support	Type van lezing niet in overeenstemming met het type van drager.
521003	R	Type de support document identité électronique non autorisé	Type van drager van elektronisch identiteitsdocument niet toegelaten.
521004	R	Type de support document identité électronique fait défaut alors qu'il est indispensable	Type van drager van elektronisch identiteitsdocument ontbreekt terwijl het noodzakelijk is.
521101	B	Contenu zone différent de zéro et ET 10 Z 22-23 < 0201701	Inhoud zone verschillend van nul en R 10 Z 22-23 < 0201701.
521103	R	Raison utilisation vignette non autorisée	Reden gebruik vignet niet toegelaten.
521104	R	Raison utilisation vignette fait défaut alors qu'elle est indispensable (ET 52 Z 10 = 7)	Reden gebruik vignet ontbreekt terwijl het noodzakelijk is (R 52 Z 10 = 7).
521105	R	Raison utilisation vignette = 1 interdite pour cette prestation	Reden gebruik vignet = 1 verboden voor deze prestatie.
521109	B	Raison utilisation vignette non numérique	Reden gebruik vignet niet numeriek.
521110	R	Raison utilisation vignette incompatible avec le type de support	Reden gebruik vignet niet in overeenstemming met het type van drager.
521201	B	Heure de lecture document identité électronique non numérique ou format erroné.	Uur van lezing van het elektronisch identiteitsdocument niet numeriek of formaat foutief.
521203	R	Heure de lecture document identité électronique non autorisée.	Uur van lezing van het elektronisch identiteitsdocument niet toegelaten.
521204	R	Heure de lecture document identité électronique fait défaut alors qu'elle est indispensable.	Uur van lezing van het elektronisch identiteitsdocument ontbreekt terwijl het noodzakelijk is.
521401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
521501	B	Numéro d'identification du dispensateur non numérique	Identificatienummer verstrekker niet numeriek.
521512	R	Contenu différent de la zone 15 de l'enregistrement 50 correspondant	Inhoud verschillend van de zone 15 van het overeenkomstig record 50
521603	R	Numéro de série non autorisé	Serienummer niet toegelaten
521604	R	Numéro de série fait défaut alors qu'il est indispensable et ET 52 Z 10 ≠ 0, 7, 8, 9 ou A	Serienummer ontbreekt terwijl het noodzakelijk is en R 52 Z 10 ≠ 0, 7, 8, 9 of A.
521610	R	Numéro de série ≠ 12 chiffres et ET 52 Z 10 = 1	Serienummer ≠ 12 cijfers en R 52 Z 10 = 1
521611	R	Numéro de série ≠ 9 chiffres ou ≠ de B + 9 chiffres et ET 52 Z 10 = 2	Serienummer ≠ 9 cijfers of van B + 9 cijfers en R 52 Z 10 = 2
521612	R	Numéro de série ≠ 10 chiffres et ET 52 Z 10 = 4	Serienummer ≠ 10 cijfers en R 52 Z 10 = 4
521701	B	Numéro document justificatif non numérique	Nummer van bewijsstuk niet numeriek
521703	R	Numéro document justificatif non autorisé	Nummer van bewijsstuk niet toegelaten.
521704	R	Numéro document justificatif fait défaut alors qu'il est indispensable	Nummer van bewijsstuk ontbreekt terwijl het noodzakelijk is
521801	B	Numéro de l’appareil non numérique	Nummer toestel niet numeriek.
521802	R	Numéro de l’appareil avec check-digit erroné	Nummer toestel met foutief controlecijfer.
521803	R	Numéro de l’appareil non autorisé	Nummer toestel niet toegelaten.
521804	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
521805	R	Numéro de l’appareil fait défaut alors qu'il est indispensable	Nummer toestel ontbreekt terwijl het noodzakelijk is.
521820	R	Numéro de l’appareil inconnu dans le fichier de l'O.A.	Nummer toestel niet gekend in bestand V.I.
521901	R	Contenu de la zone non numérique.	Inhoud zone niet numeriek.	De zone is alfanumeriek gedefinieerd maar moet altijd met numerieke waarden worden ingevuld/La zone est définie comme alphanumérique mais doit toujours être complétée par une valeur numérique.
521902	R	Numéro d'accord avec le check-digit erroné.	Nummer akkoord met foutief controlecijfer.
521904	R	Numéro d'accord fait défaut alors qu'il est indispensable.	Nummer akkoord ontbreekt terwijl het noodzakelijk is.
521919	R	Numéro d'accord présent alors que cela n'est pas autorisé	Nummer akkoord aanwezig terwijl het niet toegelaten is
521920	R	Numéro d'accord pas connue dans le fichier de l'OA à la date mentionnée dans l'ET 50 Z 5 et/ou l'ET 50 Z 6	Nummer akkoord niet gekend in bestand VI op datum vermeld in R 50 Z 5 en/of R 50 Z 6
521921	R	Numéro d'accord pas connu dans le fichier de l'OA	Nummer akkoord niet gekend in bestand VI
521922	R	Numéro d'accord pas connu dans le fichier de l'OA pour ce bénéficiaire et/ou ce (pseudo-)code nomenclature	Nummer akkoord niet gekend in bestand VI voor deze rechthebbende en/of deze (pseudo-)nomenclatuurcode
5219A0	R	Numéro d'accord inconnu dans le fichier OA pour ce bénéficiaire.	Nummer akkoord niet gekend in bestand VI voor deze rechthebbende.
800101	B	Type d'enregistrement non numérique	Recordtype niet numeriek.
800103	B	Type d'enregistrement non autorisé	Recordtype niet toegelaten.
800110	B	Enregistrement de type 80 non précédé par un enregistrement de type 30, 40, 50, 51 ou 52	Recordtype 80 niet voorafgegaan door een recordtype 30, 40, 50, 51 of 52.
800111	B	Enregistrement de type 80 non suivi par un enregistrement de type 20 ou 90	Recordtype 80 niet gevolgd door een recordtype 20 of 90.
800201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek.
800203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.
800210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.
800301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
800401	B	Heure d'admission non numérique	Uur van opname niet numeriek.
800403	F	Heure d'admission non autorisée	Uur van opname niet toegelaten.
800404	B	Trois premiers chiffres de la zone différents de zéro	Eerste drie cijfers van de zone verschillend van nul.
800412	F	Contenu différent de celui dans l'ET 20 Z 4	Inhoud verschillend van deze in R 20 Z 4.
800501	B	Date d'admission non numérique ou format erroné	Datum van opname niet numeriek of formaat foutief.
800503	F	Date d'admission non autorisée	Datum van opname niet toegelaten.
800512	F	Contenu différent de celui dans l'ET 20 Z 5	Inhoud verschillend van deze in R 20 Z 5.
800601	B	Date de sortie non numérique ou format erroné	Datum van ontslag niet numeriek of formaat foutief.
800603	F	Date de sortie non autorisée	Datum van ontslag niet toegelaten.
800612	F	Contenu différent de celui dans l'ET 20 Z 6	Inhoud verschillend van deze in R 20 Z 6.
800701	B	Numéro mutualité d'affiliation non numérique	Nummer ziekenfonds van aansluiting niet numeriek.
800703	F	Numéro mutualité d'affiliation non autorisé	Nummer ziekenfonds van aansluiting niet toegelaten.
800712	F	Contenu différent de celui dans l'ET 20 Z 7	Inhoud verschillend van deze in R 20 Z 7.
800801	B	Numéro d'identification du bénéficiaire non numérique	Identificatienummer rechthebbende niet numeriek.
800802	F	Numéro d'identification du bénéficiaire avec le check-digit erroné	Identificatienummer rechthebbende met foutief controlecijfer.
800803	F	Numéro d'identification du bénéficiaire non autorisé	Identificatienummer rechthebbende niet toegelaten.
800812	F	Contenu différent de celui dans l'ET 20 Z 8	Inhoud verschillend van deze in R 20 Z 8.
800901	B	Code sexe bénéficiaire non numérique	Code geslacht rechthebbende niet numeriek.
800903	F	Code sexe bénéficiaire non autorisé	Code geslacht rechthebbende niet toegelaten.
800912	F	Contenu différent de celui dans l'ET 20 Z 9	Inhoud verschillend van deze in R 20 Z 9.
801001	B	Type de facture non numérique	Type factuur niet numeriek.
801003	F	Type de facture non autorisé	Type factuur niet toegelaten.
801012	F	Contenu différent de celui dans l'ET 20 Z 10	Inhoud verschillend van deze in R 20 Z 10.
801101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
801201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
801301	B	Service mentionné sur le document 721 bis non numérique	Dienst, vermeld op document 721 bis, niet numeriek.
801303	F	Service mentionné sur le document 721 bis non autorisé	Dienst, vermeld op document 721 bis, niet toegelaten.
801304	B	Dernier chiffre de la zone différent de zéro (exception : 002)	Laatste cijfer van de zone verschillend van nul (uitzondering : 002).
801312	F	Contenu différent de celui dans l'ET 20 Z 13	Inhoud verschillend van deze in R 20 Z 13.
801401	B	Numéro de l'établissement qui facture non numérique	Nummer facturerende inrichting niet numeriek.
801402	F	Numéro de l'établissement qui facture avec check-digit erroné	Nummer facturerende inrichting met foutief controlecijfer.
801403	F	Numéro de l'établissement qui facture non autorisé	Nummer facturerende inrichting niet toegelaten.
801404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
801412	F	Contenu différent de celui dans l'ET 20 Z 14	Inhoud verschillend van deze in R 20 Z 14.
801501	B	Montant compte financier B non numérique	Bedrag financiële rekening B niet numeriek.
801503	F	Montant compte financier B non autorisé	Bedrag financiële rekening B niet toegelaten.
801505	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
801506	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
801510	F	Montant compte financier B différent du total des enregistrements de type 30, 40 et 50 dont le contenu de la zone 11 est 1	Bedrag financiële rekening B verschillend van de som van de recordtypes 30, 40 en 50 waarvan inhoud van zone 11 = 1.
801601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
801701	B	Causes du traitement non numériques	Reden behandeling niet numeriek.
801703	F	Causes du traitement non autorisées (≠ 0050, 0060, 0070, 0080, 0090 ou 0000)	Reden behandeling niet toegelaten (≠ 0050, 0060, 0070, 0080, 0090 of 0000).
801704	B	Deux premiers chiffres de la zone différents de zéro	Eerste twee cijfers van de zone verschillend van nul.
801712	F	Contenu différent de celui dans l'ET 20 Z 17	Inhoud verschillend van deze in R 20 Z 17.
801801	B	Numéro de mutualité de destination non numérique	Nummer ziekenfonds van bestemming niet numeriek.
801803	B	Numéro de mutualité de destination non autorisé	Nummer ziekenfonds van bestemming niet toegelaten.
801812	B	Contenu différent de celui dans l'ET 20 Z 18	Inhoud verschillend van deze in R 20 Z 18.
801901	B	Montant compte financier A non numérique	Bedrag financiële rekening A niet numeriek.
801903	F	Montant compte financier A non autorisé	Bedrag financiële rekening A niet toegelaten.
801905	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
801906	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
801910	F	Montant compte financier A différent du total des ET 30, 40 et 50 dont le contenu de la zone 11 est 0	Bedrag financiële rekening A verschillend van de som van de recordtypes 30, 40 en 50 waarvan de inhoud van zone 11 = 0.
801943	F	Montant compte financier A élevé improbable	Onwaarschijnlijk groot bedrag financieel rekeningnummer A.
802001	B	Date de la facture non numérique ou format erroné	Factuurdatum niet numeriek of formaat foutief.
802003	F	Date de la facture non autorisée	Factuurdatum niet toegelaten
802010	F	Date de facture absente et ET 10 Z 25-26 >20090331 et ET 20 Z 14 = 0710xxxCC000 ou 0720xxxCC000	Factuurdatum afwezig en R 10 Z 25-26 > 20090331 en R 20 Z 14 = 0710xxxCC000 of 0720xxxCC000
802011	F	Date de facture absente et ET 10 Z 25-26 >20130630 et ET 20 Z 14 = 0710xxxCC799 ou 0720xxxCC799	Factuurdatum afwezig en R 10 Z 25-26 > 20130630 en R 20 Z 14 = 0710xxxCC799 of 0720xxxCC799.
802201	B	Heure de sortie non numérique	Uur van ontslag niet numeriek.
802203	F	Heure de sortie non autorisée	Uur van ontslag niet toegelaten.
802204	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
802212	F	Contenu différent de celui dans l'ET 20 Z 22	Inhoud verschillend van deze in R 20 Z 22.
802301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
802401	B	Numéro de facture individuelle non numérique	Nummer individuele factuur niet numeriek.
802403	F	Numéro de facture individuelle non autorisé	Nummer individuele factuur niet toegelaten.
802412	F	Contenu différent de celui dans l'ET 20 Z 24-25	Inhoud verschillend van deze in R 20 Z 24-25.
802601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
802701	B	Montant intervention personnelle patient non numérique	Persoonlijk aandeel patiënt niet numeriek.
802703	F	Montant intervention personnelle patient non autorisé	Persoonlijk aandeel patiënt niet toegelaten.
802705	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
802706	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
802710	F	Montant intervention personnelle patient est différent du total des interventions personnelles réelles	Persoonlijk aandeel patiënt verschillend van de som van de reële persoonlijke aandelen.
802901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
803001	B	Montant supplément non numérique	Bedrag supplement niet numeriek.
803003	F	Montant supplément non autorisé	Bedrag supplement niet toegelaten.
803005	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
803006	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
803010	F	Montant supplément différent du total des suppléments	Bedrag supplement verschillend van de som van supplementen.
803201	B	Flag identification bénéficiaire non numérique	Flag identificatie rechthebbende niet numeriek.
803203	F	Flag identification bénéficiaire non autorisé (≠ 0 ou 1)	Flag identificatie rechthebbende niet toegelaten (≠ 0 of 1).
803212	F	Contenu différent de celui dans l’ET 20 Z 32	Inhoud verschillend van deze in R 20 Z 32.
803301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
803401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
803501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
803601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
803701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
803801	B	Montant de l'acompte compte A non numérique	Bedrag voorschot financiële rekening A niet numeriek.
803803	F	Montant de l'acompte compte A non autorisé	Bedrag voorschot financiële rekening A niet toegelaten
803805	B	Première position du montant différente de + ou -	Eerste positie van het bedrag verschillend van + of -.
803806	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
803901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804601	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804701	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804801	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
804901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
805001	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
805101	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
805201	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
805301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
805401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
805501	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
805503	F	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
805504	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
805505	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
805506	B	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
805510	F	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
805515	F	Réservé (réforme de l’état)	Gereserveerd (staatshervorming).
805601	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
805701	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
805801	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
805901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
809802	B	Chiffre de contrôle de la facture erroné	Controlecijfer van de factuur foutief.
809902	B	Chiffre de contrôle de l'enregistrement erroné	Controlecijfer van het record foutief.
900101	B	Type d'enregistrement non numérique	Recordtype niet numeriek.
900103	B	Type d'enregistrement non autorisé	Recordtype niet toegelaten.
900104	B	Type d'enregistrement 90 absent.	Recordtype 90 afwezig.
900110	B	Enregistrement de type 90 non précédé par un enregistrement de type 80	Recordtype 90 niet voorafgegaan door een recordtype 80.
900111	B	Enregistrement de type 90 n'est pas le dernier enregistrement	Recordtype 90 is niet het laatste record.
900201	B	Numéro d'ordre de l'enregistrement non numérique	Volgnummer record niet numeriek.
900203	B	Numéro d'ordre de l'enregistrement non autorisé	Volgnummer record niet toegelaten.
900210	B	Numéro d'ordre de l'enregistrement différent du précédent + 1	Volgnummer record niet gelijk aan vorige record + 1.
900301	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
900401	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
900504	B	Contenu zone différent de zéro et ET 10 Z 22-23 ≥ 0201101	Inhoud zone verschillend van nul en R 10 Z 22-23 ≥ 0201101.
900601	B	Contenu zone 6b différent de zéro	Inhoud zone 6b verschillend van nul.
900701	B	Numéro d'envoi non numérique	Nummer zending niet numeriek.
900703	B	Numéro d'envoi non autorisé (zéro)	Nummer zending niet toegelaten (nul).
900712	B	Contenu différent de celui dans l'ET 10 Z 7	Inhoud verschillend van deze in R 10 Z 7.
900804	B	Contenu zone différent de zéro et ET 10 Z 22-23 ≥ 0201101	Inhoud zone verschillend van nul en R 10 Z 22-23 ≥ 0201101
900809	B	Contenu zone 8b différent de zéro	Inhoud zone 8b verschillend van nul.
900901	B	Contenu zone différent de zéro	Inhoud zone verschillend van nul.
901001	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
901101	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
901201	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
901301	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
901401	B	Numéro tiers payant non numérique.	Nummer derdebetalende niet numeriek.
901402	B	Numéro tiers payant avec check-digit erroné.	Nummer derdebetalende met foutief controlecijfer.
901403	B	Numéro tiers payant non autorisé.	Nummer derdebetalende niet toegelaten.
901404	B	Premier chiffre de la zone différent de zéro	Eerste cijfer van de zone verschillend van nul.
901412	B	Contenu différent de celui de l'ET 10 Z 14	Inhoud verschillend van deze in R 10 Z 14.
901501	B	Montant compte financier B non numérique	Bedrag financiële rekening B niet numeriek.
901503	B	Montant compte financier B non autorisé	Bedrag financiële rekening B niet toegelaten.
901505	B	Première position du montant différente de + ou -	Eerste positie bedrag verschillend van + of -.
901506	B	Partie numérique de la zone contient un montant signé	Numeriek gedeelte van de zone bevat een bedrag met een teken.
901510	B	Montant compte financier B différent du total de tous les enregistrements de type 80	Bedrag financiële rekening B verschillend van de som van alle recordtypes 80.
901511	B	Montant compte financier B différent du total des enregistrements de type 30, 40 et 50	Bedrag financiële rekening B verschillend van de som van de recordtypes 30, 40 en 50.
901520	B	Montant compte financier B différent du montant mentionné sur le bordereau d'accompagnement	Bedrag financiële rekening B verschillend van bedrag B vermeld op begeleidend borderel.
901601	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
901701	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
901801	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
901901	B	Montant compte financier A non numérique.	Bedrag financiële rekening A niet numeriek.
901903	B	Montant compte financier A non autorisé.	Bedrag financiële rekening A niet toegelaten.
901905	B	Première position du montant différente de + ou -.	Eerste positie bedrag verschillend van + of -.
901906	B	Partie numérique de la zone contient un montant signé.	Numeriek gedeelte van de zone bevat een bedrag met een teken.
901910	B	Montant compte financier A différent du total de tous les enregistrements de type 80.	Bedrag financiële rekening A verschillend van de som van alle recordtypes 80.
901911	B	Montant compte financier A différent du total des ET 30, 40 et 50.	Bedrag financiële rekening A verschillend van de som van de recordtypes 30, 40 en 50.
901920	B	Montant compte financier A différent du montant A sur le bordereau d'accompagnement.	Bedrag financiële rekening A verschillend van bedrag A vermeld op begeleidend borderel.
902001	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
902101	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
902201	B	Année facturée non numérique.	Gefactureerd jaar niet numeriek.
902203	B	Année facturée non autorisée.	Gefactureerd jaar niet toegelaten.
902204	B	Premier chiffre de la zone différent de zéro.	Eerste cijfer van de zone verschillend van nul.
902212	B	Contenu différent de celui de l'ET 10 Z 22.	Inhoud verschillend van deze in R 10 Z 22.
902301	B	Mois facturé non numérique.	Gefactureerde maand niet numeriek.
902303	B	Mois facturé non autorisé.	Gefactureerde maand niet toegelaten.
902312	B	Contenu différent de celui de l'ET 10 Z 23.	Inhoud verschillend van deze in R 10 Z 23.
902401	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
902501	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
902601	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
902701	B	Contenu zone différent de zéro et ET 10 Z 22-23 < 0201407.	Inhoud zone verschillend van nul en R 10 Z 22-23 < 0201407.
902712	B	Contenu zone différent de l’ET 10 Z 27 et ET 10 Z 22-23 ≥ 0201407.	Inhoud verschillend van deze in R 10 Z 27 en R 10 Z 22-23 ≥ 0201407.
902901	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
903001	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
903112	B	Contenu zone différent de l’ET 10 Z 31-32-33-34.	Inhoud verschillend van deze in R 10 Z 31-32-33-34.
903501	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
903612	B	Contenu zone différent de l’ET 10 Z 36-37-38-39-40-41.	Inhoud verschillend van deze in R 10 Z 36-37-38-39-40-41.
904201	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
904309	B	Contenu zone 43b différent de zéro.	Inhoud zone 43b verschillend van nul.
904312	B	Contenu zone différent de l’ET 10 Z 43a.	Inhoud zone verschillend van deze in R 10 Z 43a.
904401	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
904501	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
904512	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
904601	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
904701	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
904709	B	Contenu zone 47b différent de zéro.	Inhoud zone 47b verschillend van nul.
904801	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
904912	B	Contenu zone différent de l’ET 10 Z 49-50-51-52.	Inhoud verschillend van deze in R 10 Z 49-50-51-52.
905301	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
905312	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905401	B	Contenu zone 54c différent de zéro.	Inhoud zone 54c verschillend van nul.
905409	B	Contenu zone 54b différent de zéro.	Inhoud zone 54b verschillend van nul.
905501	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
905503	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905504	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905505	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905506	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905510	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905511	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905512	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905520	B	Réservé (réforme de l’état).	Gereserveerd (staatshervorming).
905601	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
905701	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
905801	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
905901	B	Contenu zone différent de zéro.	Inhoud zone verschillend van nul.
909801	B	Chiffre de controle de l’envoi non numérique.	Controlecijfer van de zending niet numeriek.
909802	B	Chiffre de contrôle de l'envoi erroné.	Controlecijfer van de zending foutief.
909902	B	Chiffre de contrôle de l'enregistrement erroné.	Controlecijfer van het record foutief.
`;
