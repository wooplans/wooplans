import catalogueConfig from "@/config/catalogue.json";
import { deadlineLabel, offerProductIds, upsellDeadline, type CatalogueConfig } from "@/lib/catalogue-offer-rules";
import { countPublishedPlans, formatFcfa } from "@/lib/plans";
import { normalizePhone, phoneCountry, type ChariowPhone } from "@/lib/phone";
import { and, desc, eq, gte, isNotNull, isNull, ne, notInArray, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { randomId } from "@/lib/crypto";
import { accessCodeEmail, extraitDeliveryEmail, guideDeliveryEmail, planDevisEmail, sendEmail } from "@/lib/email";
import { whatsappLink } from "@/lib/site";
import { getEnv, siteUrl } from "@/lib/env";
import { grantAccess, normalizeEmail } from "@/lib/members";
import { recordServerEvent } from "@/lib/tracking";
import { FUNNEL_EVENTS, countryRequiresConsent, variantFromCta } from "@/lib/behavior";
import { captureServerEvents } from "@/lib/posthog";
import { UPSELL, UPSELL_CTA_ID } from "@/lib/upsell";
import { buildUpsellEmail } from "@/lib/upsell-server";
import { recordProspectEvent } from "@/lib/prospects";
import { offreProductIds, type Offre } from "@/lib/offres";
import { recordPurchasedPlan } from "@/lib/pdf-quota";
import { startGuideWhatsapp } from "@/lib/pipeline";
import { parseBrowserContext, sendMetaEventInBackground } from "@/lib/meta-capi";
import { GUIDE } from "@/lib/guide";
import { EXTRAIT_MODELS, LEAD_CTA_IDS, leadOfferByProduct, WHATSAPP_BUSINESS_NUMBER, type LeadOffer } from "@/lib/lead-offers";
import { merciWhatsappText, orderCode } from "@/lib/order-code";
import { etape1Bonus, etape1ProductId, etape2Offer } from "@/lib/etapes";
import { customPlanOffer } from "@/lib/custom-plans";

function customerCountry(customer: { phone?: ChariowPhone; country?: string | { code?: string } | null }) {
  const c = customer.country;
  return (typeof c === "string" ? c : c?.code) || phoneCountry(customer.phone) || null;
}

export type ChariowSalePayload = {
  event?: string;
  note?: string;
  sale?: {
    id?: string;
    status?: string;
    amount?: { value?: number; currency?: string } | null;
    original_amount?: { value?: number; currency?: string } | null;
    custom_metadata?: Record<string, string> | null;
    created_at?: string;
    completed_at?: string | null;
  } | null;
  product?: { id?: string; name?: string } | null;
  customer?: {
    id?: string;
    name?: string;
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: ChariowPhone;
    country?: string | { code?: string } | null;
  } | null;
};

const SALE_EVENTS: Record<string, "completed" | "abandoned" | "failed"> = {
  "successful.sale": "completed",
  "abandoned.sale": "abandoned",
  "failed.sale": "failed",
};

export { verifyChariowSignature } from "@/lib/chariow-signature";

export function catalogueProductIds() {
  const env = getEnv();
  return new Set(
    [env.CHARIOW_CATALOGUE_PRODUCT_ID, ...offerProductIds(catalogueConfig as CatalogueConfig), ...(env.CHARIOW_LEGACY_CATALOGUE_PRODUCT_IDS || "").split(",")]
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

export type PulseOutcome =
  | "duplicate"
  | "test_event"
  | "ignored_event"
  | "ignored_product"
  | "invalid_payload"
  | "recorded"
  | "access_granted"
  | "already_granted"
  | "plan_delivered"
  | "plan_unmatched"
  | "guide_delivered";

/**
 * Traite une notification déjà authentifiée. Idempotent :
 * - déduplication sur x-pulse-delivery-id ;
 * - une même vente ne crée l'accès qu'une seule fois, même reçue par plusieurs Pulses.
 */
export async function handleChariowPulse(payload: ChariowSalePayload, deliveryId: string | null): Promise<PulseOutcome> {
  const event = payload.event || "";

  if (!deliveryId) {
    // Événement de test envoyé depuis le tableau de bord Chariow : jamais d'activation.
    return "test_event";
  }

  return processDeliveryOnce(deliveryId, event, payload.sale?.id ?? null, () => processSaleEvent(payload));
}

/**
 * Journalise une notification (Chariow ou Wajub) puis la traite une seule fois : une notification
 * déjà reçue renvoie « duplicate ». En cas d'erreur, la clé est libérée pour que la nouvelle tentative soit retraitée.
 */
export async function processDeliveryOnce(
  deliveryId: string,
  event: string,
  saleId: string | null,
  run: () => Promise<PulseOutcome>,
): Promise<PulseOutcome> {
  const db = getDb();
  const inserted = await db
    .insert(schema.webhookDeliveries)
    .values({ deliveryId, event, saleId, outcome: "processing" })
    .onConflictDoNothing()
    .returning({ id: schema.webhookDeliveries.deliveryId });
  if (inserted.length === 0) return "duplicate";

  const outcome = await run().catch(async (error) => {
    await db.delete(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.deliveryId, deliveryId));
    throw error;
  });

  await db
    .update(schema.webhookDeliveries)
    .set({ outcome })
    .where(eq(schema.webhookDeliveries.deliveryId, deliveryId));
  return outcome;
}

/** Prestataire qui a encaissé la vente (les ventes Wajub passent par le même traitement que Chariow). */
export type SaleProvider = "chariow" | "wajub";
const PROVIDER_LABEL: Record<SaleProvider, string> = { chariow: "Chariow", wajub: "Wajub" };

/**
 * Enregistre une vente (catalogue ou plan et devis) et, sur paiement confirmé, ouvre l'accès ou livre le plan.
 * Appelé avec une notification Chariow, ou une notification Wajub mise au même format (src/lib/wajub.ts).
 */
export async function processSaleEvent(payload: ChariowSalePayload, provider: SaleProvider = "chariow"): Promise<PulseOutcome> {
  const status = SALE_EVENTS[payload.event || ""];
  if (!status) return "ignored_event";

  const sale = payload.sale;
  const productId = payload.product?.id;
  if (!sale?.id || !productId) return "invalid_payload";
  if ((planProductId() && productId === planProductId()) || productId === etape1ProductId()) return processPlanSale(payload, status, provider);
  const leadOffer = leadOfferByProduct(productId);
  if (leadOffer) return processGuideSale(payload, status, leadOffer);
  // Offres « plan et devis » arrêtées le 22 nov. 2026 (src/config/offres.json vide) : les anciennes ventes restent reconnues
  // tant qu'une offre garde son produit ; CP 39K et CP 19K servent désormais au catalogue seul.
  const offre = offreProductIds().get(productId) ?? null;
  if (!offre && !catalogueProductIds().has(productId)) return "ignored_product";
  return processCatalogueSale(payload, status, provider, offre);
}

/**
 * Vente du Catalogue Premium, seul ou dans une offre « plan et devis + Catalogue Premium offert » (offre) :
 * accès à l'Espace Premium sur paiement confirmé et, pour une offre, modèle choisi ajouté aux fiches du membre.
 */
async function processCatalogueSale(
  payload: ChariowSalePayload,
  status: "completed" | "abandoned" | "failed",
  provider: SaleProvider,
  offre: Offre | null,
): Promise<PulseOutcome> {
  const db = getDb();
  // Vérifiés par processSaleEvent : identifiant de la vente et du produit présents.
  const sale = payload.sale as NonNullable<ChariowSalePayload["sale"]> & { id: string };
  const productId = payload.product!.id!;

  const customer = payload.customer ?? {};
  const email = customer.email ? normalizeEmail(customer.email) : null;
  const name = customer.name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || null;
  const amount = Math.round(Number(sale.amount?.value ?? sale.original_amount?.value ?? 0)) || 0;
  const currency = sale.amount?.currency || sale.original_amount?.currency || "XAF";
  const metadata = sale.custom_metadata ?? {};

  // Offre : intention de la fiche modèle (identifiant transmis à Chariow, sinon même email dans les 48 h).
  const matched = offre ? await findPlanIntent(metadata.intent_id, email) : await findIntent(metadata.intent_id, email);
  // Widget Snap : aucune donnée ne relie la vente au navigateur. On rattache, pour les
  // statistiques uniquement, le dernier clic « acheter » non attribué (jamais pour afficher un code).
  const attributionOnly = matched || offre ? null : await findRecentAnonymousIntent();
  const plan = offre && matched?.planSlug ? await db.query.plans.findFirst({ where: eq(schema.plans.slug, matched.planSlug) }) : null;
  const intent = matched ?? attributionOnly;
  const visitor = intent?.visitorId
    ? await db.query.visitors.findFirst({ where: eq(schema.visitors.id, intent.visitorId) })
    : null;

  const existing = await db.query.sales.findFirst({ where: eq(schema.sales.chariowSaleId, sale.id) });
  // Une vente confirmée ne redescend jamais à « abandonnée » ou « échouée » (notifications hors ordre).
  const nextStatus = existing?.status === "completed" ? "completed" : status;
  const values = {
    productId,
    productName: offre
      ? `Plan et devis${plan ? ` ${plan.code}` : ""} + Catalogue Premium offert (${offre.id})`
      : payload.product?.name || "Catalogue Premium",
    status: nextStatus,
    amount,
    currency,
    email,
    name,
    phone: normalizePhone(customer.phone),
    country: customerCountry(customer),
    intentId: intent?.id ?? existing?.intentId ?? null,
    visitorId: visitor?.id ?? existing?.visitorId ?? null,
    utmSource: visitor?.utmSource ?? existing?.utmSource ?? null,
    utmCampaign: visitor?.utmCampaign ?? existing?.utmCampaign ?? null,
    source: visitor?.source ?? existing?.source ?? null,
    occurredAt: new Date(sale.completed_at || sale.created_at || Date.now()),
    updatedAt: new Date(),
  } as const;

  const [saleRow] = existing
    ? await db.update(schema.sales).set(values).where(eq(schema.sales.id, existing.id)).returning()
    : await db
        .insert(schema.sales)
        .values({ id: randomId(), chariowSaleId: sale.id, ...values })
        .returning();

  if (status !== "completed") {
    if (intent && intent.status === "started") {
      await db
        .update(schema.checkoutIntents)
        .set({ status, saleId: sale.id, updatedAt: new Date() })
        .where(eq(schema.checkoutIntents.id, intent.id));
    }
    // CRM prospects : paiement abandonné ou échoué → séquence de relance (sauf si la vente est déjà payée).
    if (email && nextStatus !== "completed") {
      await recordProspectEvent({
        email,
        name,
        phone: values.phone,
        country: values.country,
        event: status,
        occurredAt: values.occurredAt,
        saleId: sale.id,
        amount,
        source: "webhook",
        utmSource: values.utmSource,
        utmCampaign: values.utmCampaign,
        // Offre avec catalogue offert : séquence dédiée (modèle choisi, prix de l'offre, réduction au dernier email).
        startSequence: true,
        kind: offre ? "offre" : "relance",
      }).catch((error) => console.error("CRM prospects : enregistrement impossible", error));
    }
    return "recorded";
  }

  // Accès activé uniquement sur paiement confirmé.
  if (sale.status && sale.status !== "completed") return "recorded";
  if (!email) return "invalid_payload";
  // Verrou : une seule notification peut « réclamer » l'activation de cette vente.
  const claimed = await db
    .update(schema.sales)
    .set({ memberId: "pending" })
    .where(and(eq(schema.sales.id, saleRow.id), isNull(schema.sales.memberId)))
    .returning({ id: schema.sales.id });
  if (claimed.length === 0) return "already_granted";

  let granted: Awaited<ReturnType<typeof grantAccess>>;
  try {
    granted = await grantAccess({
      email,
      name,
      phone: normalizePhone(customer.phone),
      country: customerCountry(customer),
      source: provider,
      chariowCustomerId: provider === "chariow" ? customer.id : null,
    });
  } catch (error) {
    await db.update(schema.sales).set({ memberId: null }).where(eq(schema.sales.id, saleRow.id));
    throw error;
  }
  const { member, code } = granted;

  await db.update(schema.sales).set({ memberId: member.id }).where(eq(schema.sales.id, saleRow.id));
  // Attribution au tunnel extrait / guide (22 nov. 2026) : la fiche prospect du lien personnel (cookie du paiement),
  // sinon celle du même email ou du même numéro ; elle passe en « client » tout de suite (sans attendre le rapprochement).
  await attributeCatalogueSale(saleRow.id, metadata.prospect_id, email, normalizePhone(customer.phone)).catch((error) =>
    console.error("Attribution de la vente au prospect impossible", error),
  );
  // Offre : le modèle acheté attend le membre dans « Fiches PDF », hors quota de téléchargements.
  if (plan) await recordPurchasedPlan({ memberId: member.id, planSlug: plan.slug, planCode: plan.code, saleId: sale.id! });

  if (intent) {
    await db
      .update(schema.checkoutIntents)
      .set({
        status: "paid",
        saleId: sale.id,
        email,
        revealCode: attributionOnly ? null : code,
        revealUntil: new Date(Date.now() + 6 * 60 * 60 * 1000),
        updatedAt: new Date(),
      })
      .where(eq(schema.checkoutIntents.id, intent.id));
    if (!attributionOnly) {
      sendSalePurchaseToMeta({
        intent,
        payload,
        email,
        phone: normalizePhone(payload.customer?.phone),
        name: payload.customer?.name ?? null,
        country: customerCountry(payload.customer ?? {}),
        contentName: plan ? `Plan et devis ${plan.code} + Catalogue Premium offert` : "Catalogue Premium Wooplans",
        ...(plan ? { contentIds: [plan.code] } : {}),
      });
    }
  }
  if (visitor) {
    await recordServerEvent({ visitorId: visitor.id, type: "purchase", path: "/merci", ctaId: intent?.ctaId ?? null });
    // PostHog : hors Europe seulement (le consentement n'est pas connu ici). Aucune donnée personnelle :
    // identifiant anonyme du visiteur. Les ventes du widget, rattachées au dernier clic « acheter »,
    // sont envoyées avec match = probable pour que le tunnel PostHog aille jusqu'à l'achat.
    if (!countryRequiresConsent(visitor.country)) {
      captureServerEvents([
        {
          event: FUNNEL_EVENTS.purchase,
          distinctId: visitor.id,
          properties: {
            amount,
            currency,
            cta_id: intent?.ctaId ?? null,
            variant: variantFromCta(intent?.ctaId),
            page_type: "page_vente",
            match: matched ? "certain" : "probable",
            wp_source: visitor.source,
            wp_campaign: visitor.utmCampaign,
          },
        },
      ]);
    }
  }

  const mail = accessCodeEmail(plan ? { name, email, code, kind: "offre", plan: { code: plan.code, name: plan.name } } : { name, email, code });
  await sendEmail({ to: email, ...mail, template: "access_code", memberId: member.id });

  // Offre : fiche CRM du modèle, comme un achat de plan et devis (suivi vers les plans complets).
  let leadId: string | undefined;
  if (plan) {
    leadId = randomId();
    await db.insert(schema.leads).values({
      id: leadId,
      name: name || email,
      phone: values.phone,
      email,
      country: values.country,
      planId: plan.id,
      planLabel: plan.code,
      channel: "site",
      stage: "chaud",
      projectDetails: `${PLAN_PAID_NOTE} Offre ${offre!.id} : Catalogue Premium offert.`,
      catalogueCredit: 0,
      nextFollowUpAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      utmSource: values.utmSource,
      utmCampaign: values.utmCampaign,
    });
    await db.insert(schema.leadActivities).values({
      id: randomId(),
      leadId,
      kind: "payment",
      body: `Plan et devis du modèle ${plan.code} + Catalogue Premium offert payé (${amount.toLocaleString("fr-FR")} ${currency}, offre ${offre!.id}, ${PROVIDER_LABEL[provider].toLowerCase()} ${sale.id}). Accès Premium ouvert, modèle ajouté à ses fiches PDF.`,
      author: "site",
    });
  } else if (offre) {
    // Modèle inconnu (email différent de celui saisi sur la fiche) : l'accès est ouvert, le modèle reste à identifier.
    const notifyMissing = getEnv().ADMIN_NOTIFY_EMAIL;
    if (notifyMissing) {
      const subject = `Offre ${offre.id} payée, modèle à identifier : ${name || email}`;
      const body = `Email : ${email}\nVente ${PROVIDER_LABEL[provider]} : ${sale.id}\nL'accès Premium est ouvert. Demandez au client quel modèle il a choisi.`;
      await sendEmail({ to: notifyMissing, subject, template: "admin_sale", text: `${subject}\n${body}`, html: `<p><strong>${subject}</strong></p><p>${body.replace(/\n/g, "<br>")}</p>` });
    }
  }


  // Pas d'alerte email à Tao pour chaque vente : Chariow l'envoie déjà (quota Resend préservé, décision du 21 nov.).
  return "access_granted";
}

/* ─────────────── Plan et devis d'un modèle ─────────────── */

export function planProductId() {
  return getEnv().CHARIOW_PLAN_PRODUCT_ID || "";
}

/** Note inscrite dans le CRM avec l'achat (plus aucune déduction sur les plans complets depuis le 8 nov. 2026). */
const PLAN_PAID_NOTE = "Plan et devis payé (non déduit des plans complets).";

/**
 * Vente du produit « Plan et devis » (un seul modèle). Le modèle vient de l'intention créée
 * avant le paiement (métadonnée intent_id, ou à défaut le même email dans les 48 h).
 * Sur paiement confirmé : lien de téléchargement par email, fiche dans le CRM, alerte au propriétaire.
 */
async function processPlanSale(
  payload: ChariowSalePayload,
  status: "completed" | "abandoned" | "failed",
  provider: SaleProvider,
): Promise<PulseOutcome> {
  const db = getDb();
  const saleLabel = `Vente ${PROVIDER_LABEL[provider]}`;
  const sale = payload.sale!;
  const customer = payload.customer ?? {};
  const email = customer.email ? normalizeEmail(customer.email) : null;
  const name = customer.name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || null;
  const phone = normalizePhone(customer.phone);
  const country = customerCountry(customer);
  const amount = Math.round(Number(sale.amount?.value ?? sale.original_amount?.value ?? 0)) || 0;
  const metadata = sale.custom_metadata ?? {};

  const intent = await findPlanIntent(metadata.intent_id, email);
  const visitor = intent?.visitorId ? await db.query.visitors.findFirst({ where: eq(schema.visitors.id, intent.visitorId) }) : null;
  const existing = await db.query.sales.findFirst({ where: eq(schema.sales.chariowSaleId, sale.id!) });
  const nextStatus = existing?.status === "completed" ? "completed" : status;
  const values = {
    productId: payload.product!.id!,
    productName: `Plan et devis${intent?.planSlug ? ` · ${intent.planSlug}` : ""}`,
    status: nextStatus,
    amount,
    currency: sale.amount?.currency || sale.original_amount?.currency || "XAF",
    email,
    name,
    phone,
    country,
    intentId: intent?.id ?? existing?.intentId ?? null,
    visitorId: visitor?.id ?? existing?.visitorId ?? null,
    utmSource: visitor?.utmSource ?? existing?.utmSource ?? null,
    utmCampaign: visitor?.utmCampaign ?? existing?.utmCampaign ?? null,
    source: visitor?.source ?? existing?.source ?? null,
    occurredAt: new Date(sale.completed_at || sale.created_at || Date.now()),
    updatedAt: new Date(),
  } as const;
  if (existing) await db.update(schema.sales).set(values).where(eq(schema.sales.id, existing.id));
  else await db.insert(schema.sales).values({ id: randomId(), chariowSaleId: sale.id!, ...values });

  if (status !== "completed" || (sale.status && sale.status !== "completed")) {
    if (intent && intent.status === "started" && status !== "completed") {
      await db
        .update(schema.checkoutIntents)
        .set({ status, saleId: sale.id, updatedAt: new Date() })
        .where(eq(schema.checkoutIntents.id, intent.id));
    }
    // Fiche en 2 étapes (décision de Tao, 30 nov. 2026) : paiement abandonné ou échoué de l'étape 1 → relance automatique
    // par email (séquence « etape1 » : 1 h, 24 h, 72 h), arrêtée dès que la personne paie.
    if (email && status !== "completed" && nextStatus !== "completed" && intent?.ctaId === "plan_etape1") {
      await recordProspectEvent({
        email,
        name,
        phone,
        country,
        event: status,
        occurredAt: values.occurredAt,
        saleId: sale.id,
        amount,
        source: "webhook",
        utmSource: values.utmSource,
        utmCampaign: values.utmCampaign,
        startSequence: true,
        kind: "etape1",
      }).catch((error) => console.error("CRM prospects : relance de l'étape 1 impossible", error));
    }
    return "recorded";
  }

  const notify = getEnv().ADMIN_NOTIFY_EMAIL;
  const plan = intent?.planSlug ? await db.query.plans.findFirst({ where: eq(schema.plans.slug, intent.planSlug) }) : null;
  if (!intent || !plan) {
    // Modèle inconnu (email différent de celui saisi sur le site) : livraison manuelle par le propriétaire.
    if (notify) {
      const subject = `Plan et devis payé, modèle à identifier : ${name || email || "client"}`;
      await sendEmail({
        to: notify,
        subject,
        template: "admin_sale",
        text: `${subject}
Email : ${email || "—"}
Téléphone : ${phone || "—"}
${saleLabel} : ${sale.id}
Contactez le client pour savoir quel modèle lui envoyer.`,
        html: `<p><strong>${subject}</strong></p><p>Email : ${email || "—"}<br>Téléphone : ${phone || "—"}<br>${saleLabel} : ${sale.id}</p><p>Contactez le client pour savoir quel modèle lui envoyer.</p>`,
      });
    }
    return "plan_unmatched";
  }

  // Verrou : une seule notification livre ce plan (Pulses multiples ou rejouées).
  const claimed = await db
    .update(schema.checkoutIntents)
    .set({ status: "paid", saleId: sale.id, email: email ?? intent.email, updatedAt: new Date() })
    .where(and(eq(schema.checkoutIntents.id, intent.id), ne(schema.checkoutIntents.status, "paid")))
    .returning({ id: schema.checkoutIntents.id });
  if (claimed.length === 0) return "already_granted";

  const to = email ?? intent.email;
  const downloadUrl = siteUrl(`/api/plan-devis/${intent.id}`);
  const promoPurchase = intent.ctaId === UPSELL_CTA_ID;
  // Fiche en 2 étapes : l'acheteur garde le prix réduit des plans complets (étape 2), rappelé dans l'email et le CRM.
  const etape2 = payload.product?.id === etape1ProductId() ? etape2Offer(plan.category, customPlanOffer(plan.category)?.price) : null;
  if (to) {
    // Offre aux clients (24 h après ce paiement) : pas pour l'étape 1, dont la suite est l'étape 2.
    const upsell = etape2 ? null : await buildUpsellEmail({ planSlug: plan.slug, paidAt: values.occurredAt, country }).catch(() => null);
    // Bonus de l'étape 1 : 5 plans et devis de la catégorie (src/config/etapes.json).
    const bonus = etape2 ? etape1Bonus(plan.category, plan.code) : null;
    const bonusInfo = bonus ? { url: siteUrl(`/api/plan-devis/${intent.id}/bonus`), label: bonus.label, count: bonus.count, codes: bonus.codes } : null;
    const mail = planDevisEmail({ name, planName: plan.name, planCode: plan.code, downloadUrl, upsell, etape2Price: etape2?.price, bonus: bonusInfo });
    await sendEmail({ to, ...mail, template: "plan_devis" });
  }

  const leadId = randomId();
  await db.insert(schema.leads).values({
    id: leadId,
    name: name || to || "Client",
    phone,
    email: to,
    country,
    planId: plan.id,
    planLabel: plan.code,
    channel: "site",
    stage: "chaud",
    projectDetails: etape2
      ? `Étape 1 payée (plan et devis, fiche en 2 étapes). Plans complets au prix réservé : ${etape2.price.toLocaleString("fr-FR")} FCFA au lieu de ${etape2.fullPrice.toLocaleString("fr-FR")}.`
      : promoPurchase ? `${PLAN_PAID_NOTE} Acheté avec le code ${UPSELL.code} (offre aux clients).` : PLAN_PAID_NOTE,
    catalogueCredit: 0,
    nextFollowUpAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    utmSource: visitor?.utmSource ?? null,
    utmCampaign: visitor?.utmCampaign ?? null,
  });
  await db.insert(schema.leadActivities).values({
    id: randomId(),
    leadId,
    kind: "payment",
    body: `Plan et devis du modèle ${plan.code} payé (${amount.toLocaleString("fr-FR")} FCFA${promoPurchase ? `, code ${UPSELL.code}` : ""}, ${saleLabel.toLowerCase()} ${sale.id}). Lien de téléchargement envoyé par email.`,
    author: "site",
  });

  if (visitor) await recordServerEvent({ visitorId: visitor.id, type: "purchase", path: "/merci", ctaId: intent.ctaId ?? null });
  // Pas d'alerte email à Tao pour chaque vente : Chariow l'envoie déjà (quota Resend préservé, 21 nov.).
  return "plan_delivered";
}

/**
 * Achat → évènement Purchase de l'API de conversion Meta, UN par vente payée, avec l'event_id du Pixel de la page merci
 * (wp_purchase_<intention>) : Meta déduplique navigateur + serveur. Remplace l'intégration Meta de Chariow, qui envoyait
 * ses propres achats (autre event_id) et doublait le compte des campagnes (38 achats reçus pour 14 ventes le 18 nov.).
 * Envoyé seulement si la mesure était autorisée au début du paiement (contexte du navigateur enregistré).
 */
function sendSalePurchaseToMeta(p: {
  intent: { id: string; email: string | null; visitorId: string | null; metaContext: string | null } | null;
  payload: ChariowSalePayload;
  email: string | null;
  phone: string | null;
  name: string | null;
  country: string | null;
  contentName: string;
  contentIds?: string[];
}) {
  const browser = parseBrowserContext(p.intent?.metaContext);
  if (!p.intent || !browser) return;
  const sale = p.payload.sale ?? {};
  sendMetaEventInBackground({
    eventName: "Purchase",
    eventId: `wp_purchase_${p.intent.id}`,
    eventSourceUrl: browser.url,
    user: { email: p.email ?? p.intent.email, phone: p.phone, name: p.name, country: p.country, externalId: p.intent.visitorId },
    browser,
    customData: {
      value: Math.round(Number(sale.amount?.value ?? sale.original_amount?.value ?? 0)) || 0,
      currency: sale.amount?.currency || sale.original_amount?.currency || "XAF",
      content_name: p.contentName,
      ...(p.contentIds ? { content_ids: p.contentIds, content_type: "product" } : {}),
    },
  });
}

/* ─────────────── Guide WooPlans des maisons (1 900 FCFA) ─────────────── */

/**
 * Vente du guide : lien de téléchargement par email, prospect inscrit dans la séquence « guide »
 * (7 emails jusqu'au Catalogue Premium). Aucun accès Premium. Paiement abandonné : simple enregistrement.
 */
async function processGuideSale(
  payload: ChariowSalePayload,
  status: "completed" | "abandoned" | "failed",
  offer: LeadOffer,
): Promise<PulseOutcome> {
  const db = getDb();
  const sale = payload.sale!;
  const customer = payload.customer ?? {};
  const email = customer.email ? normalizeEmail(customer.email) : null;
  const name = customer.name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || null;
  const phone = normalizePhone(customer.phone);
  const country = customerCountry(customer);
  const amount = Math.round(Number(sale.amount?.value ?? sale.original_amount?.value ?? 0)) || 0;
  const metadata = sale.custom_metadata ?? {};

  const intent = await findGuideIntent(metadata.intent_id, email, offer.ctaId);
  const visitor = intent?.visitorId ? await db.query.visitors.findFirst({ where: eq(schema.visitors.id, intent.visitorId) }) : null;
  const existing = await db.query.sales.findFirst({ where: eq(schema.sales.chariowSaleId, sale.id!) });
  const nextStatus = existing?.status === "completed" ? "completed" : status;
  const values = {
    productId: payload.product!.id!,
    productName: offer.name,
    status: nextStatus,
    amount,
    currency: sale.amount?.currency || sale.original_amount?.currency || "XAF",
    email,
    name,
    phone,
    country,
    intentId: intent?.id ?? existing?.intentId ?? null,
    visitorId: visitor?.id ?? existing?.visitorId ?? null,
    utmSource: visitor?.utmSource ?? existing?.utmSource ?? null,
    utmCampaign: visitor?.utmCampaign ?? existing?.utmCampaign ?? null,
    source: visitor?.source ?? existing?.source ?? null,
    occurredAt: new Date(sale.completed_at || sale.created_at || Date.now()),
    updatedAt: new Date(),
  } as const;
  if (existing) await db.update(schema.sales).set(values).where(eq(schema.sales.id, existing.id));
  else await db.insert(schema.sales).values({ id: randomId(), chariowSaleId: sale.id!, ...values });

  if (status !== "completed" || (sale.status && sale.status !== "completed")) {
    if (intent && intent.status === "started" && status !== "completed") {
      await db.update(schema.checkoutIntents).set({ status, saleId: sale.id, updatedAt: new Date() }).where(eq(schema.checkoutIntents.id, intent.id));
    }
    // Relance par email (2 emails) de la personne, sauf si elle a déjà payé (cette vente ou un autre achat du guide).
    const alreadyBought = email
      ? await db.query.checkoutIntents.findFirst({
          where: and(eq(schema.checkoutIntents.email, email), eq(schema.checkoutIntents.ctaId, offer.ctaId), eq(schema.checkoutIntents.status, "paid")),
          columns: { id: true },
        })
      : null;
    if (email && !alreadyBought && status !== "completed" && nextStatus !== "completed") {
      await recordProspectEvent({
        email,
        name,
        phone,
        country,
        event: status,
        occurredAt: values.occurredAt,
        saleId: sale.id,
        amount,
        source: "guide",
        utmSource: values.utmSource,
        utmCampaign: values.utmCampaign,
        // Les 2 emails de relance parlent du guide : pas de relance par email pour l'extrait.
        startSequence: offer.key === "guide",
        kind: "guide_relance",
      }).catch((error) => console.error("CRM prospects : relance du guide non enregistrée", error));
    }
    return "recorded";
  }

  // Le lien de téléchargement est l'identifiant de l'intention ; sans intention (paiement direct sur la boutique),
  // on en crée une pour la vente.
  let intentId = intent?.id ?? null;
  if (!intentId) {
    intentId = randomId();
    await db.insert(schema.checkoutIntents).values({ id: intentId, email, ctaId: offer.ctaId, status: "started" });
  }
  // Verrou : une seule notification livre le guide.
  const claimed = await db
    .update(schema.checkoutIntents)
    .set({ status: "paid", saleId: sale.id, email: email ?? intent?.email ?? null, updatedAt: new Date() })
    .where(and(eq(schema.checkoutIntents.id, intentId), ne(schema.checkoutIntents.status, "paid")))
    .returning({ id: schema.checkoutIntents.id });
  if (claimed.length === 0) return "already_granted";
  if (intent) {
    sendSalePurchaseToMeta({
      intent,
      payload,
      email,
      phone,
      name,
      country,
      contentName: offer.name,
      contentIds: [offer.key === "guide" ? "guide-maisons" : "extrait-catalogue"],
    });
  }

  const to = email ?? intent?.email ?? null;
  if (to) {
    const downloadUrl = siteUrl(`/api/guide/${intentId}`);
    const thanksUrl = siteUrl(`${offer.path}/merci?i=${intentId}`);
    const mail =
      offer.key === "extrait"
        ? extraitDeliveryEmail({
            name,
            downloadUrl,
            thanksUrl,
            models: EXTRAIT_MODELS,
            // Bouton WhatsApp (code de commande : le numéro qui écrit est rattaché à la fiche), utile aux acheteurs sur ordinateur.
            whatsappUrl: whatsappLink(merciWhatsappText({ product: "l'Extrait du Catalogue Premium", code: orderCode(intentId), name }), WHATSAPP_BUSINESS_NUMBER),
            // Extrait en page web (lien personnel, 23 nov. 2026).
            webUrl: siteUrl(`/mon-extrait/${intentId}`),
            upsell: await deliveryUpsell(amount, values.occurredAt),
          })
        : guideDeliveryEmail({ name, downloadUrl, thanksUrl, announcedModels: GUIDE.announcedModels, webUrl: siteUrl(`/mon-guide/${intentId}`) });
    await sendEmail({ to, ...mail, template: `${offer.key}_livraison` });
    await recordProspectEvent({
      email: to,
      name,
      phone,
      country,
      event: "guide",
      occurredAt: values.occurredAt,
      saleId: sale.id,
      amount,
      source: "guide",
      utmSource: values.utmSource,
      utmCampaign: values.utmCampaign,
      // Guide : 7 emails sur 10 jours. Extrait : 4 emails de conversion (J1, J2), en plus des 3 WhatsApp.
      startSequence: true,
      kind: offer.key === "extrait" ? "extrait" : "guide",
    }).catch((error) => console.error("CRM prospects : acheteur du guide non enregistré", error));
    // WhatsApp (Genuka) : livraison du guide puis séquence J1 / J3 et classement dans le pipeline.
    await startGuideWhatsapp(to, phone, name, intentId, offer.key).catch((error) => console.error("WhatsApp : séquence du guide non démarrée", error));
  }
  if (visitor) await recordServerEvent({ visitorId: visitor.id, type: "purchase", path: `${offer.path}/merci`, ctaId: offer.ctaId });

  return "guide_delivered";
}

async function findGuideIntent(intentId: string | undefined, email: string | null, ctaId: string) {
  const db = getDb();
  if (intentId) {
    const byId = await db.query.checkoutIntents.findFirst({ where: eq(schema.checkoutIntents.id, intentId) });
    if (byId?.ctaId === ctaId) return byId;
  }
  if (!email) return null;
  return (
    (await db.query.checkoutIntents.findFirst({
      where: and(
        eq(schema.checkoutIntents.email, email),
        eq(schema.checkoutIntents.ctaId, ctaId),
        ne(schema.checkoutIntents.status, "paid"),
        gte(schema.checkoutIntents.createdAt, new Date(Date.now() - 48 * 60 * 60 * 1000)),
      ),
      orderBy: desc(schema.checkoutIntents.createdAt),
    })) ?? null
  );
}

async function findPlanIntent(intentId: string | undefined, email: string | null) {
  const db = getDb();
  if (intentId) {
    const byId = await db.query.checkoutIntents.findFirst({ where: eq(schema.checkoutIntents.id, intentId) });
    if (byId?.planSlug) return byId;
  }
  if (!email) return null;
  return (
    (await db.query.checkoutIntents.findFirst({
      where: and(
        eq(schema.checkoutIntents.email, email),
        isNotNull(schema.checkoutIntents.planSlug),
        ne(schema.checkoutIntents.status, "paid"),
        gte(schema.checkoutIntents.createdAt, new Date(Date.now() - 48 * 60 * 60 * 1000)),
      ),
      orderBy: desc(schema.checkoutIntents.createdAt),
    })) ?? null
  );
}

async function findRecentAnonymousIntent() {
  return (
    (await getDb().query.checkoutIntents.findFirst({
      where: and(
        isNull(schema.checkoutIntents.email),
        eq(schema.checkoutIntents.status, "started"),
        gte(schema.checkoutIntents.createdAt, new Date(Date.now() - 2 * 60 * 60 * 1000)),
      ),
      orderBy: desc(schema.checkoutIntents.createdAt),
    })) ?? null
  );
}

async function findIntent(intentId: string | undefined, email: string | null) {
  const db = getDb();
  if (intentId) {
    const byId = await db.query.checkoutIntents.findFirst({ where: eq(schema.checkoutIntents.id, intentId) });
    if (byId) return byId;
  }
  if (!email) return null;
  // Repli : intention la plus récente du même email dans les 48 dernières heures.
  return (
    (await db.query.checkoutIntents.findFirst({
      where: and(
        eq(schema.checkoutIntents.email, email),
        isNull(schema.checkoutIntents.planSlug),
        // Un achat du guide (1 900 FCFA) n'est jamais l'intention d'un achat du catalogue.
        or(isNull(schema.checkoutIntents.ctaId), notInArray(schema.checkoutIntents.ctaId, LEAD_CTA_IDS)),
        gte(schema.checkoutIntents.createdAt, new Date(Date.now() - 48 * 60 * 60 * 1000)),
      ),
      orderBy: desc(schema.checkoutIntents.createdAt),
    })) ?? null
  );
}

/* ─────────────── Paiement ─────────────── */

export function storefrontCheckoutUrl(productId?: string) {
  const env = getEnv();
  return `https://${env.CHARIOW_STORE_DOMAIN}/${productId || env.CHARIOW_CATALOGUE_PRODUCT_ID}/checkout`;
}

type CheckoutCustomer = {
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  countryCode: string;
};

/**
 * Tente une session de paiement via l'API Chariow (redirection + métadonnées).
 * Les produits de type « service » ne sont pas acceptés par l'API : on retombe alors
 * sur la page de paiement Chariow, et la vente est rattachée par l'email.
 */
export async function createChariowCheckout(params: {
  customer: CheckoutCustomer;
  intentId: string;
  redirectUrl: string;
  metadata: Record<string, string>;
  customerIp?: string;
  /** Produit à payer (par défaut le Catalogue Premium). */
  productId?: string;
  /** Code promo Chariow : en cas de refus, aucun repli vers la boutique (le client paierait plein tarif). */
  discountCode?: string;
}): Promise<{ url: string; mode: "api" | "storefront" } | { error: string }> {
  const env = getEnv();
  const productId = params.productId || env.CHARIOW_CATALOGUE_PRODUCT_ID;
  if (!env.CHARIOW_API_KEY) return { url: storefrontCheckoutUrl(productId), mode: "storefront" };

  try {
    const response = await fetch("https://api.chariow.com/v1/checkout", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.CHARIOW_API_KEY}`, "Content-Type": "application/json" },
      // Sans délai, une réponse lente de Chariow laissait le bouton figé sur « Ouverture du paiement… » :
      // au-delà de 8 s on bascule sur la boutique Chariow (même produit, même prix).
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        product_id: productId,
        email: params.customer.email,
        first_name: params.customer.firstName.slice(0, 50),
        last_name: (params.customer.lastName || params.customer.firstName).slice(0, 50),
        phone: { number: params.customer.phoneNumber, country_code: params.customer.countryCode },
        redirect_url: params.redirectUrl,
        customer_ip: params.customerIp,
        custom_metadata: { intent_id: params.intentId, ...params.metadata },
        ...(params.discountCode ? { discount_code: params.discountCode } : {}),
      }),
    });
    const data = (await response.json().catch(() => null)) as {
      data?: { step?: string; payment?: { checkout_url?: string | null } };
      message?: string;
      errors?: Record<string, string[]>;
    } | null;
    const url = data?.data?.payment?.checkout_url;
    if (response.ok && data?.data?.step === "payment" && url) return { url, mode: "api" };
    // Code promo à 100 % : la vente est conclue sans paiement, la notification Chariow suit.
    if (response.ok && data?.data?.step === "completed") return { url: params.redirectUrl, mode: "api" };
    if (params.discountCode && !response.ok) {
      const discountError = data?.errors?.discount_code?.[0] || (/discount|code/i.test(data?.message || "") ? data?.message : null);
      return { error: discountError ? "Ce code promo n'est pas valable pour cet achat." : "Le paiement n'a pas pu démarrer. Réessayez ou écrivez-nous sur WhatsApp." };
    }
    console.warn("Chariow checkout API indisponible, repli boutique :", response.status, data?.message);
  } catch (error) {
    console.warn("Chariow checkout API erreur, repli boutique :", error);
  }
  return { url: storefrontCheckoutUrl(productId), mode: "storefront" };
}

/** Rattache une vente du catalogue à la fiche prospect de l'acheteur (lien personnel, email, puis téléphone). */
async function attributeCatalogueSale(saleRowId: string, prospectId: string | undefined, email: string, phone: string | null) {
  const db = getDb();
  const byId = prospectId ? await db.query.prospects.findFirst({ where: eq(schema.prospects.id, String(prospectId).slice(0, 64)), columns: { id: true } }) : null;
  const byEmail = byId ? null : await db.query.prospects.findFirst({ where: eq(schema.prospects.email, email), columns: { id: true } });
  const byPhone = byId || byEmail || !phone ? null : await db.query.prospects.findFirst({ where: eq(schema.prospects.phone, phone), columns: { id: true } });
  const prospect = byId ?? byEmail ?? byPhone;
  if (!prospect) return;
  const now = new Date();
  await db.update(schema.sales).set({ prospectId: prospect.id }).where(eq(schema.sales.id, saleRowId));
  await db
    .update(schema.prospects)
    .set({ status: "converted", convertedAt: now, nextEmailAt: null, waNextAt: null, pipelineStage: "client", pipelineUpdatedAt: now, updatedAt: now })
    .where(eq(schema.prospects.id, prospect.id));
}

/** Offre de bienvenue annoncée dans l'email de livraison de l'extrait (achat à 4 900 FCFA, offre activée). */
async function deliveryUpsell(amount: number, occurredAt: Date | null | undefined) {
  const cfg = catalogueConfig as CatalogueConfig;
  const until = upsellDeadline(cfg, { at: occurredAt ?? new Date(), amount });
  if (!until || !cfg.upsell) return null;
  const total = (await countPublishedPlans().catch(() => null)) ?? GUIDE.announcedModels;
  return { price: formatFcfa(cfg.upsell.price), strike: formatFcfa(cfg.price), until: deadlineLabel(until), total };
}
