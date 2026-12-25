import { and, desc, eq, gte, inArray } from "drizzle-orm";
import catalogue from "@/config/catalogue.json";
import { getDb, schema } from "@/db";
import { activePromo, type PromoWindow } from "@/lib/catalogue-offer-rules";
import { CART_PRODUCT_LABEL, CART_WINDOW_DAYS, cartProduct, cartRelanced, firstNameOf, isCartCandidate, priceSentence, type CartOffer, type CartProduct } from "@/lib/cart-relance-rules";
import { cartRelanceEmail, sendEmail } from "@/lib/email";
import { getEnv, siteUrl } from "@/lib/env";
import { GUIDE, GUIDE_PATH } from "@/lib/guide";
import { formatFcfa } from "@/lib/plans";
import { markProspectWhatsappSent } from "@/lib/prospects";
import { whatsappLink } from "@/lib/site";
import { optedOutEmails, unsubscribeHeaders, unsubscribeUrl } from "@/lib/unsubscribe";

/** Gabarit noté dans email_log : sert aussi à savoir si le panier a déjà été relancé par email. */
export const CART_EMAIL_TEMPLATE = "panier_relance";

export type CartItem = {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  country: string | null;
  lastEvent: "abandoned" | "failed";
  lastEventAt: Date;
  amount: number | null;
  product: CartProduct;
  offer: CartOffer;
  whatsappSentAt: Date | null;
  emailSentAt: Date | null;
  optedOut: boolean;
};

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function dayLabel(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate() === 1 ? "1er" : d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** Lien et prix à annoncer : promo datée du catalogue si elle est en cours (src/config/catalogue.json), sinon prix public. */
export function cartOffer(product: CartProduct, now: Date = new Date()): CartOffer {
  const utm = (campaign: string) => `utm_source=relance&utm_medium=panier&utm_campaign=${campaign}`;
  if (product === "guide") {
    return { product, link: siteUrl(`${GUIDE_PATH}?${utm("guide")}`), price: formatFcfa(GUIDE.price), strike: null, promoEnd: null };
  }
  if (product === "offre") {
    return { product, link: siteUrl(`/?${utm("plan_devis")}`), price: null, strike: null, promoEnd: null };
  }
  const promos = catalogue.promos as PromoWindow[];
  const promo = promos.map((p) => activePromo(promos, p.id, now)).find(Boolean) ?? null;
  if (promo) {
    return {
      product,
      link: siteUrl(`/catalogue-premium?promo=${promo.id}&${utm("catalogue")}`),
      price: formatFcfa(promo.price ?? catalogue.promo.price),
      strike: formatFcfa(catalogue.price),
      promoEnd: dayLabel(promo.to),
    };
  }
  return { product, link: siteUrl(`/catalogue-premium?${utm("catalogue")}`), price: formatFcfa(catalogue.price), strike: null, promoEnd: null };
}

/** Paniers abandonnés ou échoués des CART_WINDOW_DAYS derniers jours, les plus récents d'abord. */
export async function cartQueue(now: Date = new Date()): Promise<CartItem[]> {
  const db = getDb();
  const since = new Date(now.getTime() - CART_WINDOW_DAYS * 86_400_000);
  const rows = await db.query.prospects.findMany({
    where: and(eq(schema.prospects.status, "open"), inArray(schema.prospects.lastEvent, ["abandoned", "failed"]), gte(schema.prospects.lastEventAt, since)),
    orderBy: [desc(schema.prospects.lastEventAt)],
    limit: 200,
    columns: { id: true, name: true, email: true, phone: true, country: true, status: true, lastEvent: true, lastEventAt: true, amount: true, sequenceKind: true, whatsappSentAt: true },
  });
  const items = rows.filter((r) => isCartCandidate(r, now));
  if (items.length === 0) return [];
  const emails = [...new Set(items.map((r) => r.email))];
  const [logs, optedOut] = await Promise.all([
    db.query.emailLog.findMany({
      where: and(eq(schema.emailLog.template, CART_EMAIL_TEMPLATE), eq(schema.emailLog.status, "sent"), inArray(schema.emailLog.to, emails), gte(schema.emailLog.createdAt, since)),
      columns: { to: true, createdAt: true },
    }),
    optedOutEmails(emails, "prospects"),
  ]);
  const lastMail = new Map<string, Date>();
  for (const l of logs) {
    const prev = lastMail.get(l.to);
    if (!prev || prev.getTime() < l.createdAt.getTime()) lastMail.set(l.to, l.createdAt);
  }
  return items.map((r) => {
    const product = cartProduct(r.sequenceKind, r.amount);
    const mail = lastMail.get(r.email) ?? null;
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone,
      country: r.country,
      lastEvent: r.lastEvent as "abandoned" | "failed",
      lastEventAt: r.lastEventAt,
      amount: r.amount,
      product,
      offer: cartOffer(product, now),
      whatsappSentAt: cartRelanced(r.lastEventAt, r.whatsappSentAt) ? r.whatsappSentAt : null,
      emailSentAt: cartRelanced(r.lastEventAt, mail) ? mail : null,
      optedOut: optedOut.has(r.email),
    };
  });
}

/** WhatsApp envoyé depuis la section des paniers. */
export async function recordCartWhatsapp(id: string) {
  await markProspectWhatsappSent(id);
  return true;
}

/** Email de relance du panier : un seul par panier (déjà envoyé ou désinscrit = rien). */
export async function sendCartEmail(id: string, now: Date = new Date()): Promise<"sent" | "already" | "optout" | "missing" | "failed"> {
  const item = (await cartQueue(now)).find((i) => i.id === id);
  if (!item) return "missing";
  if (item.optedOut) return "optout";
  if (item.emailSentAt) return "already";
  const unsubscribe = await unsubscribeUrl(item.email, "prospects");
  const label = CART_PRODUCT_LABEL[item.product];
  const mail = cartRelanceEmail({
    firstName: firstNameOf(item.name),
    failed: item.lastEvent === "failed",
    productLabel: label,
    priceSentence: priceSentence(item.offer),
    link: item.offer.link,
    whatsappUrl: whatsappLink(`Bonjour WOOPLANS, j'ai une question sur ma commande du ${label}.`, getEnv().WHATSAPP_NUMBER || undefined),
    unsubscribe,
  });
  const sent = await sendEmail({ to: item.email, ...mail, template: CART_EMAIL_TEMPLATE, headers: await unsubscribeHeaders(item.email, "prospects") });
  return sent.ok ? "sent" : "failed";
}
