import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aiRefusal } from '../../base44/shared/aiConsent.ts';
import { aiFileRefusal, aiListeningRefusal, aiTextRefusal, OBJECTIONS } from '../../src/lib/patientChoices.js';

test('accord du patient pour l’IA : le serveur et l’écran disent la même chose', () => {
  const all = { ai_text_consent: true, ai_media_consent: true, ai_listening_consent: true };
  const cases = [
    [{ gdpr_consent: all }, [true, true, true]], [{ gdpr_consent: { ...all, revoked: true } }, [false, false, false]], [{}, [false, false, false]],
    [{ gdpr_consent: { ai_text_consent: true } }, [true, false, false]], [{ gdpr_consent: { ai_media_consent: true } }, [false, true, false]], [{ gdpr_consent: { ai_listening_consent: true } }, [false, false, true]],
    [{ gdpr_consent: all, processing_restricted: true }, [false, false, false]], [{ gdpr_consent: all, objections: [{ subject: OBJECTIONS.ia }] }, [false, false, false]],
    [{ gdpr_consent: all, objections: [{ subject: OBJECTIONS.email }] }, [true, true, true]],
  ];
  for (const [patient, expected] of cases) {
    const screen = [aiTextRefusal, aiFileRefusal, aiListeningRefusal].map((refusal) => refusal(patient));
    assert.deepEqual(['texte', 'fichier', 'ecoute'].map((use) => aiRefusal(patient, use)), screen, JSON.stringify(patient));
    assert.deepEqual(screen.map((reason) => reason === null), expected, JSON.stringify(patient));
  }
});
