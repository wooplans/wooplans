import etapes from "../config/etapes.json" with { type: "json" };

/**
 * Fiche modèle en 2 étapes (toutes les villas et duplex depuis le 29 nov. 2026) : 1) le plan et devis du modèle, téléchargé tout de suite ;
 * 2) les plans complets personnalisés, à un prix réduit pour qui a fait l'étape 1. Source : src/config/etapes.json.
 */
export type EtapeCategory = keyof typeof etapes.etape2;

/** Prix de l'étape 1 (plan et devis du modèle), en FCFA. */
export function etape1Price(): number {
  return etapes.etape1;
}

/**
 * Étape 2 d'un modèle : prix normal des plans complets et prix pour un acheteur du plan et devis.
 * null pour une catégorie sans plans complets à prix fixe (immeuble : négocié avec Tao).
 */
export function etape2Offer(category: string, fullPrice: number | null | undefined) {
  const reduced = (etapes.etape2 as Record<string, number | undefined>)[category];
  if (!reduced || !fullPrice) return null;
  return { fullPrice, price: reduced, saving: fullPrice - reduced };
}

/** Produit Chariow de l'étape 1 (vide tant qu'il n'est pas créé : le bouton ouvre alors WhatsApp). */
export function etape1ProductId(): string {
  return etapes.chariowProductId;
}

/** Prix barré affiché à côté du prix de l'étape 1 (offre du jour). */
export function etape1AnchorPrice(): number {
  return etapes.etape1Barre;
}

/** Réduction de l'offre du jour, en % arrondi (« -50 % »). */
export function etape1Discount(): number {
  return Math.round((1 - etapes.etape1 / etapes.etape1Barre) * 100);
}

/** Délai de la garantie « satisfait ou remboursé », en jours. */
export function guaranteeDays(): number {
  return etapes.garantieJours;
}

/**
 * Bonus offert avec le plan et devis : le catalogue PDF de la catégorie du modèle.
 * others = nombre d'autres modèles du PDF ; pdfKey = clé R2 du PDF (vide tant qu'il n'est pas envoyé).
 */
export function etape1Bonus(category: string): { label: string; others: number; pdfKey: string } | null {
  const b = (etapes.bonus as Record<string, { total: number; pdf: string } | undefined>)[category];
  if (!b || b.total < 2) return null;
  return { label: category === "duplex" ? "duplex" : "villas", others: b.total - 1, pdfKey: b.pdf };
}
