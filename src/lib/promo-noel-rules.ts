/**
 * Promo flash de Noël (Tao, 25 déc. 2026) : Catalogue Premium à 9 900 FCFA, envoyé à la main sur WhatsApp
 * depuis /admin/promo-noel. Fonctions pures, testées dans tests/promo-noel.test.ts.
 */

export type NoelSegment = "panier" | "extrait" | "guide";

export const NOEL_SEGMENT_LABEL: Record<NoelSegment, string> = {
  panier: "Panier abandonné ou échoué",
  extrait: "Acheteur de l'extrait",
  guide: "Acheteur du guide",
};

/** Ordre d'envoi : les plus proches de l'achat d'abord. */
const RANK: Record<NoelSegment, number> = { panier: 0, extrait: 1, guide: 2 };

export type NoelCandidate = { segment: NoelSegment; name: string | null; email: string | null; phone: string | null; at: Date };
export type NoelContact = NoelCandidate & { phone: string };

/** Comparaison de numéros avec ou sans indicatif : les 8 derniers chiffres. */
export const phoneKey = (phone: string | null | undefined) => (phone || "").replace(/\D/g, "").slice(-8);
export const emailKey = (email: string | null | undefined) => (email || "").trim().toLowerCase();

/** Numéro utilisable dans un lien wa.me ; un numéro camerounais sans indicatif reçoit 237. */
export function noelPhone(phone: string | null | undefined): string | null {
  let digits = (phone || "").replace(/\D/g, "").replace(/^00/, "");
  if (digits.length === 9 && digits.startsWith("6")) digits = `237${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/**
 * Une seule ligne par numéro, avec le segment le plus chaud ; retire les clients du catalogue et les exclus
 * (essais, désinscrits, sans WhatsApp), reconnus par email ou numéro.
 */
export function noelContacts(candidates: NoelCandidate[], excluded: { emails: Set<string>; phones: Set<string> }): NoelContact[] {
  const byPhone = new Map<string, NoelContact>();
  const blocked = new Set(excluded.phones);
  for (const c of candidates) if (c.email && excluded.emails.has(emailKey(c.email))) blocked.add(phoneKey(c.phone));
  const sorted = [...candidates].sort((a, b) => RANK[a.segment] - RANK[b.segment] || b.at.getTime() - a.at.getTime());
  for (const c of sorted) {
    const phone = noelPhone(c.phone);
    if (!phone || blocked.has(phoneKey(phone))) continue;
    const prev = byPhone.get(phoneKey(phone));
    if (!prev) byPhone.set(phoneKey(phone), { ...c, phone });
    else if (!prev.name && c.name) prev.name = c.name;
  }
  return [...byPhone.values()];
}

/**
 * Garde seulement les personnes qui ont déjà écrit au numéro 653 (WhatsApp a bloqué le numéro 24 h après des envois à
 * des inconnus, 25 déc. 2026). Ordre : segment, puis échange le plus récent.
 */
export function onlyExchanged<T extends NoelContact>(contacts: T[], lastInbound: Map<string, Date>) {
  return contacts
    .flatMap((c) => {
      const wroteAt = lastInbound.get(phoneKey(c.phone));
      return wroteAt ? [{ ...c, wroteAt }] : [];
    })
    .sort((a, b) => RANK[a.segment] - RANK[b.segment] || b.wroteAt.getTime() - a.wroteAt.getTime());
}

/** La 1re ligne est celle que WhatsApp montre avant l'ouverture : le prix et l'urgence d'abord. */
export function noelMessage(input: { firstName: string; segment: NoelSegment; link: string; models: number | null }): string {
  const catalogue = input.models ? `${input.models} modèles` : "tous les modèles";
  const why: Record<NoelSegment, string> = {
    panier: "Vous aviez commencé à commander le Catalogue Premium sans terminer. C'est le meilleur jour pour finir.",
    extrait: `Vous avez découvert l'Extrait. Le Catalogue Premium vous ouvre ${catalogue} avec plans cotés et devis.`,
    guide: `Vous avez reçu notre Guide des maisons. Passez maintenant au catalogue complet : ${catalogue} avec plans cotés et devis.`,
  };
  return [
    "🎄 *9 900 FCFA aujourd'hui seulement* : le Catalogue Premium au prix le plus bas !",
    `Joyeuses fêtes${input.firstName ? ` ${input.firstName}` : ""}, ici WOOPLANS.`,
    why[input.segment],
    "Promo de Noël : *9 900 FCFA au lieu de 29 000 FCFA*. Elle prend fin aujourd'hui même, 27 décembre.",
    `👉 Profitez-en ici : ${input.link}`,
  ].join("\n\n");
}
