import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { promoSalesPageHtml } from "../src/lib/sales-page.ts";

const html = readFileSync(new URL("../public/lp/catalogue-premium.html", import.meta.url), "utf8");
const until = new Date("2026-12-18T00:00:00Z");

test("page de vente d'origine au prix de la promo : 19 000 au lieu de 29 000, vraie date de fin", () => {
  const out = promoSalesPageHtml(html, { price: 19000, publicPrice: 29000, anchorPrice: 39000, until, days: 7, label: "jeudi 17 décembre à minuit" });
  const text = out.replace(/&nbsp;/g, " ");
  // Plus aucun 39 000 barré ; 29 000 n'apparaît que barré.
  assert.ok(!/<s>39 000/.test(text));
  assert.equal((text.match(/29 000/g) || []).length, (text.match(/<s>29 000/g) || []).length);
  assert.ok((text.match(/19 000 FCFA/g) || []).length >= 8);
  assert.match(text, /<s>29 000 FCFA<\/s><span class="now">19 000</);
  assert.match(text, /<s>29 000<\/s> 19 000 FCFA/);
  assert.ok(!/<s>19 000/.test(text));
  assert.match(text, /Promo jusqu'au jeudi 17 décembre à minuit : <s>29 000<\/s> <b>19 000 FCFA<\/b>/);
  assert.match(out, /<html data-until="2026-12-18T00:00:00.000Z" data-days="7"/);
  assert.match(out, /"price":"19000"/);
  assert.match(out, /value:19000/);
  assert.match(out, /r\[0\]\*19000\/39000/);
});

test("page de vente : VSL de 45 s dans le héros, et la promo du lien est envoyée au paiement", () => {
  assert.match(html, /v\.src='\/assets\/videos\/vsl-45s\.mp4'/);
  assert.match(html, /Regardez avec le son · 45 s/);
  assert.match(html, /d\.promo=promo/);
});
