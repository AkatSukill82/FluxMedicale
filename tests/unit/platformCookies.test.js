import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dropPlatformCookies } from '../../src/lib/platformCookies.js';

const pageWith = (cookies) => {
  const written = [];
  return { written, get cookie() { return cookies; }, set cookie(value) { written.push(value); } };
};

test('les cookies de provenance de Base44 sont effacés, à chaque niveau de l’adresse', () => {
  const page = pageWith('base44_referrer_id=abc; autre=1');
  dropPlatformCookies(page, { hostname: 'www.cabinet.example' });
  assert.deepEqual(page.written, [
    'base44_referrer_id=; max-age=0; path=/',
    'base44_referrer_id=; max-age=0; path=/; domain=www.cabinet.example',
    'base44_referrer_id=; max-age=0; path=/; domain=cabinet.example',
  ]);
});

test('les autres cookies restent', () => {
  const page = pageWith('autre=1; mon_base44_referrer_id=2');
  dropPlatformCookies(page, { hostname: 'localhost' });
  assert.deepEqual(page.written, []);
});
