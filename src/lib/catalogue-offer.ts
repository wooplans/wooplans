import { and, desc, eq, inArray } from "drizzle-orm";
import catalogue from "@/config/catalogue.json";
import { getDb, schema } from "@/db";
import { activePromo, chooseOffer, offerProductIds, reservedOpen, reservedUntil, upsellDeadline, type CatalogueConfig, type Offer } from "@/lib/catalogue-offer-rules";
import { LEAD_OFFERS, leadProductIds } from "@/lib/lead-offers";
import { normalizeEmail } from "@/lib/members";
import { isCustomer } from "@/lib/prospects";

/**
 * Prix du Catalogue Premium proposé à une personne (règles : src/lib/catalogue-offer-rules.ts).
 * Reconnaissance d'un acheteur de l'extrait ou du guide, du moins au plus de friction :
 *  1. son lien personnel (/r/<id>.offre, relances WhatsApp et emails) ou le cookie posé par sa page merci ;
 *  2. l'email saisi dans le formulaire de paiement (le serveur choisit alors le produit Chariow du prix réservé).
 * Sinon : prix public.
 */
export const CATALOGUE: CatalogueConfig = catalogue as CatalogueConfig;
/** Cookie de reconnaissance (identifiant de la fiche prospect, 30 jours). */
export const RESERVED_COOKIE = "wp_res";
export const RESERVED_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

export { deadlineLabel, type Offer } from "@/lib/catalogue-offer-rules";

export function publicOffer(): Offer {
  return chooseOffer(CATALOGUE, {});
}

/** Produits Chariow du catalogue aux trois prix. */
export function catalogueOfferProductIds() {
  return offerProductIds(CATALOGUE);
}

/** Dernier achat payé de l'extrait ou du guide de cet email. */
async function leadPurchaseAt(email: string): Promise<Date | null> {
  const ids = leadProductIds();
  if (ids.length === 0) return null;
  const sale = await getDb().query.sales.findFirst({
    where: and(eq(schema.sales.email, email), eq(schema.sales.status, "completed"), inArray(schema.sales.productId, ids)),
    orderBy: desc(schema.sales.occurredAt),
    columns: { occurredAt: true },
  });
  return sale?.occurredAt ?? null;
}

/** Date de fin de la promo flash d'un email, si elle est en cours (null : pas encore ou plus en cours, pas acheteur de l'extrait/du guide, ou déjà client du catalogue). */
export async function reservedUntilForEmail(email: string | null | undefined): Promise<Date | null> {
  const key = normalizeEmail(email || "");
  if (!key) return null;
  const [purchasedAt, prospect] = await Promise.all([
    leadPurchaseAt(key),
    getDb().query.prospects.findFirst({ where: eq(schema.prospects.email, key), columns: { offerReopenUntil: true, phone: true } }),
  ]);
  const until = reservedUntil(purchasedAt, prospect?.offerReopenUntil ?? null, CATALOGUE.reserved.days);
  // Promo flash : seulement le jour J2 (ou pendant une réouverture) ; avant, la personne voit le prix public.
  if (!until || !reservedOpen(purchasedAt, prospect?.offerReopenUntil ?? null, CATALOGUE.reserved.days)) return null;
  if (await isCustomer(key, prospect?.phone)) return null;
  return until;
}

/** Dernier achat payé de l'extrait (date et montant) : l'offre de bienvenue dépend du montant payé (4 900 FCFA). */
async function extraitPurchase(email: string): Promise<{ at: Date; amount: number } | null> {
  const productId = LEAD_OFFERS.extrait.productId;
  if (!productId) return null;
  const sale = await getDb().query.sales.findFirst({
    where: and(eq(schema.sales.email, email), eq(schema.sales.status, "completed"), eq(schema.sales.productId, productId)),
    orderBy: desc(schema.sales.occurredAt),
    columns: { occurredAt: true, amount: true },
  });
  return sale ? { at: sale.occurredAt, amount: sale.amount } : null;
}

/** Fin de l'offre de bienvenue (9 900 FCFA, 72 h après l'extrait à 4 900) si elle est en cours ; null sinon ou déjà client. */
export async function upsellUntilForEmail(email: string | null | undefined, now = new Date()): Promise<Date | null> {
  const key = normalizeEmail(email || "");
  if (!key || !CATALOGUE.upsell?.productId.trim()) return null;
  const until = upsellDeadline(CATALOGUE, await extraitPurchase(key));
  if (!until || until.getTime() <= now.getTime()) return null;
  const prospect = await getDb().query.prospects.findFirst({ where: eq(schema.prospects.email, key), columns: { phone: true } });
  if (await isCustomer(key, prospect?.phone)) return null;
  return until;
}

/** Offre réservée en cours d'un email (pages merci, relances) : offre de bienvenue, sinon promo flash J2. */
export async function buyerOfferForEmail(email: string | null | undefined, now = new Date()): Promise<Offer | null> {
  const upsellUntil = await upsellUntilForEmail(email, now);
  const reservedUntil = upsellUntil ? null : await reservedUntilForEmail(email);
  if (!upsellUntil && !reservedUntil) return null;
  return chooseOffer(CATALOGUE, { upsellUntil, reservedUntil }, now);
}

/** Fiche prospect d'un lien personnel ou du cookie (identifiant aléatoire de la fiche). */
export async function prospectByToken(token: string | null | undefined) {
  const id = (token || "").trim();
  if (!id || id.length > 64) return null;
  return (await getDb().query.prospects.findFirst({ where: eq(schema.prospects.id, id), columns: { id: true, email: true, name: true } })) ?? null;
}

/**
 * Offre d'une personne : offre de bienvenue après l'extrait à 4 900, sinon promo datée (?promo=), sinon prix réservé si on la reconnaît (jeton, puis email),
 * sinon prix public.
 */
export async function offerFor(input: { token?: string | null; email?: string | null; promo?: string | null }, now = new Date()) {
  const promo = activePromo(CATALOGUE.promos, input.promo, now);
  const prospect = await prospectByToken(input.token);
  let upsellUntil = prospect ? await upsellUntilForEmail(prospect.email, now) : null;
  if (!upsellUntil && input.email) upsellUntil = await upsellUntilForEmail(input.email, now);
  let until = !upsellUntil && prospect ? await reservedUntilForEmail(prospect.email) : null;
  if (!upsellUntil && !until && input.email) until = await reservedUntilForEmail(input.email);
  return { offer: chooseOffer(CATALOGUE, { reservedUntil: until, promo, upsellUntil }, now), prospect };
}
