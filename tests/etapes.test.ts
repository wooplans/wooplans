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

test("étape 2 : duplex 300 000 → 280 000 (décision de Tao, 29 nov.)", () => {
  assert.deepEqual(etape2Offer("duplex", 300000), { fullPrice: 300000, price: 280000, saving: 20000 });
});

test("offre du jour : 19 000 au lieu de 38 000 (-50 %), bonus de 5 plans de la catégorie", async () => {
  const { etape1AnchorPrice, etape1Bonus, etape1Discount, guaranteeDays } = await import("../src/lib/etapes.ts");
  assert.equal(etape1AnchorPrice(), 38000);
  assert.equal(etape1Discount(), 50);
  assert.ok(guaranteeDays() > 0);
  assert.equal(etape1Bonus("villa")?.label, "villas");
  assert.equal(etape1Bonus("duplex")?.label, "duplex");
  assert.equal(etape1Bonus("villa")?.count, 5);
  assert.equal(etape1Bonus("villa")?.value, 5 * 19000);
  assert.equal(etape1Bonus("immeuble"), null);
  assert.equal(etape1Bonus("dossier"), null);
  // L'acheteur d'un modèle du bonus reçoit le modèle de réserve à sa place.
  const v = etape1Bonus("villa")!;
  assert.equal(v.pdfKey("V3-017"), "private/bonus/plans/villa.pdf");
  const first = v.codes[0];
  const sans = etape1Bonus("villa", first)!;
  assert.equal(sans.codes.length, 5);
  assert.ok(!sans.codes.includes(first));
  assert.equal(sans.pdfKey(first), `private/bonus/plans/villa-sans-${first}.pdf`);
});
