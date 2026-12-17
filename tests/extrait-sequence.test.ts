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

test("offre de bienvenue : emails J1 et J2 avec le vrai prix et la vraie date, jamais « aujourd'hui seulement »", async () => {
  const { extraitSequenceEmail, extraitDeliveryEmail } = await import("../src/lib/email.ts");
  const base = {
    name: "Awa",
    downloaded: true,
    downloadUrl: null,
    catalogueUrl: "https://www.wooplans.com/r/x.email",
    publicPrice: "29 000 FCFA",
    reservedPrice: "9 900 FCFA",
    strikePrice: "29 000 FCFA",
    priceRises: true,
    until: "lundi 21 décembre à 10 h 00",
    ends: "le lundi 21 décembre à 10 h 00",
    upsell: true,
    models: 100,
    extraitModels: 5,
    unsubscribe: "https://www.wooplans.com/u",
  };
  const j1 = extraitSequenceEmail({ ...base, kind: "offre" });
  assert.match(j1.text, /Offre de bienvenue/);
  assert.match(j1.text, /9 900 FCFA au lieu de 29 000 FCFA, jusqu'au lundi 21 décembre/);
  const j2 = extraitSequenceEmail({ ...base, kind: "dernier" });
  assert.match(j2.subject, /se termine le lundi 21 décembre/);
  assert.doesNotMatch(j2.subject + j2.text, /aujourd'hui seulement/i);
  const delivery = extraitDeliveryEmail({ downloadUrl: "d", thanksUrl: "t", models: 5, webUrl: "https://w", upsell: { price: "9 900 FCFA", strike: "29 000 FCFA", until: "lundi 21 décembre à 10 h 00", total: 100 } });
  assert.match(delivery.text, /Catalogue Premium complet \(100 maisons avec plan et devis\) à 9 900 FCFA au lieu de 29 000 FCFA/);
  assert.doesNotMatch(extraitDeliveryEmail({ downloadUrl: "d", thanksUrl: "t", models: 5 }).text, /bienvenue/);
});
