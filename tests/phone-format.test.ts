import assert from "node:assert/strict";
import { test } from "node:test";
import { countryFromInternational, flagEmoji, formatNationalPhone, nationalLength } from "../src/lib/phone.ts";

test("drapeau du pays", () => {
  assert.equal(flagEmoji("CM"), "🇨🇲");
  assert.equal(flagEmoji("ci"), "🇨🇮");
  assert.equal(flagEmoji("x"), "");
});

test("numéro mis en forme comme l'exemple du pays, pendant la saisie", () => {
  assert.equal(formatNationalPhone("671234567", "CM"), "6 71 23 45 67");
  assert.equal(formatNationalPhone("0701234567", "CI"), "07 01 23 45 67");
  assert.equal(formatNationalPhone("6712", "CM"), "6 71 2");
  assert.equal(formatNationalPhone("622123456", "GN"), "622 12 34 56");
  assert.equal(formatNationalPhone("+237 671234567", "CM"), "6 71 23 45 67");
  assert.equal(formatNationalPhone("00225 0701234567", "CI"), "07 01 23 45 67");
  assert.equal(formatNationalPhone("", "CM"), "");
  // Indicatif tapé chiffre par chiffre : le « + » reste jusqu'à ce que le pays soit reconnu.
  assert.equal(formatNationalPhone("+", "CM"), "+");
  assert.equal(formatNationalPhone("+2", "CM"), "+2");
  assert.equal(formatNationalPhone("+22", "CM"), "+22");
  assert.equal(countryFromInternational("+225", "CM"), "CI");
  assert.equal(formatNationalPhone("+225", "CI"), "");
  assert.equal(formatNationalPhone("+2250", "CI"), "0");
});

test("longueur attendue et pays déduit de l'indicatif tapé", () => {
  assert.equal(nationalLength("CM"), 9);
  assert.equal(nationalLength("CI"), 10);
  assert.equal(countryFromInternational("+225 07 01", "CM"), "CI");
  assert.equal(countryFromInternational("+237 6", "CM"), null);
  assert.equal(countryFromInternational("671234567", "CM"), null);
  assert.equal(countryFromInternational("+1 514", "CA"), null);
});
