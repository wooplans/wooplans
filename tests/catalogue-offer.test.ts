import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { activePromo, chooseOffer, deadlineLabel, offerProductIds, productForCountry, reservedDeadline, reservedOpen, reservedStart, reservedUntil, type CatalogueConfig } from "../src/lib/catalogue-offer-rules.ts";
import { currentStep, endsText, FLASH_DAY, greeting, offerMessagesOver, relanceDueAt } from "../src/lib/relance-schedule.ts";

const cfg: CatalogueConfig = {
  price: 39000,
  productId: "prd_pub",
  reserved: { price: 29000, productId: "prd_res", days: 7 },
  promo: { price: 19000, productId: "prd_promo" },
  promos: [{ id: "noel", from: "2026-12-20", to: "2026-12-26" }],
};

test("prix réservé : jusqu'à minuit UTC à la fin de J2 (promo flash avancée le 10 déc. 2026)", () => {
  const bought = new Date("2026-11-22T15:30:00Z");
  assert.equal(reservedDeadline(bought).toISOString(), "2026-11-25T00:00:00.000Z");
  assert.equal(deadlineLabel(reservedDeadline(bought)), "mardi 24 novembre à minuit");
});

test("config : la promo flash tombe le jour FLASH_DAY, promo datée cp19 du 11 au 25 déc. (prolongée)", () => {
  const conf = JSON.parse(readFileSync(new URL("../src/config/catalogue.json", import.meta.url), "utf8"));
  assert.equal(conf.reserved.days, FLASH_DAY);
  assert.equal(FLASH_DAY, 2);
  assert.equal(conf.reserved.price, 19000);
  const promo = activePromo(conf.promos, "cp19", new Date("2026-12-25T23:00:00Z"));
  assert.ok(promo);
  assert.equal(chooseOffer(conf, { promo }).price, 19000);
  assert.equal(chooseOffer(conf, { promo }).productId, "prd_ytnf02e2");
  assert.equal(activePromo(conf.promos, "cp19", new Date("2026-12-26T00:00:00Z")), null);
  assert.equal(activePromo(conf.promos, "cp19", new Date("2026-12-10T23:00:00Z")), null);
});

test("réouverture 24 h : la date la plus tardive l'emporte", () => {
  const bought = new Date("2026-11-01T10:00:00Z");
  const reopen = new Date("2026-11-23T09:15:00Z");
  assert.equal(reservedUntil(bought, reopen)?.toISOString(), reopen.toISOString());
  assert.equal(deadlineLabel(reopen), "lundi 23 novembre à 09 h 15");
  assert.equal(reservedUntil(null, null), null);
});

test("offre choisie : promo datée, sinon réservé en cours, sinon public", () => {
  const now = new Date("2026-11-25T12:00:00Z");
  assert.deepEqual(chooseOffer(cfg, {}, now), { tier: "public", price: 39000, productId: "prd_pub", until: null });
  assert.equal(chooseOffer(cfg, { reservedUntil: new Date("2026-11-30T00:00:00Z") }, now).productId, "prd_res");
  assert.equal(chooseOffer(cfg, { reservedUntil: new Date("2026-11-24T00:00:00Z") }, now).tier, "public");
  const promo = activePromo(cfg.promos, "NOEL", new Date("2026-12-26T23:59:00Z"));
  assert.equal(chooseOffer(cfg, { promo }, now).price, 19000);
  assert.equal(activePromo(cfg.promos, "noel", new Date("2026-12-27T00:00:00Z")), null);
  assert.equal(activePromo(cfg.promos, "noel", new Date("2026-12-19T23:00:00Z")), null);
  assert.deepEqual(offerProductIds(cfg), ["prd_pub", "prd_res", "prd_promo"]);
});

test("promo flash : un seul jour, J2 de minuit à minuit (UTC), ou pendant une réouverture", () => {
  const bought = new Date("2026-11-22T15:30:00Z");
  assert.equal(reservedStart(bought).toISOString(), "2026-11-24T00:00:00.000Z");
  assert.equal(reservedOpen(bought, null, 2, new Date("2026-11-23T10:00:00Z")), false);
  assert.equal(reservedOpen(bought, null, 2, new Date("2026-11-23T23:59:00Z")), false);
  assert.equal(reservedOpen(bought, null, 2, new Date("2026-11-24T00:00:00Z")), true);
  assert.equal(reservedOpen(bought, null, 2, new Date("2026-11-24T23:59:00Z")), true);
  assert.equal(reservedOpen(bought, null, 2, new Date("2026-11-25T00:00:00Z")), false);
  // Réouverture manuelle de 24 h, après la promo.
  assert.equal(reservedOpen(bought, new Date("2026-12-02T10:00:00Z"), 2, new Date("2026-12-01T12:00:00Z")), true);
  assert.equal(reservedOpen(null, null, 2, new Date("2026-11-24T12:00:00Z")), false);
});

test("4 messages WhatsApp (J0 livraison, J1 vidéo, promo flash J2 matin et soir)", () => {
  const bought = new Date("2026-11-22T15:30:00Z");
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((s) => relanceDueAt(bought, s).toISOString()),
    [
      "2026-11-22T15:30:00.000Z",
      "2026-11-23T15:30:00.000Z",
      "2026-11-24T00:00:00.000Z",
      "2026-11-24T17:00:00.000Z",
      "2026-11-25T00:00:00.000Z",
    ],
  );
  const until = reservedDeadline(bought);
  assert.equal(offerMessagesOver(1, null), false);
  assert.equal(offerMessagesOver(2, until, new Date("2026-11-24T20:00:00Z")), false);
  assert.equal(offerMessagesOver(3, until, new Date("2026-11-25T00:00:00Z")), true);
  assert.equal(endsText(until, deadlineLabel(until), new Date("2026-11-24T19:00:00Z")), "ce soir à minuit");
  assert.equal(endsText(until, deadlineLabel(until), new Date("2026-11-23T19:00:00Z")), "le mardi 24 novembre à minuit");
});

test("étape avancée au jour de la promo flash", () => {
  const bought = new Date("2026-11-16T10:00:00Z"); // promo : mercredi 18 novembre
  const until = reservedDeadline(bought);
  // J1 : on reste à la vidéo (étape 1 si elle n'est pas envoyée, 2 = attente de la promo).
  assert.equal(currentStep(1, bought, until, new Date("2026-11-17T09:00:00Z")), 1);
  assert.equal(currentStep(2, bought, until, new Date("2026-11-17T20:00:00Z")), 2);
  // Jour de la promo : message 3 dès minuit, même si la vidéo n'est pas partie.
  assert.equal(currentStep(1, bought, until, new Date("2026-11-18T00:40:00Z")), 2);
  // 17 h : message 4 ; après minuit : séquence finie (4).
  assert.equal(currentStep(2, bought, until, new Date("2026-11-18T17:30:00Z")), 3);
  assert.equal(currentStep(3, bought, until, new Date("2026-11-19T00:10:00Z")), 4);
  // Livraison jamais sautée.
  assert.equal(currentStep(0, bought, until, new Date("2026-11-18T09:00:00Z")), 0);
});

test("Bonjour / Bonsoir à partir de 16 h, heure du pays", () => {
  assert.equal(greeting("CI", new Date("2026-11-23T15:59:00Z")), "Bonjour");
  assert.equal(greeting("CI", new Date("2026-11-23T16:00:00Z")), "Bonsoir");
  assert.equal(greeting("CM", new Date("2026-11-23T15:10:00Z")), "Bonsoir");
  assert.equal(greeting(null, new Date("2026-11-23T08:00:00Z")), "Bonjour");
});

test("pays UEMOA : prix public payé via le produit à 37 864 (39 000 XOF affiché par Chariow)", () => {
  const cfg: CatalogueConfig = {
    price: 39000, productId: "prd_pub", reserved: { price: 29000, productId: "prd_res", days: 7 },
    promo: { price: 19000, productId: "prd_promo" }, promos: [], uemoa: { productId: "prd_uemoa", countries: ["CI", "SN"] },
  };
  const pub = chooseOffer(cfg, {});
  assert.equal(productForCountry(cfg, pub, "ci"), "prd_uemoa");
  assert.equal(productForCountry(cfg, pub, "CM"), "prd_pub");
  const res = chooseOffer(cfg, { reservedUntil: new Date(Date.now() + 86400000) });
  assert.equal(productForCountry(cfg, res, "CI"), "prd_res");
  assert.ok(offerProductIds(cfg).includes("prd_uemoa"));
  assert.equal(productForCountry({ ...cfg, uemoa: { productId: "", countries: ["CI"] } }, pub, "CI"), "prd_pub");
});

test("offre de bienvenue : 9 900 FCFA pendant 72 h après l'extrait à 4 900, prioritaire, inactive sans produit", async () => {
  const { upsellDeadline } = await import("../src/lib/catalogue-offer-rules.ts");
  const withUpsell: CatalogueConfig = { ...cfg, upsell: { price: 9900, productId: "prd_up", hours: 72, minLeadAmount: 4500 } };
  const at = new Date("2026-12-18T10:00:00Z");
  const until = upsellDeadline(withUpsell, { at, amount: 4900 });
  assert.equal(until?.toISOString(), "2026-12-21T10:00:00.000Z");
  // Extrait à 1 900 (ancien prix) : pas d'offre de bienvenue.
  assert.equal(upsellDeadline(withUpsell, { at, amount: 1900 }), null);
  // Produit Chariow pas encore renseigné : désactivée.
  assert.equal(upsellDeadline({ ...withUpsell, upsell: { ...withUpsell.upsell!, productId: " " } }, { at, amount: 4900 }), null);
  const promo = activePromo(cfg.promos, "noel", new Date("2026-12-21T09:00:00Z"));
  const offer = chooseOffer(withUpsell, { upsellUntil: until, promo, reservedUntil: new Date("2026-12-22T00:00:00Z") }, new Date("2026-12-21T09:00:00Z"));
  assert.equal(offer.tier, "upsell");
  assert.equal(offer.price, 9900);
  assert.equal(offer.productId, "prd_up");
  // Après 72 h : retour aux autres prix.
  assert.equal(chooseOffer(withUpsell, { upsellUntil: until }, new Date("2026-12-21T10:00:01Z")).tier, "public");
  assert.ok(offerProductIds(withUpsell).includes("prd_up"));
});

test("config : offre de bienvenue 9 900 FCFA, 72 h", () => {
  const conf = JSON.parse(readFileSync(new URL("../src/config/catalogue.json", import.meta.url), "utf8"));
  assert.equal(conf.upsell.price, 9900);
  assert.equal(conf.upsell.hours, 72);
  assert.ok(conf.upsell.minLeadAmount > 1900 && conf.upsell.minLeadAmount <= 4900);
});
