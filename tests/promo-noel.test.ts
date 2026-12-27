import { test } from "node:test";
import assert from "node:assert/strict";
import { noelContacts, noelMessage, noelPhone, onlyExchanged } from "../src/lib/promo-noel-rules.ts";
import { activePromo, chooseOffer } from "../src/lib/catalogue-offer-rules.ts";
import { readFileSync } from "node:fs";

const at = new Date("2026-12-20T10:00:00Z");
const c = (segment: "panier" | "extrait" | "guide", phone: string, email: string | null = null) => ({ segment, name: "Paul", email, phone, at });

test("numéros : indicatif ajouté au Cameroun, numéros trop courts refusés", () => {
  assert.equal(noelPhone("6 71 23 45 67"), "237671234567");
  assert.equal(noelPhone("+225 07 01 02 03 04"), "2250701020304");
  assert.equal(noelPhone("12345"), null);
});

test("une ligne par numéro (panier d'abord), clients retirés par email ou numéro", () => {
  const list = noelContacts(
    [c("guide", "237671234567"), c("panier", "671234567"), c("extrait", "237699000000", "client@x.com"), c("guide", "237655000000")],
    { emails: new Set(["client@x.com"]), phones: new Set(["55000000"]) },
  );
  assert.deepEqual(list.map((i) => [i.segment, i.phone]), [["panier", "237671234567"]]);
});

test("message : le prix et « aujourd'hui » en première ligne", () => {
  const text = noelMessage({ firstName: "Paul", segment: "panier", link: "https://x", models: 100 });
  assert.match(text.split("\n")[0], /9 900 FCFA aujourd'hui/);
  assert.match(text, /https:\/\/x/);
});

test("promo noel : 9 900 jusqu'au 27 décembre inclus", () => {
  const cfg = JSON.parse(readFileSync(new URL("../src/config/catalogue.json", import.meta.url), "utf8"));
  const day = new Date("2026-12-27T12:00:00Z");
  const offer = chooseOffer(cfg, { promo: activePromo(cfg.promos, "noel", day) }, day);
  assert.equal(offer.price, 9900);
  assert.equal(offer.productId, "prd_ytnf02e2");
  assert.equal(activePromo(cfg.promos, "noel", new Date("2026-12-28T00:00:00Z")), null);
});

test("seuls ceux qui ont écrit au 653 restent, échange récent d'abord", () => {
  const list = noelContacts([c("guide", "237611111111"), c("guide", "237622222222"), c("guide", "237633333333")], { emails: new Set(), phones: new Set() });
  const kept = onlyExchanged(list, new Map([["11111111", new Date("2026-12-01")], ["33333333", new Date("2026-12-20")]]));
  assert.deepEqual(kept.map((i) => i.phone), ["237633333333", "237611111111"]);
});
