import assert from "node:assert/strict";
import { test } from "node:test";
import { etape1Price, etape2Offer } from "../src/lib/etapes.ts";

test("étape 1 : plan et devis à 19 000 FCFA", () => {
  assert.equal(etape1Price(), 19000);
});

test("étape 2 : villa 200 000 → 180 000 pour un acheteur du plan et devis", () => {
  assert.deepEqual(etape2Offer("villa", 200000), { fullPrice: 200000, price: 180000, saving: 20000 });
});

test("étape 2 : pas de prix fixe pour un immeuble ni sans prix normal", () => {
  assert.equal(etape2Offer("immeuble", 500000), null);
  assert.equal(etape2Offer("villa", null), null);
});
