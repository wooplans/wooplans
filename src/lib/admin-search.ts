/**
 * Recherche d'un prospect dans les pages d'admin (relances, plans complets, pipeline, CRM), demande de Tao du 8 déc. 2026.
 * Insensible aux majuscules et aux accents ; chaque mot tapé doit se retrouver quelque part (nom, email, code du dossier,
 * ville…) ; un numéro se retrouve par ses derniers chiffres, quel que soit le format (+237 6 94 32 78 85, 694327885).
 * Règles pures, testées dans tests/admin-search.test.ts.
 */
export function normalizeSearch(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesSearch(query: string | null | undefined, fields: (string | number | null | undefined)[]) {
  const q = normalizeSearch(query ?? "");
  if (!q) return true;
  const values = fields.filter((f) => f !== null && f !== undefined && f !== "").map((f) => String(f));
  const text = normalizeSearch(values.join(" | "));
  const digits = values.join(" ").replace(/\D/g, "");
  // Numéro : « 694 32 78 85 », « +237 694-327-885 »… (tout ce qui est tapé est un chiffre ou un séparateur, 4 chiffres au moins)
  const typed = q.replace(/\D/g, "");
  if (typed.length >= 4 && /^[\d\s+().-]+$/.test(q)) return digits.includes(typed);
  return q.split(" ").every((token) => text.includes(token));
}

/** Valeur du paramètre ?q= de l'adresse, nettoyée et bornée. */
export function searchParam(value: string | string[] | undefined) {
  const v = Array.isArray(value) ? value[0] : value;
  return (v ?? "").trim().slice(0, 80);
}
