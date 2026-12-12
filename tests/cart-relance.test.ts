import { test } from "node:test";
import assert from "node:assert/strict";
import { cartProduct, cartRelanced, cartWhatsappMessage, firstNameOf, isCartCandidate, priceSentence } from "../src/lib/cart-relance-rules.ts";

const now = new Date("2026-12-12T12:00:00Z");

test("produit du panier : séquence, sinon montant", () => {
  assert.equal(cartProduct("relance", 19000), "catalogue");
  assert.equal(cartProduct("guide_relance", 1900), "guide");
  assert.equal(cartProduct("relance", 1900), "guide");
  assert.equal(cartProduct("offre", 19000), "offre");
  assert.equal(cartProduct("relance", null), "catalogue");
});

test("panier dans la section : ouvert, abandonné ou échoué, 14 jours", () => {
  const base = { status: "open", lastEvent: "abandoned", lastEventAt: new Date("2026-12-11T10:00:00Z") };
  assert.equal(isCartCandidate(base, now), true);
  assert.equal(isCartCandidate({ ...base, lastEvent: "failed" }, now), true);
  assert.equal(isCartCandidate({ ...base, status: "converted" }, now), false);
  assert.equal(isCartCandidate({ ...base, lastEvent: "started" }, now), false);
  assert.equal(isCartCandidate({ ...base, lastEventAt: new Date("2026-11-27T10:00:00Z") }, now), false);
});

test("déjà relancé seulement après le dernier panier", () => {
  const at = new Date("2026-12-11T10:00:00Z");
  assert.equal(cartRelanced(at, null), false);
  assert.equal(cartRelanced(at, new Date("2026-12-10T10:00:00Z")), false);
  assert.equal(cartRelanced(at, new Date("2026-12-11T11:00:00Z")), true);
});

test("prénom", () => {
  assert.equal(firstNameOf("kennedy SEYA"), "Kennedy");
  assert.equal(firstNameOf("a"), "");
  assert.equal(firstNameOf("user123@x"), "");
  assert.equal(firstNameOf(null), "");
});

test("message WhatsApp : prix actuel et lien, sans fausse urgence", () => {
  const offer = { product: "catalogue" as const, link: "https://www.wooplans.com/catalogue-premium?promo=cp19", price: "19 000 FCFA", strike: "29 000 FCFA", promoEnd: "25 décembre" };
  const failed = cartWhatsappMessage({ name: "nabe ahmed", lastEvent: "failed", offer });
  assert.match(failed, /^Bonjour Nabe, ici WOOPLANS\. Votre paiement du Catalogue Premium n'a pas abouti\./);
  assert.match(failed, /Prix actuel : 19 000 FCFA au lieu de 29 000 FCFA, jusqu'au 25 décembre\./);
  assert.match(failed, /catalogue-premium\?promo=cp19/);
  assert.doesNotMatch(failed, /heures|expire/);
  const guide = cartWhatsappMessage({ name: null, lastEvent: "abandoned", offer: { ...offer, product: "guide", price: "1 900 FCFA", strike: null, promoEnd: null } });
  assert.match(guide, /^Bonjour, ici WOOPLANS\. Vous avez commencé à commander le Guide des maisons/);
  assert.match(guide, /Prix actuel : 1 900 FCFA\./);
  assert.equal(priceSentence({ ...offer, price: null }), "");
});
