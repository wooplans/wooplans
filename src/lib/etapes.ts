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

export type Etape1Bonus = {
  /** « villas » ou « duplex ». */
  label: string;
  /** Nombre de plans offerts (5). */
  count: number;
  /** Références des plans offerts, pour un acheteur d'un autre modèle. */
  codes: string[];
  /** Valeur des plans offerts au prix de l'étape 1 (5 × 19 000). */
  value: number;
  /** Clé R2 du PDF du bonus pour l'acheteur du modèle boughtCode (sans ce modèle s'il fait partie du bonus). */
  pdfKey: (boughtCode?: string) => string;
};

/**
 * Bonus offert avec le plan et devis (décision de Tao du 2 déc. 2026) : 5 plans et devis complets de la même catégorie,
 * extraits des catalogues A3. Si l'acheteur prend un modèle du bonus, le modèle de réserve le remplace.
 */
export function etape1Bonus(category: string, boughtCode?: string): Etape1Bonus | null {
  const all = etapes.bonus as unknown as Record<string, { modeles: string[]; reserve: string } | string | undefined>;
  const b = all[category];
  if (!b || typeof b === "string" || b.modeles.length === 0) return null;
  const dossier = typeof all.dossier === "string" ? all.dossier : "private/bonus/plans";
  const pick = (code?: string) => (code && b.modeles.includes(code) ? [...b.modeles.filter((c) => c !== code), b.reserve] : b.modeles);
  return {
    label: category === "duplex" ? "duplex" : "villas",
    count: b.modeles.length,
    codes: pick(boughtCode),
    value: b.modeles.length * etapes.etape1,
    pdfKey: (code?: string) => (code && b.modeles.includes(code) ? `${dossier}/${category}-sans-${code}.pdf` : `${dossier}/${category}.pdf`),
  };
}
