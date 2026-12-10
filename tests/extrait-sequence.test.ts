import assert from "node:assert/strict";
import { test } from "node:test";
import { EXTRAIT_DELAYS_HOURS, EXTRAIT_FLASH_STEP, EXTRAIT_PROJECT_STEP, extraitKindForStep } from "../src/lib/guide-rules.ts";

test("extrait : emails de conversion (J1, rappel sauté, promo flash J2) puis le formulaire à J10", () => {
  assert.deepEqual(EXTRAIT_DELAYS_HOURS, [24, 36, 48, 240]);
  assert.deepEqual(EXTRAIT_DELAYS_HOURS.map((_, i) => extraitKindForStep(i)), ["offre", "rappel", "dernier", "projet"]);
  assert.equal(extraitKindForStep(EXTRAIT_PROJECT_STEP), "projet");
  assert.ok(EXTRAIT_DELAYS_HOURS.slice(0, 3).every((h) => h <= 2 * 24));
  assert.equal(EXTRAIT_DELAYS_HOURS[EXTRAIT_PROJECT_STEP], 10 * 24);
  // Promo flash (J2) : l'email « dernier ».
  assert.equal(extraitKindForStep(EXTRAIT_FLASH_STEP), "dernier");
  assert.equal(EXTRAIT_DELAYS_HOURS[EXTRAIT_FLASH_STEP], 2 * 24);
});
