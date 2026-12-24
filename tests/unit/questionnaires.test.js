import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as server from '../../base44/shared/questionnaires.ts';
import { isReusedIn, noteText, readableAnswers, unanswered } from '../../src/components/questionnaire/answers.js';
import { LANGUAGES, QUESTIONNAIRES } from '../../src/data/questionnaires.js';
import { isQuestionnairePage } from '../../src/questionnaire/path.js';
import { TEXTS } from '../../src/questionnaire/texts.js';

const codes = LANGUAGES.map(({ id }) => id);

test('l’écran et le serveur connaissent les mêmes questions, longueurs et choix', () => {
  const asServer = Object.fromEntries(Object.entries(QUESTIONNAIRES).map(([kind, { questions }]) => [
    kind, Object.fromEntries(questions.map(({ id, max, choices }) => [id, choices ? choices.map((choice) => choice.id) : max])),
  ]));
  const sorted = (list) => Object.fromEntries(Object.entries(list).map(([kind, fields]) => [
    kind, Object.fromEntries(Object.entries(fields).map(([id, rule]) => [id, Array.isArray(rule) ? [...rule].sort() : rule])),
  ]));
  assert.deepEqual(sorted(asServer), sorted(server.QUESTIONNAIRES));
  assert.deepEqual(Object.fromEntries(Object.entries(QUESTIONNAIRES).map(([kind, { questions }]) => [kind, questions.filter((q) => q.required).map((q) => q.id)])), server.REQUIRED);
  assert.deepEqual(codes, server.LANGUAGES);
});

test('chaque texte existe dans les trois langues', () => {
  for (const code of codes) {
    assert.deepEqual(Object.keys(TEXTS[code]), Object.keys(TEXTS.fr), code);
    for (const questionnaire of Object.values(QUESTIONNAIRES)) {
      assert.ok(questionnaire[code]);
      for (const question of questionnaire.questions) {
        assert.equal(question[code].length, question.fr.length, `${question.id} ${code}`);
        assert.ok(question[code].every((text) => text.trim()), `${question.id} ${code}`);
        question.choices?.forEach((choice) => assert.ok(choice[code] && choice.label, `${question.id} ${choice.id}`));
      }
    }
  }
});

test('les réponses se lisent en français, et une absence de réponse se voit', () => {
  const questionnaire = {
    kind: 'premiere_visite', submitted_at: '2026-12-24T09:12:00.000Z',
    answers: [{ id: 'maladies', value: 'Astma' }, { id: 'tabac', value: 'avant' }, { id: 'ancienne_question', value: 'x' }],
  };
  assert.deepEqual(readableAnswers(questionnaire).map(({ label, value }) => [label, value]), [['Maladies', 'Astma'], ['Tabac', 'Ne fume plus'], ['ancienne_question', 'x']]);
  assert.ok(unanswered(questionnaire).includes('Allergies'));
  assert.ok(!unanswered(questionnaire).includes('Tabac'));
  const text = noteText(questionnaire);
  assert.ok(isReusedIn(text, questionnaire) && text.startsWith('Déclaré par le patient le ') && text.endsWith('\nMaladies : Astma\nTabac : Ne fume plus\nancienne_question : x'), text);
  assert.match(text, /Déclaré par le patient le 24\/12\/2026.*, à vérifier :/);
});

test('la page du patient a une seule adresse', () => {
  for (const path of ['/questionnaire', '/questionnaire/', '/Questionnaire']) assert.ok(isQuestionnairePage(path), path);
  for (const path of ['/', '/questionnaires', '/questionnaire/x', '/Patients']) assert.ok(!isQuestionnairePage(path), path);
});
