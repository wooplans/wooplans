/**
 * Prix du Catalogue Premium (décision de Tao, 22 nov. 2026), règles pures testées dans tests/catalogue-offer.test.ts :
 *  - public : 29 000 FCFA depuis le 28 nov. 2026 (39 000 avant), ancien prix 39 000 barré sur la page de vente (décision de Tao) ;
 *  - réservé = promo flash (décision de Tao du 8 déc. 2026) : 19 000 FCFA pour les acheteurs de l'extrait ou du guide,
 *    un seul jour, J2 de minuit à minuit (UTC, heure d'Abidjan) ; avant, ils voient le prix public. Tao peut rouvrir
 *    l'offre 24 h à la main (« deuxième chance ») ;
 *  - promo : 19 000 FCFA, seulement pendant une promo datée de src/config/catalogue.json (« promos ») ;
 *  - upsell = offre de bienvenue (test de Tao, 17 déc. 2026) : 9 900 FCFA pendant 72 h après l'achat de l'extrait à
 *    4 900 FCFA (montant payé >= upsell.minLeadAmount) ; inactive tant que upsell.productId est vide.
 * Chaque prix est un produit Chariow relié au Pulse : CP 39K, CP 29K (réservé, depuis le 26 nov. 2026), CP 19K,
 * et « Catalogue Premium » (prd_9cbatg, 37 864) pour les pays UEMOA.
 */

export type Tier = "public" | "reserved" | "promo" | "upsell";

/** price / productId : propres à cette promo (sinon ceux de « promo »). */
export type PromoWindow = { id: string; from: string; to: string; price?: number; productId?: string };

export type CatalogueConfig = {
  price: number;
  productId: string;
  reserved: { price: number; productId: string; days: number };
  promo: { price: number; productId: string };
  promos: PromoWindow[];
  /** Offre de bienvenue après l'extrait : prix, produit Chariow (vide = désactivée), durée depuis l'achat, montant minimum payé. */
  upsell?: { price: number; productId: string; hours: number; minLeadAmount: number };
  /** Pays du franc CFA d'Afrique de l'Ouest (XOF) : Chariow convertit le prix XAF avec ~3 % de marge
   *  (39 000 → 40 170). Produit au prix public / 1,03 (37 864) pour qu'ils voient 39 000 au paiement (Tao, 26 nov. 2026). */
  uemoa?: { productId: string; countries: string[] };
};

const DAY = 24 * 60 * 60 * 1000;

/** Fin de l'offre réservée : minuit UTC à la fin de J2 (J0 = jour de l'achat). */
export function reservedDeadline(purchasedAt: Date, days = 2): Date {
  const start = Date.UTC(purchasedAt.getUTCFullYear(), purchasedAt.getUTCMonth(), purchasedAt.getUTCDate());
  return new Date(start + (days + 1) * DAY);
}

/** Début de la promo flash : minuit UTC au début de J2. */
export function reservedStart(purchasedAt: Date, days = 2): Date {
  const start = Date.UTC(purchasedAt.getUTCFullYear(), purchasedAt.getUTCMonth(), purchasedAt.getUTCDate());
  return new Date(start + days * DAY);
}

/** Promo flash en cours : le jour J2, ou pendant une réouverture manuelle de 24 h. */
export function reservedOpen(purchasedAt: Date | null, reopenUntil: Date | null, days = 2, now = new Date()): boolean {
  const t = now.getTime();
  if (reopenUntil && t < reopenUntil.getTime()) return true;
  return Boolean(purchasedAt && t >= reservedStart(purchasedAt, days).getTime() && t < reservedDeadline(purchasedAt, days).getTime());
}

/** Date de fin réelle : la plus tardive entre J2 et une réouverture manuelle (« Rouvrir l'offre 24 h »). */
export function reservedUntil(purchasedAt: Date | null, reopenUntil: Date | null, days = 2): Date | null {
  const candidates = [purchasedAt ? reservedDeadline(purchasedAt, days) : null, reopenUntil].filter((d): d is Date => Boolean(d));
  if (candidates.length === 0) return null;
  return new Date(Math.max(...candidates.map((d) => d.getTime())));
}

/** Promo datée active (dates incluses, en UTC : « from » à 00:00, « to » jusqu'à minuit). */
export function activePromo(promos: PromoWindow[], id: string | null | undefined, now = new Date()): PromoWindow | null {
  const key = (id || "").trim().toLowerCase();
  if (!key) return null;
  const promo = promos.find((p) => p.id.toLowerCase() === key);
  if (!promo) return null;
  const from = Date.parse(`${promo.from}T00:00:00Z`);
  const to = Date.parse(`${promo.to}T00:00:00Z`) + DAY;
  return now.getTime() >= from && now.getTime() < to ? promo : null;
}

/** Fin de l'offre de bienvenue d'un achat de l'extrait, si elle s'applique à ce montant (null sinon ou si désactivée). */
export function upsellDeadline(cfg: CatalogueConfig, purchase: { at: Date; amount: number } | null): Date | null {
  const u = cfg.upsell;
  if (!u || !u.productId.trim() || !purchase || purchase.amount < u.minLeadAmount) return null;
  return new Date(purchase.at.getTime() + u.hours * 3_600_000);
}

export type Offer = { tier: Tier; price: number; productId: string; until: Date | null };

/** Prix proposé : offre de bienvenue en cours, sinon promo datée, sinon prix réservé encore valable, sinon prix public. */
export function chooseOffer(cfg: CatalogueConfig, input: { reservedUntil?: Date | null; promo?: PromoWindow | null; upsellUntil?: Date | null }, now = new Date()): Offer {
  if (cfg.upsell && cfg.upsell.productId.trim() && input.upsellUntil && input.upsellUntil.getTime() > now.getTime()) {
    return { tier: "upsell", price: cfg.upsell.price, productId: cfg.upsell.productId.trim(), until: input.upsellUntil };
  }
  if (input.promo) {
    return { tier: "promo", price: input.promo.price ?? cfg.promo.price, productId: input.promo.productId ?? cfg.promo.productId, until: new Date(Date.parse(`${input.promo.to}T00:00:00Z`) + DAY) };
  }
  if (input.reservedUntil && input.reservedUntil.getTime() > now.getTime()) {
    return { tier: "reserved", price: cfg.reserved.price, productId: cfg.reserved.productId, until: input.reservedUntil };
  }
  return { tier: "public", price: cfg.price, productId: cfg.productId, until: null };
}

/** Produit Chariow à payer : le prix public d'un pays UEMOA passe par le produit « UEMOA » (39 000 affiché au paiement). */
export function productForCountry(cfg: CatalogueConfig, offer: Offer, countryCode: string | null | undefined): string {
  const code = (countryCode || "").toUpperCase();
  if (offer.tier === "public" && cfg.uemoa?.productId && cfg.uemoa.countries.includes(code)) return cfg.uemoa.productId;
  return offer.productId;
}

/** Tous les produits Chariow du catalogue (ventes reconnues par le Pulse). */
export function offerProductIds(cfg: CatalogueConfig): string[] {
  return [cfg.productId, cfg.reserved.productId, cfg.promo.productId, cfg.upsell?.productId.trim() || "", cfg.uemoa?.productId || ""].filter(Boolean);
}

/** « dimanche 29 novembre à minuit » (date affichée aux acheteurs, heure d'Abidjan = UTC). */
export function deadlineLabel(until: Date): string {
  const opts = { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" } as const;
  // Fin à 00:00 : on affiche le dernier jour, « à minuit ». Réouverture de 24 h : jour et heure exacts.
  if (until.getUTCHours() === 0 && until.getUTCMinutes() === 0) {
    return `${new Date(until.getTime() - 1).toLocaleDateString("fr-FR", opts)} à minuit`;
  }
  const hh = String(until.getUTCHours()).padStart(2, "0");
  const mm = String(until.getUTCMinutes()).padStart(2, "0");
  return `${until.toLocaleDateString("fr-FR", opts)} à ${hh} h ${mm}`;
}
