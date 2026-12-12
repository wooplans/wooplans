/**
 * Relances des paniers abandonnés ou échoués (demande de Tao, 12 déc. 2026) : section de /admin/relances.
 * Fonctions pures, testées dans tests/cart-relance.test.ts.
 */

/** Fenêtre de la section : au-delà, la personne sort de la liste (les emails automatiques continuent). */
export const CART_WINDOW_DAYS = 14;

export type CartProduct = "catalogue" | "guide" | "offre";

export const CART_PRODUCT_LABEL: Record<CartProduct, string> = {
  catalogue: "Catalogue Premium",
  guide: "Guide des maisons",
  offre: "Plan et devis",
};

/** Produit tenté, d'après la séquence de la fiche (sinon le montant : moins de 5 000 FCFA = guide). */
export function cartProduct(sequenceKind: string | null, amount: number | null): CartProduct {
  if (sequenceKind === "guide_relance") return "guide";
  if (sequenceKind === "offre") return "offre";
  if (amount !== null && amount > 0 && amount < 5000) return "guide";
  return "catalogue";
}

export type CartCandidate = {
  status: string;
  lastEvent: string;
  lastEventAt: Date;
};

/** Dans la section : fiche ouverte, paiement abandonné ou échoué dans les CART_WINDOW_DAYS derniers jours. */
export function isCartCandidate(p: CartCandidate, now: Date = new Date()): boolean {
  if (p.status !== "open") return false;
  if (p.lastEvent !== "abandoned" && p.lastEvent !== "failed") return false;
  return p.lastEventAt.getTime() >= now.getTime() - CART_WINDOW_DAYS * 86_400_000;
}

/** Déjà relancé (WhatsApp ou email manuel) depuis le dernier panier. */
export function cartRelanced(lastEventAt: Date, sentAt: Date | null): boolean {
  return Boolean(sentAt && sentAt.getTime() >= lastEventAt.getTime());
}

export function firstNameOf(name: string | null | undefined): string {
  const first = (name || "").trim().split(/\s+/)[0] || "";
  if (!first || first.length < 2 || /\d|@/.test(first)) return "";
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

export type CartOffer = {
  product: CartProduct;
  /** Lien pour reprendre l'achat (UTM compris). */
  link: string;
  /** Prix actuel, ex. « 19 000 FCFA ». Null : pas de prix à annoncer (plan et devis : prix selon la fiche). */
  price: string | null;
  /** Prix barré quand une promo datée est active, ex. « 29 000 FCFA ». */
  strike: string | null;
  /** Fin de la promo datée, ex. « 25 décembre ». */
  promoEnd: string | null;
};

/** Message WhatsApp, prêt à envoyer (relu par Tao avant l'envoi : il part de son téléphone). */
export function cartWhatsappMessage(input: { name: string | null; lastEvent: string; offer: CartOffer }): string {
  const first = firstNameOf(input.name);
  const hello = `Bonjour${first ? ` ${first}` : ""}, ici WOOPLANS.`;
  const label = CART_PRODUCT_LABEL[input.offer.product];
  const what = input.lastEvent === "failed" ? `Votre paiement du ${label} n'a pas abouti.` : `Vous avez commencé à commander le ${label} sans aller jusqu'au paiement.`;
  const help = input.lastEvent === "failed" ? "Souvent, c'est le solde ou la validation Mobile Money qui bloque : je peux vous aider." : "Avez-vous une question ? Je peux vous aider.";
  const price = priceSentence(input.offer);
  return [`${hello} ${what} ${help}`, price, `Pour reprendre : ${input.offer.link}`].filter(Boolean).join("\n\n");
}

export function priceSentence(offer: CartOffer): string {
  if (!offer.price) return "";
  if (offer.strike && offer.promoEnd) return `Prix actuel : ${offer.price} au lieu de ${offer.strike}, jusqu'au ${offer.promoEnd}.`;
  return `Prix actuel : ${offer.price}.`;
}
