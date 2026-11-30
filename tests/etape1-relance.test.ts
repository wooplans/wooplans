import assert from "node:assert/strict";
import { test } from "node:test";
import { fallbackEmail, isFallbackEmail } from "../src/lib/fallback-email.ts";
import { ETAPE1_DELAYS_HOURS, etape1KindForStep } from "../src/lib/prospect-sequence.ts";

test("adresse de repli (acheteur sans email) : reconnue, jamais relancée par email", () => {
  assert.equal(fallbackEmail("670000000"), "romualdtwk+wa670000000@gmail.com");
  assert.equal(isFallbackEmail(fallbackEmail("670000000")), true);
  assert.equal(isFallbackEmail("client@gmail.com"), false);
  assert.equal(isFallbackEmail(null), false);
});

test("relance de l'étape 1 : 3 emails (aide, contenu, dernier) à 1 h, 24 h, 72 h", () => {
  assert.deepEqual(ETAPE1_DELAYS_HOURS, [1, 24, 72]);
  assert.deepEqual([0, 1, 2, 5].map(etape1KindForStep), ["help", "value", "last", "last"]);
});
