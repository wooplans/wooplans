import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, normalizeSearch, searchParam } from "../src/lib/admin-search.ts";

test("normalisation : majuscules, accents, espaces", () => {
  assert.equal(normalizeSearch("  Éric   NGÔ "), "eric ngo");
});

test("nom : sans accent ni majuscule, plusieurs mots dans n'importe quel ordre", () => {
  const f = ["Éric Ngô Mbarga", "eric@mail.com", "+237694327885", "Douala"];
  assert.equal(matchesSearch("eric ngo", f), true);
  assert.equal(matchesSearch("MBARGA eric", f), true);
  assert.equal(matchesSearch("douala", f), true);
  assert.equal(matchesSearch("yaoundé", f), false);
  assert.equal(matchesSearch("eric paul", f), false);
});

test("numéro : quel que soit le format, 4 chiffres au moins", () => {
  const f = ["Paul", "+237694327885"];
  for (const q of ["694327885", "+237 694 32 78 85", "694 32", "7885", "(237) 694-327-885"]) assert.equal(matchesSearch(q, f), true, q);
  assert.equal(matchesSearch("999", f), false);
  assert.equal(matchesSearch("694999", f), false);
});

test("code de dossier et email", () => {
  assert.equal(matchesSearch("C-D4-AP-6598", ["Paul", "C-D4-AP-6598"]), true);
  assert.equal(matchesSearch("6598", ["Paul", "C-D4-AP-6598"]), true);
  assert.equal(matchesSearch("gmail", ["Paul", "paul@gmail.com"]), true);
});

test("recherche vide : tout passe ; champs vides ignorés", () => {
  assert.equal(matchesSearch("", ["x"]), true);
  assert.equal(matchesSearch(undefined, []), true);
  assert.equal(matchesSearch("paul", [null, undefined, ""]), false);
});

test("paramètre : premier de la liste, nettoyé, borné", () => {
  assert.equal(searchParam(" paul "), "paul");
  assert.equal(searchParam(["a", "b"]), "a");
  assert.equal(searchParam(undefined), "");
  assert.equal(searchParam("x".repeat(200)).length, 80);
});
