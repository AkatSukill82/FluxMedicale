import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDrug, isVaccine, problemFinder } from '../../src/components/analysis/vocabulary.js';
import { describeAllergies, findAllergyAlerts, identifyDrug } from '../../src/components/prescriptions/drugSafety.js';
import { setDictionary } from '../../src/i18n/translate.js';
import { matchesSearch } from '../../src/lib/searchText.js';

// Un dossier écrit en néerlandais doit donner les mêmes alertes qu'un dossier en français.

const alerts = (drug, allergy) => findAllergyAlerts([drug], allergy).length;

test('une allergie écrite en néerlandais déclenche la même alerte', () => {
  for (const [drug, allergy] of [
    ['Augmentin 875 mg', 'penicilline'], ['Zinnat 500 mg', 'cefalosporines'], ['Zinnat', 'bètalactamantibiotica'],
    ['Nurofen 400 mg', 'ontstekingsremmers'], ['Voltaren', 'NSAID’s'], ['Voltaren', 'niet-steroïdale ontstekingsremmers'], ['Voltaren', 'anti-inflammatoir geneesmiddel'],
    ['Cardioaspirine 100 mg', 'acetylsalicylzuur'], ['Tavanic', 'chinolonen'], ['Ciproxin', 'fluorchinolonen'], ['Bactrim', 'sulfonamiden'],
    ['MS Contin', 'morfine'], ['Contramal', 'opiaten'], ['Biclar', 'claritromycine'], ['Zitromax', 'azitromycine'], ['Biclar', 'macroliden'],
    ['Omnipaque', 'jodium'], ['Ultravist', 'jodiumhoudend contrastmiddel'],
  ]) assert.ok(alerts(drug, allergy) > 0, `${drug} chez un patient allergique : ${allergy}`);
});

test('les autres médicaments ne déclenchent rien', () => {
  for (const [drug, allergy] of [['Dafalgan 1 g', 'ontstekingsremmers'], ['Augmentin', 'sulfonamiden'], ['Zocor', 'penicilline'], ['Dafalgan', 'jodium']]) {
    assert.equal(alerts(drug, allergy), 0, `${drug} / ${allergy}`);
  }
});

test('« geen allergieën » se lit comme une absence, « onbekend » non', () => {
  const read = (freeText) => describeAllergies({ freeText }).status;
  for (const text of ['Geen', 'Geen allergieën', 'Geen gekende allergieën', 'geen bekende allergieën', 'Geen allergie bekend', 'geen geneesmiddelenallergie']) assert.equal(read(text), 'none', text);
  for (const text of ['Onbekend', 'Niet gekend', 'niet ingevuld', 'Geen informatie', 'geen gegevens beschikbaar', 'niet bekend']) assert.notEqual(read(text), 'none', text);
  // Une vraie allergie commence parfois par « geen ».
  assert.equal(alerts('Nurofen', 'Geen ontstekingsremmers geven'), 1);
});

test('les noms néerlandais des substances sont reconnus', () => {
  for (const [name, id] of [
    ['Fenprocoumon 3 mg', 'phenprocoumone'], ['Fenofibraat 200 mg', 'fenofibrate'], ['Methotrexaat 10 mg', 'methotrexate'], ['Hydrochloorthiazide 25 mg', 'hydrochlorothiazide'],
    ['Chloortalidon 50 mg', 'chlortalidone'], ['Hydromorfon', 'hydromorphone'], ['Buprenorfine', 'buprenorphine'], ['Erytromycine', 'erythromycine'],
    ['Clorazepaat', 'clorazepate'], ['Kaliumchloride', 'potassium'], ['alcohol', 'alcool'], ['Fenelzine', 'phenelzine'],
  ]) assert.ok(identifyDrug(name).substances.has(id), name);
  assert.ok(!identifyDrug('Losartan kalium 50 mg').substances.has('potassium'), 'le kalium d’un sel n’est pas un apport');
  assert.ok(isDrug('Claritromycine 500 mg', 'antibiotique') && isDrug('Fenprocoumon', 'anticoagulant'));
});

test('les maladies se retrouvent sous leur nom néerlandais', () => {
  const find = (query, text) => problemFinder(query)(text);
  for (const [query, text] of [
    ['Diabète', 'Diabetes mellitus type 2'], ['Diabète', 'Niet-insulineafhankelijke diabetes'], ['Diabète', 'suikerziekte'],
    ['Hypertension artérielle', 'Arteriële hypertensie'], ['Hypertension artérielle', 'hoge bloeddruk'],
    ['Insuffisance cardiaque', 'Hartfalen NYHA II'], ['Insuffisance cardiaque', 'cardiale decompensatie'],
    ['Maladie coronarienne ou infarctus', 'Myocardinfarct in 2019'], ['Maladie coronarienne ou infarctus', 'coronair lijden'], ['Maladie coronarienne ou infarctus', 'Angina pectoris'],
    ['Fibrillation auriculaire', 'Voorkamerfibrillatie'], ['Fibrillation auriculaire', 'VKF onder Eliquis'],
    ['AVC', 'CVA links'], ['AVC', 'beroerte'], ['AVC', 'Herseninfarct'],
    ['Insuffisance rénale', 'Chronische nierinsufficiëntie'], ['Asthme', 'Astma'], ['BPCO', 'COPD GOLD 2'], ['BPCO', 'emfyseem'],
    ['Hypercholestérolémie', 'familiale hypercholesterolemie'], ['Hypothyroïdie', 'hypothyreoïdie'], ['Obésité', 'obesitas'],
    ['Dépression', 'Depressie'], ['Dépression', 'depressieve episode'], ['Démence', 'dementie, type Alzheimer'], ['Épilepsie', 'epilepsie'], ['Ostéoporose', 'osteoporose'],
    ['Cancer', 'Borstkanker 2015'], ['Cancer', 'prostaatcarcinoom'], ['Cancer', 'lymfoom'], ['Cancer', 'leukemie'],
  ]) assert.ok(find(query, text), `${query} : ${text}`);
});

test('une maladie niée, soupçonnée ou d’un proche ne compte pas', () => {
  const find = (query, text) => problemFinder(query)(text);
  for (const [query, text] of [
    ['Diabète', 'Geen diabetes'], ['Diabète', 'geen hypertensie en diabetes'], ['Diabète', 'Vermoeden van diabetes'], ['Diabète', 'Diabetes: neen'], ['Diabète', 'diabetes uitgesloten'],
    ['Diabète', 'Vader: diabetes'], ['Diabète', 'moeder met diabetes'], ['Diabète', 'Familiale antecedenten: diabetes, hypertensie'], ['Hypertension artérielle', 'Familiale antecedenten: diabetes, hypertensie'],
    ['Diabète', 'Diabetes insipidus'], ['Diabète', 'zwangerschapsdiabetes'], ['Diabète', 'prediabetes'],
    ['Hypertension artérielle', 'Pulmonale hypertensie'], ['Hypertension artérielle', 'portale hypertensie'],
    ['Dépression', 'respiratoire depressie'], ['Cancer', 'screening op darmkanker'], ['Cancer', 'geen borstkanker'],
  ]) assert.equal(find(query, text), null, `${query} : ${text}`);
});

test('les vaccins se retrouvent sous leur nom néerlandais', () => {
  for (const [vaccine_name, id] of [['Griepvaccin 2026', 'GRIPPE'], ['Kinkhoest', 'COQUELUCHE'], ['Pneumokokken', 'PNEUMOCOQUE'], ['Gordelroos', 'ZONA'], ['Hepatitis B', 'HEPATITE_B'], ['Hepatitis A', 'HEPATITE_A'], ['Mazelen, bof, rodehond', 'ROR'], ['MBR', 'ROR'], ['Meningokokken ACWY', 'MENINGOCOQUE'], ['Tetanus-difterie', 'TETANOS']]) {
    assert.ok(isVaccine({ vaccine_name, vaccine_type: 'AUTRE' }, id), vaccine_name);
  }
  assert.ok(!isVaccine({ vaccine_name: 'Hepatitis A' }, 'HEPATITE_B'));
});

test('une recherche trouve un texte de l’app par sa traduction', () => {
  setDictionary({ phrases: { Asthme: 'Astma', 'Échographie du foie': 'Echografie van de lever' } });
  assert.ok(matchesSearch('astma', 'Asthme') && matchesSearch('asthme', 'Asthme'));
  assert.ok(matchesSearch('lever echo', 'Échographie du foie') && matchesSearch('echographie', 'Échographie du foie'));
  assert.ok(!matchesSearch('nier', 'Échographie du foie'));
  assert.ok(matchesSearch('  ', 'Asthme') && !matchesSearch('astma', undefined, null));
  setDictionary(null);
});
