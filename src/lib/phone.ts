/**
 * Numéros de téléphone (WhatsApp) : normalisation au format international sans « + »
 * (ex. "22676658258"), utilisable directement dans un lien https://wa.me/<numéro>.
 * Module sans dépendance pour pouvoir être testé isolément.
 */
export type ChariowPhone =
  | string
  | number
  | { number?: string | number | null; formatted?: string | null; country?: { dial_code?: string | null; code?: string | null } | string | null }
  | null
  | undefined;

/** Numéro Chariow (texte, nombre ou objet { number, country.dial_code }) → chiffres avec indicatif. */
export function normalizePhone(phone: ChariowPhone): string | null {
  if (phone === null || phone === undefined) return null;
  let raw: string;
  let dial = "";
  if (typeof phone === "object") {
    raw = String(phone.formatted || phone.number || "");
    if (phone.country && typeof phone.country === "object") dial = (phone.country.dial_code || "").replace(/\D/g, "");
  } else {
    raw = String(phone);
  }
  let digits = raw.replace(/\D/g, "").replace(/^00/, "");
  if (digits.length < 6) return null;
  // Numéro local sans indicatif (ex. "676658258" avec country.dial_code "+226") : on ajoute l'indicatif.
  if (dial && !digits.startsWith(dial) && digits.length <= 10) digits = dial + digits.replace(/^0/, "");
  return digits;
}

/** Code pays (ISO) éventuellement fourni avec le numéro Chariow. */
export function phoneCountry(phone: ChariowPhone): string | null {
  if (phone && typeof phone === "object" && phone.country && typeof phone.country === "object") return phone.country.code || null;
  return null;
}

/** Lien WhatsApp « clic pour discuter », ou null si le numéro est inexploitable. */
export function whatsappUrl(phone: string | null | undefined, message?: string) {
  const digits = normalizePhone(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}

/**
 * Pays proposés pour le numéro (Mobile Money) : code ISO attendu par le prestataire de paiement, indicatif et exemple
 * de numéro national (sans l'indicatif), affiché dans le champ selon le pays choisi.
 */
export const PHONE_COUNTRIES = [
  ["CM", "Cameroun", "+237", "6 71 23 45 67"],
  ["CI", "Côte d'Ivoire", "+225", "07 01 23 45 67"],
  ["SN", "Sénégal", "+221", "77 123 45 67"],
  ["GA", "Gabon", "+241", "06 12 34 56"],
  ["CG", "Congo", "+242", "06 612 34 56"],
  ["CD", "RD Congo", "+243", "81 234 5678"],
  ["BJ", "Bénin", "+229", "01 97 12 34 56"],
  ["TG", "Togo", "+228", "90 12 34 56"],
  ["BF", "Burkina Faso", "+226", "70 12 34 56"],
  ["ML", "Mali", "+223", "70 12 34 56"],
  ["GN", "Guinée", "+224", "622 12 34 56"],
  ["NE", "Niger", "+227", "90 12 34 56"],
  ["TD", "Tchad", "+235", "66 12 34 56"],
  ["CF", "Centrafrique", "+236", "70 12 34 56"],
  ["GQ", "Guinée équatoriale", "+240", "222 123 456"],
  ["MA", "Maroc", "+212", "6 12 34 56 78"],
  ["FR", "France", "+33", "6 12 34 56 78"],
  ["BE", "Belgique", "+32", "470 12 34 56"],
  ["CH", "Suisse", "+41", "78 123 45 67"],
  ["DE", "Allemagne", "+49", "151 23456789"],
  ["IT", "Italie", "+39", "312 345 6789"],
  ["ES", "Espagne", "+34", "612 34 56 78"],
  ["GB", "Royaume-Uni", "+44", "7400 123456"],
  ["CA", "Canada", "+1", "514 555 0123"],
  ["US", "États-Unis", "+1", "201 555 0123"],
] as const;

export type PhoneCountryCode = (typeof PHONE_COUNTRIES)[number][0];

/** Pays du visiteur s'il est dans la liste, sinon le Cameroun. */
export function phoneCountryOrDefault(code: string | null | undefined): PhoneCountryCode {
  const upper = (code || "").toUpperCase();
  return PHONE_COUNTRIES.find(([c]) => c === upper)?.[0] ?? "CM";
}

/** Numéro national (sans indicatif) + pays (ISO) → format international « +237671234567 », ou null. */
export function internationalPhone(national: string, countryCode: string): string | null {
  const dial = PHONE_COUNTRIES.find(([c]) => c === countryCode.toUpperCase())?.[2];
  const digits = national.replace(/\D/g, "");
  if (!dial || digits.length < 6) return null;
  return `${dial}${digits}`;
}

/** Drapeau (emoji) d'un code pays ISO à 2 lettres : « CM » → 🇨🇲. */
export function flagEmoji(code: string): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "";
  return String.fromCodePoint(...[...upper].map((c) => 127397 + c.charCodeAt(0)));
}

/** Nombre de chiffres du numéro national d'exemple du pays (repère pour un numéro incomplet). */
export function nationalLength(code: string): number {
  const example = PHONE_COUNTRIES.find(([c]) => c === code.toUpperCase())?.[3] ?? "";
  return example.replace(/\D/g, "").length;
}

/**
 * Pays déduit d'un numéro saisi avec son indicatif (« +225 07… », « 00225… »), quand il diffère du pays choisi.
 * Indicatif partagé (+1) : le pays choisi est gardé s'il correspond déjà.
 */
export function countryFromInternational(raw: string, current: string): PhoneCountryCode | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("+") && !trimmed.startsWith("00")) return null;
  const digits = trimmed.replace(/\D/g, "").replace(/^00/, "");
  const matches = PHONE_COUNTRIES.filter(([, , dial]) => digits.startsWith(dial.slice(1))).sort((a, b) => b[2].length - a[2].length);
  if (matches.length === 0) return null;
  const longest = matches.filter(([, , dial]) => dial.length === matches[0][2].length);
  if (longest.some(([c]) => c === current.toUpperCase())) return null;
  return longest[0][0];
}

/**
 * Numéro national mis en forme pendant la saisie, par groupes comme l'exemple du pays (« 671234567 » → « 6 71 23 45 67 »).
 * L'indicatif tapé par erreur est retiré ; les chiffres au-delà de l'exemple restent dans le dernier groupe.
 */
export function formatNationalPhone(raw: string, code: string): string {
  const country = PHONE_COUNTRIES.find(([c]) => c === code.toUpperCase());
  if (!country) return raw;
  const [, , dial, example] = country;
  const prefix = dial.slice(1);
  let digits = raw.replace(/\D/g, "");
  const trimmed = raw.trim();
  const international = trimmed.startsWith("+") || trimmed.startsWith("00");
  if (trimmed.startsWith("+") && digits.startsWith(prefix)) digits = digits.slice(prefix.length);
  else if (trimmed.startsWith("00") && digits.startsWith(`00${prefix}`)) digits = digits.slice(prefix.length + 2);
  // Indicatif en cours de saisie (« +2 », « +22 », « 0022 ») : laissé tel quel, le pays sera reconnu au chiffre suivant.
  else if (international && digits.replace(/^00/, "").length <= 3) return trimmed;
  const groups = example.split(/\s+/).map((g) => g.length);
  const out: string[] = [];
  let i = 0;
  for (let g = 0; g < groups.length && i < digits.length; g++) {
    const size = g === groups.length - 1 ? digits.length - i : groups[g];
    out.push(digits.slice(i, i + size));
    i += size;
  }
  return out.join(" ");
}
