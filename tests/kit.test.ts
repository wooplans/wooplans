import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import config from "../src/config/kit.json" with { type: "json" };

test("kit : 3 fiches fixes, sources présentes, clés R2 distinctes", () => {
  assert.equal(config.fiches.length, 3);
  assert.deepEqual(config.fiches.map((f) => f.code), ["V3-001", "D4-006", "V4-001"]);
  assert.equal(new Set(config.fiches.map((f) => f.r2Key)).size, 3);
  for (const f of config.fiches) assert.ok(existsSync(new URL(`../${f.source}`, import.meta.url)), f.source);
});

test("kit : désactivé par défaut tant que Tao n'a pas validé l'aperçu", () => {
  assert.equal(config.enabled, false);
});
