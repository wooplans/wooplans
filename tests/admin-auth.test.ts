import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

/**
 * Next rend une page en parallèle de son layout : le contrôle du layout admin ne suffit pas, les données de la
 * page partaient dans la réponse de redirection envoyée aux visiteurs non connectés (constaté le 29 nov. 2026).
 * Chaque page de l'admin doit donc vérifier la session elle-même, avant toute lecture de données.
 */
function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return name === "page.tsx" ? [path] : [];
  });
}

test("admin : chaque page appelle requireAdmin() en premier", () => {
  const files = pages("src/app/admin/(panel)");
  assert.ok(files.length > 10);
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const body = source.slice(source.indexOf("export default"));
    const firstAwait = body.indexOf("await ");
    assert.ok(firstAwait >= 0 && body.slice(firstAwait).startsWith("await requireAdmin()"), `${file} : « await requireAdmin() » doit être la première attente`);
  }
});
