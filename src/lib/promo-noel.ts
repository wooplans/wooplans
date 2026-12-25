import { and, desc, eq, gte, inArray, like } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { cartProduct, firstNameOf } from "@/lib/cart-relance-rules";
import { catalogueOfferProductIds } from "@/lib/catalogue-offer";
import { catalogueProductIds } from "@/lib/chariow";
import { siteUrl } from "@/lib/env";
import { LEAD_OFFERS } from "@/lib/lead-offers";
import { OWNER_EMAILS } from "@/lib/owner-emails";
import { countPublishedPlans } from "@/lib/plans";
import { emailKey, noelContacts, noelMessage, phoneKey, type NoelCandidate, type NoelContact } from "@/lib/promo-noel-rules";

/** Une ligne de « settings » par numéro traité : aucune migration nécessaire. */
const PREFIX = "promo_noel:";
export const NOEL_START = new Date("2026-12-25T00:00:00Z");
/** Ancien produit « Guide 1 » : ses acheteurs sont aussi des acheteurs du guide. */
const OLD_GUIDE_IDS = ["prd_cyvad4d0"];

export type NoelMark = { status: "sent" | "skip"; at: string };
export type NoelItem = NoelContact & { key: string; message: string; mark: NoelMark | null };

export const noelLink = () => siteUrl("/catalogue-premium?promo=noel&utm_source=relance&utm_medium=whatsapp&utm_campaign=noel9900");

export async function markNoel(key: string, status: NoelMark["status"] | null) {
  if (!/^\d{6,8}$/.test(key)) return false;
  const db = getDb();
  if (!status) {
    await db.delete(schema.settings).where(eq(schema.settings.key, PREFIX + key));
    return true;
  }
  const value: NoelMark = { status, at: new Date().toISOString() };
  await db
    .insert(schema.settings)
    .values({ key: PREFIX + key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  return true;
}

export async function noelBoard() {
  const db = getDb();
  const catalogueIds = [...new Set([...catalogueProductIds(), ...catalogueOfferProductIds()])];
  const guideIds = [LEAD_OFFERS.guide.productId, ...OLD_GUIDE_IDS].filter(Boolean);
  const extraitId = LEAD_OFFERS.extrait.productId;
  const saleColumns = { productId: true, status: true, name: true, email: true, phone: true, occurredAt: true, amount: true } as const;

  const [sales, prospects, members, marks, models] = await Promise.all([
    db.query.sales.findMany({ where: inArray(schema.sales.productId, [...catalogueIds, ...guideIds, extraitId]), columns: saleColumns, orderBy: desc(schema.sales.occurredAt) }),
    db.query.prospects.findMany({
      columns: { name: true, email: true, phone: true, status: true, lastEvent: true, lastEventAt: true, amount: true, sequenceKind: true, waInvalidAt: true, waOptOutAt: true, pipelineStage: true },
    }),
    db.query.members.findMany({ where: eq(schema.members.status, "active"), columns: { email: true, phone: true } }),
    db.query.settings.findMany({ where: like(schema.settings.key, `${PREFIX}%`) }),
    countPublishedPlans(),
  ]);

  const excluded = { emails: new Set<string>(OWNER_EMAILS), phones: new Set<string>() };
  const exclude = (email: string | null, phone: string | null) => {
    if (email) excluded.emails.add(emailKey(email));
    if (phoneKey(phone)) excluded.phones.add(phoneKey(phone));
  };
  for (const m of members) exclude(m.email, m.phone);
  for (const s of sales) if (s.status === "completed" && catalogueIds.includes(s.productId)) exclude(s.email, s.phone);

  const candidates: NoelCandidate[] = [];
  for (const s of sales) {
    const base = { name: s.name, email: s.email, phone: s.phone, at: s.occurredAt };
    if (catalogueIds.includes(s.productId)) {
      if (s.status === "abandoned" || s.status === "failed") candidates.push({ ...base, segment: "panier" });
    } else if (s.status === "completed") {
      candidates.push({ ...base, segment: s.productId === extraitId ? "extrait" : "guide" });
    }
  }
  for (const p of prospects) {
    if (p.waInvalidAt || p.waOptOutAt || p.pipelineStage === "desinscrit") exclude(p.email, p.phone);
    else if (p.status === "converted" && p.pipelineStage === "client") exclude(p.email, p.phone);
    const base = { name: p.name, email: p.email, phone: p.phone, at: p.lastEventAt };
    if ((p.lastEvent === "abandoned" || p.lastEvent === "failed") && cartProduct(p.sequenceKind, p.amount) === "catalogue") candidates.push({ ...base, segment: "panier" });
    else if (p.lastEvent === "guide") candidates.push({ ...base, segment: "guide" });
  }

  const marked = new Map(marks.map((m) => [m.key.slice(PREFIX.length), m.value as NoelMark]));
  const link = noelLink();
  const items: NoelItem[] = noelContacts(candidates, excluded).map((c) => {
    const key = phoneKey(c.phone);
    return { ...c, key, mark: marked.get(key) ?? null, message: noelMessage({ firstName: firstNameOf(c.name), segment: c.segment, link, models }) };
  });

  const paid = await db.query.sales.findMany({
    where: and(eq(schema.sales.status, "completed"), inArray(schema.sales.productId, catalogueIds), gte(schema.sales.occurredAt, NOEL_START)),
    columns: saleColumns,
    orderBy: desc(schema.sales.occurredAt),
  });
  return {
    pending: items.filter((i) => !i.mark),
    sent: items.filter((i) => i.mark?.status === "sent").sort((a, b) => b.mark!.at.localeCompare(a.mark!.at)),
    paid: paid
      .filter((s) => !(OWNER_EMAILS as readonly string[]).includes(emailKey(s.email)))
      .map((s) => ({ ...s, contacted: marked.get(phoneKey(s.phone))?.status === "sent" })),
    sample: noelMessage({ firstName: "Paul", segment: "panier", link, models }),
  };
}
