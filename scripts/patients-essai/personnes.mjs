/**
 * 50 personnes inventées. Aucune n'existe : noms tirés au hasard, téléphones et e-mails qui ne mènent nulle part,
 * pas de numéro national (un numéro valable pourrait être celui de quelqu'un).
 *
 * [prénom, nom, sexe, année de naissance, langue, maladies avec l'année où elles commencent]
 */
export const PEOPLE = `
Jean|Dubois|m|1948|fr|hta@2003 chol@2008 diab@2009 irc@2017
Monique|Lambert|f|1951|fr|hta@2006 arthrose@2012 osteoporose@2016
Philippe|Renard|m|1957|fr|hta@2009 diab@2011 steatose@2012
Nicole|Martens|f|1945|fr|hta@2001 fa@2016 ic@2020
Luc|Peeters|m|1953|nl|hta@2008 bpco@2010
Martine|Simon|f|1960|fr|hypot@2007 chol@2014
Ahmed|Benali|m|1964|fr|diab@2013 chol@2014
Sophie|Claes|f|1978|nl|migraine@2004 anemie@2018
Marc|Jacobs|m|1950|nl|hta@2005 chol@2006 coronaire@2012
Isabelle|Dupont|f|1969|fr|hypot@2012 depression@2015
Bart|Willems|m|1972|nl|goutte@2015 hta@2017
Fatima|El Amrani|f|1980|fr|asthme@1995 anemie@2012
Johan|Goossens|m|1961|nl|hta@2012 prostate@2018
Catherine|Leroy|f|1955|fr|pr@2009 osteoporose@2015
Pierre|Moreau|m|1966|fr|lombalgie@2008 reflux@2010
Anne|Wouters|f|1974|nl|migraine@2000 depression@2011
Mehmet|Yilmaz|m|1959|fr|diab@2009 hta@2010 coronaire@2018
Christine|Hubert|f|1947|fr|hta@2002 arthrose@2008 diab@2014
David|Janssens|m|1985|nl|asthme@1992
Elena|Conti|f|1988|fr|hypot@2016
Paul|Mertens|m|1942|nl|hta@2000 prostate@2008 fa@2014 irc@2019
Jeanne|Collard|f|1939|fr|hta@1998 osteoporose@2009 ic@2015
Thomas|Girard|m|1990|fr|
Julie|Bernard|f|1992|fr|
Karim|Haddad|m|1976|fr|steatose@2014 chol@2016
Valérie|Denis|f|1971|fr|psoriasis@2001
Wim|De Smet|m|1968|nl|epilepsie@1990
Nathalie|Fournier|f|1975|fr|sii@2009 anxiete@2013
Michel|Gérard|m|1949|fr|hta@2007 parkinson@2019
Brigitte|Lemmens|f|1958|nl|chol@2009 arthrose@2017
Olivier|Thiry|m|1979|fr|lombalgie@2012
Sarah|Vermeulen|f|1996|nl|
Kevin|Adam|m|1999|fr|asthme@2008
Laura|Pirard|f|1994|fr|coeliaque@2014 anemie@2014
Emmanuel|Nkosi|m|1970|en|hta@2011 irc@2021
Françoise|Delcourt|f|1943|fr|hta@2004 chol@2005 diab@2006
Stefan|Bogaert|m|1963|nl|bpco@2015 coronaire@2020
Aïcha|Diallo|f|1983|fr|anemie@2010
Robert|Charlier|m|1937|fr|hta@1995 goutte@2010 fa@2012 ic@2018
Caroline|Evrard|f|1982|fr|migraine@2005 anxiete@2016
Antonio|Ferrara|m|1956|fr|steatose@2010 diab@2015 goutte@2018
Hilde|Van Damme|f|1965|nl|hypot@2009 osteoporose@2023
Benoît|Lejeune|m|1987|fr|reflux@2019
Amandine|Roland|f|1989|fr|
Georgette|Piron|f|1935|fr|hta@1994 arthrose@2003 irc@2012
Nathan|Lacroix|m|2012|fr|asthme@2018
Emma|Dewitte|f|2016|nl|
Yasmine|Ouali|f|2009|fr|
Lucas|Bauwens|m|2019|nl|
Chloé|Mathieu|f|2005|fr|
`.trim().split('\n').map((line) => {
  const [given, family, sex, born, language, conditions] = line.split('|');
  return { given, family, sex, born: Number(born), language, conditions: Object.fromEntries(conditions.split(' ').filter(Boolean).map((one) => one.split('@')).map(([key, year]) => [key, Number(year)])) };
});

export const PLACES = [['5000', 'Namur'], ['1000', 'Bruxelles'], ['4000', 'Liège'], ['9000', 'Gent'], ['3000', 'Leuven'], ['6000', 'Charleroi'], ['1300', 'Wavre'], ['7000', 'Mons'], ['2000', 'Antwerpen'], ['5300', 'Andenne']];
export const STREETS = { fr: ['Rue des Tilleuls', 'Avenue du Parc', 'Rue de la Gare', 'Chemin des Vignes', 'Rue du Moulin', 'Place de l\'Église'], nl: ['Lindenlaan', 'Kerkstraat', 'Molenweg', 'Stationsstraat', 'Parklaan'] };
export const LABS = ['Labo des Tilleuls (essai)', 'Labo de la Meuse (essai)', 'Labo du Parc (essai)'];

/** Taille et poids médians, de la naissance à 18 ans. */
export const GROWTH = {
  m: { height: [50, 76, 88, 96, 103, 110, 116, 122, 128, 134, 139, 144, 150, 157, 164, 170, 174, 177, 178], weight: [3.5, 10, 12.5, 14.5, 16.5, 18.5, 21, 23.5, 26, 29, 32.5, 36, 40.5, 46, 52, 57.5, 62, 65.5, 68] },
  f: { height: [50, 74, 86, 95, 102, 109, 115, 121, 127, 133, 139, 145, 152, 157, 160, 162, 163, 164, 165], weight: [3.4, 9.3, 12, 14, 16, 18, 20.5, 23, 26, 29.5, 33, 37.5, 42.5, 47.5, 51, 54, 56, 57.5, 58.5] },
};

/** Titre, allergène de médicament ou autre, gravité, réaction. */
export const ALLERGIES = [
  ['Pénicilline', 'MEDICATION', 'SEVERE', 'Urticaire étendue'], ['Pollen de graminées', 'ENVIRONMENTAL', 'MILD', 'Rhinite, yeux qui piquent'], ['Acariens', 'ENVIRONMENTAL', 'MILD', 'Rhinite le matin'],
  ['Arachide', 'FOOD', 'LIFE_THREATENING', 'Gonflement du visage'], ['Latex', 'OTHER', 'MODERATE', 'Plaques aux mains'], ['Sulfamidés', 'MEDICATION', 'MODERATE', 'Éruption'], ['Produit de contraste iodé', 'MEDICATION', 'MODERATE', 'Urticaire'],
  ['Noix', 'FOOD', 'MODERATE', 'Démangeaisons dans la bouche'], ['Venin de guêpe', 'OTHER', 'SEVERE', 'Malaise, urticaire'],
];
export const SURGERIES = [
  ['Appendicectomie', 8, 40], ['Ablation de la vésicule', 35, 70], ['Hernie inguinale', 30, 70, 'm'], ['Césarienne', 24, 40, 'f'], ['Ménisque du genou gauche', 25, 60], ['Amygdalectomie', 5, 20], ['Prothèse de hanche droite', 60, 80],
  ['Cataracte des deux yeux', 66, 85], ['Canal carpien droit', 40, 70], ['Dents de sagesse', 17, 28],
];
export const FAMILY = [
  ['Infarctus à 58 ans', 'pere'], ['Diabète de type 2', 'mere'], ['Cancer du côlon à 66 ans', 'pere'], ['Cancer du sein à 61 ans', 'mere'], ['Hypertension artérielle', 'pere'], ['AVC à 72 ans', 'grand_parent_paternel'],
  ['Maladie de la thyroïde', 'mere'], ['Glaucome', 'grand_parent_maternel'], ['Asthme', 'soeur'], ['Dépression', 'frere'],
];
