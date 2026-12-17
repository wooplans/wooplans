import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, notInArray, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { offreById, relanceDiscount } from "@/lib/offres";
import { catalogueProductIds } from "@/lib/chariow";
import { randomId } from "@/lib/crypto";
import { etape1RelanceEmail, extraitSequenceEmail, giftReminderEmail, guideRelanceEmail, guideSequenceEmail, offreRelanceEmail, prospectEmail, sendEmail, welcomeEmail } from "@/lib/email";
import { EXTRAIT_DELAYS_HOURS, EXTRAIT_FLASH_STEP, EXTRAIT_PROJECT_STEP, extraitKindForStep, GUIDE, GUIDE_CTA_ID, GUIDE_DELAYS_HOURS, GUIDE_PATH, GUIDE_RELANCE_DELAYS_HOURS, guideKindForStep, guideProductId, guideRelanceKindForStep } from "@/lib/guide";
import { getEnv, siteUrl } from "@/lib/env";
import { EXTRAIT_MODELS, EXTRAIT_SUITE_PATH, LEAD_CTA_IDS, leadProductIds } from "@/lib/lead-offers";
import { normalizeEmail } from "@/lib/members";
import { normalizePhone, phoneCountry, type ChariowPhone } from "@/lib/phone";
import { automatedEmailAllowance } from "@/lib/email-budget";
import { formatFcfa, getPublicPlansByCodes } from "@/lib/plans";
import {
  DEFAULT_PROSPECT_SEQUENCE,
  deliveryStopsSequence,
  discountedOffrePrice,
  ETAPE1_DELAYS_HOURS,
  etape1KindForStep,
  OFFRE_DELAYS_HOURS,
  offreKindForStep,
  emailKindForStep,
  sanitizeSequenceSettings,
  shouldStartSequence,
  stepDueAt,
  WELCOME_DELAYS_HOURS,
  welcomeKindForStep,
  type ProspectSequenceSettings,
} from "@/lib/prospect-sequence";
import { getSetting, setSetting } from "@/lib/settings";
import { cataloguePrice, catalogueReservedIsDiscount, catalogueReservedPrice, catalogueStrikePrice, whatsappLink } from "@/lib/site";
import { deadlineLabel, reservedOpen, reservedStart, reservedUntil } from "@/lib/catalogue-offer-rules";
import catalogueConfig from "@/config/catalogue.json";
// Import circulaire (catalogue-offer utilise isCustomer) : appelé seulement dans les fonctions, jamais au chargement.
import { upsellUntilForEmail } from "@/lib/catalogue-offer";
import { endsText, FLASH_DAY } from "@/lib/relance-schedule";
import { optedOutEmails, unsubscribeHeaders, unsubscribeUrl } from "@/lib/unsubscribe";
import { etape1AnchorPrice, etape1Bonus, etape1Price } from "@/lib/etapes";
import { isFallbackEmail } from "@/lib/fallback-email";

const SETTINGS_KEY = "prospect_sequence";

export async function getProspectSettings() {
  return sanitizeSequenceSettings(await getSetting<Partial<ProspectSequenceSettings>>(SETTINGS_KEY, DEFAULT_PROSPECT_SEQUENCE));
}

export async function saveProspectSettings(input: Partial<ProspectSequenceSettings>) {
  const value = sanitizeSequenceSettings(input);
  await setSetting(SETTINGS_KEY, value);
  return value;
}

type ProspectEventInput = {
  email: string;
  name?: string | null;
  phone?: string | null;
  country?: string | null;
  event: "abandoned" | "failed" | "started" | "gift" | "guide";
  occurredAt: Date;
  saleId?: string | null;
  amount?: number | null;
  source: "webhook" | "chariow_import" | "site" | "gift" | "guide";
  utmSource?: string | null;
  utmCampaign?: string | null;
  /** Démarre la séquence d'emails (notifications en direct) ; l'historique importé reste en attente. */
  startSequence: boolean;
  /**
   * Séquence à démarrer : relance (paiement abandonné du catalogue, par défaut), bienvenue (plan et devis offert)
   * ou offre (paiement abandonné d'une offre « plan et devis + Catalogue Premium offert » sur une fiche modèle).
   */
  kind?: SequenceKind;
};

type SequenceKind = "relance" | "bienvenue" | "offre" | "guide" | "guide_relance" | "extrait" | "etape1";

const delaysFor = (kind: SequenceKind, settings: ProspectSequenceSettings) =>
  kind === "bienvenue"
    ? WELCOME_DELAYS_HOURS
    : kind === "etape1"
      ? ETAPE1_DELAYS_HOURS
    : kind === "offre"
      ? OFFRE_DELAYS_HOURS
      : kind === "guide"
        ? GUIDE_DELAYS_HOURS
        : kind === "guide_relance"
          ? GUIDE_RELANCE_DELAYS_HOURS
          : kind === "extrait"
            ? EXTRAIT_DELAYS_HOURS
          : settings.delaysHours;

/** Ventes qui ne font pas d'une personne une cliente du catalogue : le guide (1 900 FCFA) prépare cet achat. */
// Les offres d'entrée à 1 900 FCFA (guide, extrait) ne font pas d'un acheteur un client du catalogue.
const notGuideSale = () => (leadProductIds().length ? notInArray(schema.sales.productId, leadProductIds()) : undefined);

/**
 * Déjà client ? Membre actif ou vente payée, avec le même email OU le même numéro WhatsApp
 * (une même personne paie parfois avec un autre email que celui de sa tentative abandonnée).
 */
export async function isCustomer(email: string, phone: string | null | undefined) {
  const db = getDb();
  const member = await db.query.members.findFirst({
    where: and(eq(schema.members.status, "active"), phone ? or(eq(schema.members.email, email), eq(schema.members.phone, phone)) : eq(schema.members.email, email)),
    columns: { id: true },
  });
  if (member) return true;
  const sale = await db.query.sales.findFirst({
    where: and(
      eq(schema.sales.status, "completed"),
      notGuideSale(),
      phone ? or(eq(schema.sales.email, email), eq(schema.sales.phone, phone)) : eq(schema.sales.email, email),
    ),
    columns: { id: true },
  });
  return Boolean(sale);
}

/**
 * Tous les clients d'un coup (membres actifs + ventes payées hors offres d'entrée), pour vérifier une liste entière
 * sans une requête par personne : deux requêtes au lieu de 2 × N allers-retours vers D1.
 */
export async function customerLookup() {
  const db = getDb();
  const [members, sales] = await Promise.all([
    db.query.members.findMany({ where: eq(schema.members.status, "active"), columns: { email: true, phone: true } }),
    db.query.sales.findMany({ where: and(eq(schema.sales.status, "completed"), notGuideSale()), columns: { email: true, phone: true } }),
  ]);
  const emails = new Set<string>();
  const phones = new Set<string>();
  for (const c of [...members, ...sales]) {
    if (c.email) emails.add(c.email);
    if (c.phone) phones.add(c.phone);
  }
  return (email: string, phone: string | null | undefined) => emails.has(email) || Boolean(phone && phones.has(phone));
}

/** Passe en « converti » tous les prospects ouverts qui sont devenus clients (email ou téléphone). */
export async function reconcileProspects() {
  const db = getDb();
  const open = await db.query.prospects.findMany({
    where: inArray(schema.prospects.status, ["open", "lost", "bounced"]),
    columns: { id: true, email: true, phone: true },
  });
  if (open.length === 0) return 0;
  const [members, sales] = await Promise.all([
    db.query.members.findMany({ where: eq(schema.members.status, "active"), columns: { email: true, phone: true } }),
    db.query.sales.findMany({ where: and(eq(schema.sales.status, "completed"), notGuideSale()), columns: { email: true, phone: true } }),
  ]);
  const emails = new Set([...members, ...sales].map((c) => c.email).filter(Boolean));
  const phones = new Set([...members, ...sales].map((c) => c.phone).filter(Boolean));
  const ids = open.filter((p) => emails.has(p.email) || (p.phone && phones.has(p.phone))).map((p) => p.id);
  for (let i = 0; i < ids.length; i += 50) {
    await db
      .update(schema.prospects)
      .set({ status: "converted", convertedAt: new Date(), nextEmailAt: null, updatedAt: new Date() })
      .where(inArray(schema.prospects.id, ids.slice(i, i + 50)));
    // Pipeline des acheteurs du guide : un client du catalogue sort de la séquence WhatsApp et des campagnes.
    await db
      .update(schema.prospects)
      .set({ pipelineStage: "client", pipelineUpdatedAt: new Date(), waNextAt: null })
      .where(and(inArray(schema.prospects.id, ids.slice(i, i + 50)), isNotNull(schema.prospects.pipelineStage)));
  }
  return ids.length;
}

/** Enregistre un paiement abandonné / échoué (ou un email laissé) ; ignore les personnes déjà membres. */
export async function recordProspectEvent(input: ProspectEventInput) {
  const db = getDb();
  const email = normalizeEmail(input.email);
  if (!email || (await isCustomer(email, input.phone))) return "customer";

  const settings = await getProspectSettings();
  const existing = await db.query.prospects.findFirst({ where: eq(schema.prospects.email, email) });
  const now = new Date();

  const kind = input.kind ?? "relance";
  if (!existing) {
    const start = input.startSequence && settings.enabled;
    await db
      .insert(schema.prospects)
      .values({
        id: randomId(),
        email,
        name: input.name || null,
        phone: input.phone || null,
        country: input.country || null,
        lastEvent: input.event,
        lastEventAt: input.occurredAt,
        lastSaleId: input.saleId ?? null,
        amount: input.amount ?? null,
        source: input.source,
        utmSource: input.utmSource ?? null,
        utmCampaign: input.utmCampaign ?? null,
        sequenceKind: kind,
        sequenceStartedAt: start ? input.occurredAt : null,
        nextEmailAt: start ? stepDueAt(input.occurredAt, 0, delaysFor(kind, settings)) : null,
      })
      .onConflictDoNothing();
    return "created";
  }

  // Un évènement plus ancien que celui déjà connu (import d'historique) ne change que les champs vides.
  const newer = input.occurredAt.getTime() >= existing.lastEventAt.getTime();
  const reopen = existing.status === "converted" || existing.status === "lost";
  // Désinscription et adresse qui rejette nos emails : définitives.
  const sticky = existing.status === "unsubscribed" || existing.status === "bounced";
  const status = sticky ? existing.status : reopen && newer ? "open" : existing.status;
  // Un abandon de paiement remplace une séquence d'un autre type (bienvenue, ou relance du catalogue quand
  // la personne abandonne ensuite une offre sur une fiche modèle) : on lui parle de ce qu'elle vient de tenter d'acheter.
  const switchToRelance = kind !== "bienvenue" && existing.sequenceKind !== kind && input.event !== "started";
  const start =
    input.startSequence &&
    settings.enabled &&
    status === "open" &&
    newer &&
    (reopen || switchToRelance || shouldStartSequence(existing, now));
  await db
    .update(schema.prospects)
    .set({
      name: existing.name || input.name || null,
      phone: existing.phone || input.phone || null,
      country: existing.country || input.country || null,
      status,
      ...(newer
        ? {
            lastEvent: input.event,
            lastEventAt: input.occurredAt,
            lastSaleId: input.saleId ?? existing.lastSaleId,
            amount: input.amount ?? existing.amount,
            utmSource: input.utmSource ?? existing.utmSource,
            utmCampaign: input.utmCampaign ?? existing.utmCampaign,
          }
        : {}),
      ...(start
        ? {
            sequenceKind: kind,
            sequenceStep: 0,
            sequenceStartedAt: input.occurredAt,
            nextEmailAt: stepDueAt(input.occurredAt, 0, delaysFor(kind, settings)),
            convertedAt: null,
          }
        : {}),
      updatedAt: now,
    })
    .where(eq(schema.prospects.id, existing.id));
  return start ? "restarted" : "updated";
}

/** Démarre (ou relance depuis le début) la séquence pour un prospect, depuis l'admin. */
export async function startProspectSequence(id: string) {
  const settings = await getProspectSettings();
  const now = new Date();
  // Le premier email part au prochain passage (≈ 15 min) : le délai « +1 h » vaut pour les abandons en direct.
  await getDb()
    .update(schema.prospects)
    .set({ status: "open", sequenceStep: 0, sequenceStartedAt: now, nextEmailAt: now, updatedAt: now })
    .where(and(eq(schema.prospects.id, id), inArray(schema.prospects.status, ["open", "lost"])));
  return settings.enabled;
}

/** Marque le message WhatsApp de relance comme envoyé : le prospect sort de la liste « WhatsApp à envoyer ». */
export async function markProspectWhatsappSent(id: string) {
  const now = new Date();
  await getDb().update(schema.prospects).set({ whatsappSentAt: now, updatedAt: now }).where(eq(schema.prospects.id, id));
}

export async function stopProspectSequence(id: string, status: "open" | "lost" = "open") {
  await getDb()
    .update(schema.prospects)
    .set({ status, nextEmailAt: null, updatedAt: new Date() })
    .where(and(eq(schema.prospects.id, id), inArray(schema.prospects.status, ["open", "lost"])));
}

/** Référence du modèle offert à ce prospect (dernier cadeau), pour personnaliser la séquence de bienvenue. */
async function giftInfo(email: string) {
  const db = getDb();
  const gifts = await db.query.checkoutIntents.findMany({
    where: and(eq(schema.checkoutIntents.email, email), eq(schema.checkoutIntents.status, "gift")),
    orderBy: desc(schema.checkoutIntents.createdAt),
    columns: { id: true, planSlug: true, downloads: true },
  });
  const gift = gifts[0];
  if (!gift?.planSlug) return { code: null, intentId: null, downloaded: false };
  const plan = await db.query.plans.findFirst({ where: eq(schema.plans.slug, gift.planSlug), columns: { code: true } });
  return { code: plan?.code ?? null, intentId: gift.id, downloaded: gifts.some((g) => g.downloads > 0) };
}

/** Dernier achat payé du guide (lien de téléchargement et nombre de téléchargements). */
async function guideIntent(email: string) {
  return (
    (await getDb().query.checkoutIntents.findFirst({
      where: and(eq(schema.checkoutIntents.email, email), inArray(schema.checkoutIntents.ctaId, LEAD_CTA_IDS), eq(schema.checkoutIntents.status, "paid")),
      orderBy: desc(schema.checkoutIntents.createdAt),
      columns: { id: true, downloads: true },
    })) ?? null
  );
}

async function publishedPlanCount() {
  const [row] = await getDb()
    .select({ n: count() })
    .from(schema.plans)
    .where(eq(schema.plans.status, "published"));
  return row?.n ?? 0;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Dernier évènement Resend (delivered, bounced, complained…) du dernier email envoyé à cette adresse,
 * cadeau compris. null si inconnu (aucun email, clé absente, Resend injoignable) : l'envoi n'est alors pas bloqué.
 */
async function lastDeliveryEvent(email: string): Promise<string | null> {
  const key = getEnv().RESEND_API_KEY;
  if (!key) return null;
  const last = await getDb().query.emailLog.findFirst({
    where: and(eq(schema.emailLog.to, email), eq(schema.emailLog.status, "sent"), isNotNull(schema.emailLog.providerId)),
    orderBy: desc(schema.emailLog.createdAt),
    columns: { providerId: true },
  });
  if (!last?.providerId) return null;
  try {
    const response = await fetch(`https://api.resend.com/emails/${encodeURIComponent(last.providerId)}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!response.ok) return null;
    const data = (await response.json().catch(() => ({}))) as { last_event?: string };
    return data.last_event ?? null;
  } catch {
    return null;
  }
}

/** Après un envoi : étape suivante (au moins 12 h plus tard) ou nouvelle tentative dans 1 h. */
async function afterSend(
  p: { id: string; sequenceStartedAt: Date | null },
  step: number,
  delays: number[],
  ok: boolean,
  now: Date,
  result: { sent: number; failed: number; finished: number },
) {
  const db = getDb();
  if (ok) {
    const next = stepDueAt(p.sequenceStartedAt!, step + 1, delays);
    await db
      .update(schema.prospects)
      // Un envoi en retard ne déclenche pas le suivant aussitôt : au moins 12 h d'écart.
      .set({
        sequenceStep: step + 1,
        lastEmailAt: now,
        nextEmailAt: next ? new Date(Math.max(next.getTime(), now.getTime() + 12 * 3_600_000)) : null,
        updatedAt: now,
      })
      .where(eq(schema.prospects.id, p.id));
    result.sent++;
    if (!next) result.finished++;
  } else {
    // Nouvelle tentative dans 1 h, sans avancer dans la séquence.
    await db
      .update(schema.prospects)
      .set({ nextEmailAt: new Date(now.getTime() + 3_600_000), updatedAt: now })
      .where(eq(schema.prospects.id, p.id));
    result.failed++;
  }
}

/** Dernière offre tentée par ce prospect sur une fiche modèle (modèle et prix), pour personnaliser la relance. */
/** Plan et devis de l'étape 1 que la personne a tenté d'acheter (dernière intention « plan_etape1 »). */
async function etape1Info(email: string) {
  const db = getDb();
  const intent = await db.query.checkoutIntents.findFirst({
    where: and(eq(schema.checkoutIntents.email, email), eq(schema.checkoutIntents.ctaId, "plan_etape1"), isNotNull(schema.checkoutIntents.planSlug)),
    orderBy: desc(schema.checkoutIntents.createdAt),
    columns: { planSlug: true },
  });
  if (!intent?.planSlug) return null;
  return db.query.plans.findFirst({ where: eq(schema.plans.slug, intent.planSlug), columns: { slug: true, code: true, name: true, category: true } });
}

async function offreInfo(email: string) {
  const db = getDb();
  const intent = await db.query.checkoutIntents.findFirst({
    where: and(eq(schema.checkoutIntents.email, email), isNotNull(schema.checkoutIntents.offer), isNotNull(schema.checkoutIntents.planSlug)),
    orderBy: desc(schema.checkoutIntents.createdAt),
    columns: { offer: true, planSlug: true },
  });
  const offre = offreById(intent?.offer);
  if (!intent?.planSlug || !offre) return null;
  const plan = await db.query.plans.findFirst({ where: eq(schema.plans.slug, intent.planSlug), columns: { slug: true, code: true, name: true } });
  return plan ? { offreId: offre.id, price: offre.price, planSlug: plan.slug, planCode: plan.code, planName: plan.name } : null;
}

/**
 * Passage du cron (toutes les 15 min) : envoie les emails dus de la séquence.
 * Chaque prospect est « réclamé » avant l'envoi (pas de doublon si deux passages se chevauchent).
 */
export async function runProspectSequence(now = new Date()) {
  const settings = await getProspectSettings();
  const result = { sent: 0, failed: 0, converted: 0, unsubscribed: 0, bounced: 0, finished: 0, budgetLeft: 0 };
  if (!settings.enabled) return result;
  const db = getDb();

  // Quota Resend : au-delà, les emails dus attendent le prochain passage (aucun n'est perdu).
  const allowance = await automatedEmailAllowance(now);
  result.budgetLeft = allowance;
  if (allowance <= 0) return result;
  const due = await db.query.prospects.findMany({
    where: and(eq(schema.prospects.status, "open"), isNotNull(schema.prospects.nextEmailAt), lte(schema.prospects.nextEmailAt, now)),
    orderBy: asc(schema.prospects.nextEmailAt),
    limit: Math.min(settings.perRun, allowance),
  });
  if (due.length === 0) return result;

  const emails = due.map((p) => p.email);
  const [optedOut, planCount] = await Promise.all([optedOutEmails(emails, "prospects"), publishedPlanCount()]);
  const customers = new Set<string>();
  for (const p of due) if (await isCustomer(p.email, p.phone)) customers.add(p.email);
  const price = formatFcfa(cataloguePrice());

  for (const p of due) {
    if (customers.has(p.email)) {
      await db
        .update(schema.prospects)
        .set({ status: "converted", convertedAt: now, nextEmailAt: null, updatedAt: now })
        .where(eq(schema.prospects.id, p.id));
      result.converted++;
      continue;
    }
    if (optedOut.has(p.email)) {
      await db.update(schema.prospects).set({ status: "unsubscribed", nextEmailAt: null, updatedAt: now }).where(eq(schema.prospects.id, p.id));
      result.unsubscribed++;
      continue;
    }
    // Adresse qui a rejeté le dernier email (cadeau compris) ou l'a signalé comme spam : on arrête d'y écrire,
    // chaque rejet abîme la réputation de wooplans.com (emails classés en spam pour tout le monde).
    const delivery = await lastDeliveryEvent(p.email);
    await pause(250); // Limite de débit de Resend (lecture + envoi).
    if (deliveryStopsSequence(delivery)) {
      await db
        .update(schema.prospects)
        .set({
          status: "bounced",
          nextEmailAt: null,
          notes: `${p.notes ? `${p.notes}\n` : ""}${now.toISOString().slice(0, 10)} : séquence arrêtée, email ${delivery === "complained" ? "signalé comme spam" : "rejeté (adresse invalide)"}.`,
          updatedAt: now,
        })
        .where(eq(schema.prospects.id, p.id));
      result.bounced++;
      continue;
    }
    const step = p.sequenceStep;
    const delays = delaysFor(p.sequenceKind, settings);
    const total = delays.length;
    if (step >= total || !p.sequenceStartedAt) {
      await db.update(schema.prospects).set({ nextEmailAt: null, updatedAt: now }).where(eq(schema.prospects.id, p.id));
      result.finished++;
      continue;
    }
    const claimed = await db
      .update(schema.prospects)
      .set({ nextEmailAt: null, updatedAt: now })
      .where(and(eq(schema.prospects.id, p.id), eq(schema.prospects.nextEmailAt, p.nextEmailAt!)))
      .returning({ id: schema.prospects.id });
    if (claimed.length === 0) continue;

    // Séquence « etape1 » : relance du plan et devis à 19 000 de la fiche en 2 étapes.
    if (p.sequenceKind === "etape1") {
      // Acheteur sans email (adresse de repli, boîte de WOOPLANS) : aucun email, la relance se fait sur WhatsApp.
      if (isFallbackEmail(p.email)) {
        result.finished++;
        continue;
      }
      const plan = await etape1Info(p.email);
      // Bonus de la fiche (5 plans et devis offerts aujourd'hui) : au cœur des 2 emails (décision de Tao du 2 déc. 2026).
      const bonus = plan ? etape1Bonus(plan.category, plan.code) : null;
      const bonusPlans = bonus ? await getPublicPlansByCodes(bonus.codes).catch(() => []) : [];
      const params = new URLSearchParams({ achat: "1", utm_source: "email", utm_medium: "relance", utm_campaign: `etape1_${step + 1}` });
      const mail = etape1RelanceEmail({
        kind: etape1KindForStep(step),
        name: p.name,
        failed: p.lastEvent === "failed",
        plan: plan ? { code: plan.code, name: plan.name } : null,
        price: etape1Price(),
        anchorPrice: etape1AnchorPrice(),
        bonus: bonus
          ? {
              count: bonus.count,
              label: bonus.label,
              value: bonus.value,
              plans: bonusPlans.map((m) => ({
                code: m.code,
                bedrooms: m.bedrooms,
                surface: m.surfaceTotal,
                image: m.coverImage ? (m.coverImage.startsWith("http") ? m.coverImage : siteUrl(m.coverImage)) : null,
              })),
            }
          : null,
        checkoutUrl: siteUrl(`${plan ? `/catalogue/${plan.slug}` : "/catalogue"}?${params.toString()}`),
        whatsappUrl: whatsappLink(
          p.lastEvent === "failed"
            ? `Bonjour WOOPLANS, mon paiement du plan et devis${plan ? ` du modèle ${plan.code}` : ""} n'a pas abouti, pouvez-vous m'aider ?`
            : `Bonjour WOOPLANS, j'ai une question sur le plan et devis${plan ? ` du modèle ${plan.code}` : ""}.`,
          getEnv().WHATSAPP_NUMBER || undefined,
        ),
        unsubscribe: await unsubscribeUrl(p.email, "prospects"),
      });
      const sentEtape1 = await sendEmail({ to: p.email, ...mail, template: `etape1_${step + 1}`, headers: await unsubscribeHeaders(p.email, "prospects") });
      await afterSend(p, step, delays, sentEtape1.ok, now, result);
      await pause(400);
      continue;
    }

    // Séquence « offre » : email du modèle et du prix de l'offre que la personne a tenté d'acheter.
    if (p.sequenceKind === "offre") {
      const info = await offreInfo(p.email);
      // Réduction du dernier email : offres 39k et 29k seulement (src/config/offres.json « relance.offres »).
      const r = info ? relanceDiscount(info.offreId) : null;
      const last = offreKindForStep(step) === "last";
      const discount = last && r && info ? r : null;
      const unsubscribe = await unsubscribeUrl(p.email, "prospects");
      const params = new URLSearchParams({
        ...(info ? { offre: info.offreId } : {}),
        achat: "1",
        utm_source: "email",
        utm_medium: "relance",
        utm_campaign: `offre_${step + 1}`,
        ...(discount ? { remise: discount.code } : {}),
      });
      const mail = offreRelanceEmail({
        kind: offreKindForStep(step),
        name: p.name,
        failed: p.lastEvent === "failed",
        plan: info ? { code: info.planCode, name: info.planName } : null,
        price: info?.price ?? null,
        checkoutUrl: siteUrl(`${info ? `/catalogue/${info.planSlug}` : "/catalogue"}?${params.toString()}`),
        whatsappUrl: whatsappLink(
          p.lastEvent === "failed"
            ? `Bonjour WOOPLANS, mon paiement du plan et devis${info ? ` du modèle ${info.planCode}` : ""} n'a pas abouti, pouvez-vous m'aider ?`
            : `Bonjour WOOPLANS, j'ai une question sur le plan et devis${info ? ` du modèle ${info.planCode}` : ""}.`,
          getEnv().WHATSAPP_NUMBER || undefined,
        ),
        planCount,
        discount: discount && info ? { code: discount.code, amount: discount.discount, newPrice: discountedOffrePrice(info.price, discount.discount) } : null,
        unsubscribe,
      });
      const sentOffre = await sendEmail({ to: p.email, ...mail, template: `offre_${step + 1}`, headers: await unsubscribeHeaders(p.email, "prospects") });
      await afterSend(p, step, delays, sentOffre.ok, now, result);
      await pause(400);
      continue;
    }

    // Séquence « guide_relance » : paiement du guide abandonné ou échoué (2 emails).
    if (p.sequenceKind === "guide_relance") {
      const unsubscribe = await unsubscribeUrl(p.email, "prospects");
      const mail = guideRelanceEmail({
        kind: guideRelanceKindForStep(step),
        name: p.name,
        failed: p.lastEvent === "failed",
        checkoutUrl: siteUrl(`${GUIDE_PATH}?utm_source=email&utm_medium=relance&utm_campaign=guide_relance_${step + 1}`),
        whatsappUrl: whatsappLink("Bonjour Tao, je n'arrive pas à payer le Guide des maisons, pouvez-vous m'aider ?", getEnv().WHATSAPP_NUMBER || undefined),
        price: formatFcfa(GUIDE.price),
        unsubscribe,
      });
      const sentRelance = await sendEmail({ to: p.email, ...mail, template: `guide_relance_${step + 1}`, headers: await unsubscribeHeaders(p.email, "prospects") });
      await afterSend(p, step, delays, sentRelance.ok, now, result);
      await pause(400);
      continue;
    }

    // Séquence « extrait » : acheteur de l'extrait, phase de conversion (J1, J2) puis formulaire (J10).
    // Lien personnel /r/<fiche>.email : reconnaît la personne sur la page (son prix réservé et son compte à rebours).
    if (p.sequenceKind === "extrait") {
      const kind = extraitKindForStep(step);
      // Offre de bienvenue (extrait à 4 900, test du 17 déc. 2026) : 9 900 FCFA pendant 72 h, à la place de la promo flash.
      const upsellUntil = await upsellUntilForEmail(p.email, now).catch(() => null);
      const until = upsellUntil ?? (p.sequenceStartedAt ? reservedUntil(p.sequenceStartedAt, p.offerReopenUntil, FLASH_DAY) : null);
      // Promo flash (Tao, 8 déc. 2026 ; J2 depuis le 10 déc.) : un seul jour ; « active » seulement pendant ce jour (ou une réouverture).
      const open = Boolean(upsellUntil) || Boolean(p.sequenceStartedAt && reservedOpen(p.sequenceStartedAt, p.offerReopenUntil, FLASH_DAY, now));
      const active = open && until && until.getTime() > now.getTime() ? until : null;
      // Plus de rappel d'offre hors promo flash : avant elle, on attend l'email de la promo (J2) ; après, le formulaire « Mon projet ».
      if (kind === "rappel" || (!active && kind === "dernier")) {
        const target = until && until.getTime() > now.getTime() ? EXTRAIT_FLASH_STEP : EXTRAIT_PROJECT_STEP;
        const next = target > step ? stepDueAt(p.sequenceStartedAt!, target, delays) : null;
        if (target > step) {
          await db
            .update(schema.prospects)
            .set({ sequenceStep: target, nextEmailAt: next ? new Date(Math.max(next.getTime(), now.getTime())) : null, updatedAt: now })
            .where(eq(schema.prospects.id, p.id));
          continue;
        }
        // Email de la promo flash arrivé avant son jour (décalage d'horaire) : on le repousse au début de la promo.
        if (p.sequenceStartedAt && until) {
          const start = reservedStart(p.sequenceStartedAt, FLASH_DAY);
          await db
            .update(schema.prospects)
            .set({ nextEmailAt: new Date(Math.max(start.getTime(), now.getTime() + 3_600_000)), updatedAt: now })
            .where(eq(schema.prospects.id, p.id));
          continue;
        }
      }
      const lead = await guideIntent(p.email);
      const unsubscribe = await unsubscribeUrl(p.email, "prospects");
      const label = active ? deadlineLabel(active) : null;
      const mail = extraitSequenceEmail({
        kind,
        name: p.name,
        downloaded: (lead?.downloads ?? 0) > 0,
        downloadUrl: lead ? siteUrl(`/api/guide/${lead.id}`) : null,
        catalogueUrl: siteUrl(`/r/${p.id}.email`),
        publicPrice: price,
        reservedPrice: formatFcfa(upsellUntil && catalogueConfig.upsell ? catalogueConfig.upsell.price : catalogueReservedPrice()),
        strikePrice: formatFcfa(upsellUntil ? cataloguePrice() : catalogueStrikePrice()),
        priceRises: upsellUntil ? true : catalogueReservedIsDiscount(),
        until: label,
        ends: active && label ? endsText(active, label, now) : undefined,
        upsell: Boolean(upsellUntil),
        models: planCount,
        extraitModels: EXTRAIT_MODELS,
        projectUrl: siteUrl(`/mon-projet/${p.id}?utm_source=email&utm_medium=sequence&utm_campaign=extrait_projet`),
        unsubscribe,
      });
      const sentExtrait = await sendEmail({ to: p.email, ...mail, template: `extrait_${kind}`, headers: await unsubscribeHeaders(p.email, "prospects") });
      await afterSend(p, step, delays, sentExtrait.ok, now, result);
      await pause(400);
      continue;
    }

    // Séquence « guide » : acheteur du Guide des maisons, jusqu'au Catalogue Premium au prix plein.
    if (p.sequenceKind === "guide") {
      const guide = await guideIntent(p.email);
      const unsubscribe = await unsubscribeUrl(p.email, "prospects");
      const utm = (medium: string) => `utm_source=email&utm_medium=${medium}&utm_campaign=guide_${step + 1}`;
      const mail = guideSequenceEmail({
        kind: guideKindForStep(step),
        name: p.name,
        downloaded: (guide?.downloads ?? 0) > 0,
        downloadUrl: guide ? siteUrl(`/api/guide/${guide.id}`) : null,
        catalogueUrl: siteUrl(`/catalogue-premium?${utm("guide")}`),
        customPlansUrl: siteUrl(`/plans-personnalises?${utm("guide")}`),
        whatsappUrl: whatsappLink(
          "Bonjour Tao, j'ai le Guide WooPlans des maisons. J'ai un terrain et je veux démarrer mon projet.",
          getEnv().WHATSAPP_NUMBER || undefined,
        ),
        price,
        announcedModels: GUIDE.announcedModels,
        unsubscribe,
      });
      const sentGuide = await sendEmail({ to: p.email, ...mail, template: `guide_${step + 1}`, headers: await unsubscribeHeaders(p.email, "prospects") });
      await afterSend(p, step, delays, sentGuide.ok, now, result);
      await pause(400);
      continue;
    }

    const welcome = p.sequenceKind === "bienvenue";
    const gift = welcome ? await giftInfo(p.email) : null;
    // Premier email de bienvenue : quelqu'un qui n'a jamais ouvert son plan et devis reçoit un rappel avec le lien,
    // à la place du guide de lecture (même nombre d'emails, donc aucun quota de plus).
    const reminder = welcome && step === 0 && gift !== null && !gift.downloaded && gift.intentId !== null && gift.code !== null;
    const kind = emailKindForStep(step, total, Boolean(settings.discountCode));
    const withDiscount = welcome ? step === total - 1 && settings.discountCode : (kind === "offer" || kind === "last") && settings.discountCode;
    const unsubscribe = await unsubscribeUrl(p.email, "prospects");
    const mail = reminder
      ? giftReminderEmail({ name: p.name, planCode: gift!.code!, downloadUrl: siteUrl(`/api/plan-devis/${gift!.intentId}`), unsubscribe })
      : welcome
      ? welcomeEmail({
          kind: welcomeKindForStep(step),
          name: p.name,
          planCode: gift!.code,
          checkoutUrl: siteUrl(`/catalogue-premium?utm_source=email&utm_medium=bienvenue&utm_campaign=bienvenue_${step + 1}`),
          price,
          planCount,
          discountCode: withDiscount ? settings.discountCode : undefined,
          discountLabel: withDiscount ? settings.discountLabel : undefined,
          unsubscribe,
        })
      : prospectEmail({
          kind,
          name: p.name,
          lastEvent: p.lastEvent === "gift" || p.lastEvent === "guide" ? "started" : p.lastEvent,
          checkoutUrl: siteUrl(`/catalogue-premium?utm_source=email&utm_medium=relance&utm_campaign=prospect_${step + 1}`),
          whatsappUrl: whatsappLink(
            p.lastEvent === "failed"
              ? "Bonjour WOOPLANS, mon paiement du Catalogue Premium n'a pas abouti, pouvez-vous m'aider ?"
              : "Bonjour WOOPLANS, j'ai une question sur le Catalogue Premium.",
            getEnv().WHATSAPP_NUMBER || undefined,
          ),
          price,
          planCount,
          discountCode: withDiscount ? settings.discountCode : undefined,
          discountLabel: withDiscount ? settings.discountLabel : undefined,
          unsubscribe,
      });
    const sent = await sendEmail({
      to: p.email,
      ...mail,
      template: reminder ? "bienvenue_1_rappel" : welcome ? `bienvenue_${step + 1}` : `prospect_${step + 1}`,
      headers: await unsubscribeHeaders(p.email, "prospects"),
    });

    await afterSend(p, step, delays, sent.ok, now, result);
    await pause(400); // Reste sous la limite de débit de Resend.
  }
  return result;
}

/**
 * Emails laissés sur le site (formulaire avant paiement) sans paiement ni notification Chariow :
 * ils rejoignent les prospects 2 h après, avec la séquence.
 */
export async function enrollStaleIntents(now = new Date()) {
  const db = getDb();
  const intents = await db.query.checkoutIntents.findMany({
    where: and(
      eq(schema.checkoutIntents.status, "started"),
      isNotNull(schema.checkoutIntents.email),
      isNull(schema.checkoutIntents.saleId),
      lte(schema.checkoutIntents.createdAt, new Date(now.getTime() - 2 * 3_600_000)),
      gte(schema.checkoutIntents.createdAt, new Date(now.getTime() - 3 * 24 * 3_600_000)),
    ),
    orderBy: desc(schema.checkoutIntents.createdAt),
    limit: 50,
  });
  let enrolled = 0;
  for (const intent of intents) {
    const email = normalizeEmail(intent.email!);
    const known = await db.query.prospects.findFirst({ where: eq(schema.prospects.email, email), columns: { id: true } });
    if (!known) {
      const visitor = intent.visitorId ? await db.query.visitors.findFirst({ where: eq(schema.visitors.id, intent.visitorId) }) : null;
      const outcome = await recordProspectEvent({
        email,
        event: "started",
        occurredAt: intent.createdAt,
        source: "site",
        utmSource: visitor?.utmSource ?? null,
        utmCampaign: visitor?.utmCampaign ?? null,
        startSequence: true,
        ...(intent.offer ? { kind: "offre" as const } : intent.ctaId === "plan_etape1" ? { kind: "etape1" as const } : {}),
      });
      if (outcome === "created") enrolled++;
    }
    await db.update(schema.checkoutIntents).set({ status: "abandoned", updatedAt: now }).where(eq(schema.checkoutIntents.id, intent.id));
  }
  return enrolled;
}

type ApiSale = {
  id: string;
  status: string;
  amount?: { value?: number } | null;
  product?: { id?: string } | null;
  customer?: { email?: string; name?: string; phone?: ChariowPhone; country?: string | { code?: string } | null } | null;
  created_at?: string;
  abandoned_at?: string | null;
  failed_at?: string | null;
};

/** Importe l'historique Chariow des paiements abandonnés / échoués (sans envoyer d'email). */
export async function importChariowProspects(maxPages = 10) {
  const apiKey = getEnv().CHARIOW_API_KEY;
  if (!apiKey) throw new Error("CHARIOW_API_KEY manquant");
  const products = catalogueProductIds();
  let scanned = 0;
  let added = 0;
  let customers = 0;
  for (const status of ["abandoned", "failed"] as const) {
    let cursor: string | null = null;
    for (let page = 0; page < maxPages; page++) {
      const url = new URL("https://api.chariow.com/v1/sales");
      url.searchParams.set("status", status);
      url.searchParams.set("per_page", "100");
      if (cursor) url.searchParams.set("cursor", cursor);
      const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
      if (!res.ok) throw new Error(`Chariow API ${res.status}`);
      const body = (await res.json()) as { data?: ApiSale[]; pagination?: { next_cursor?: string | null; has_more?: boolean } };
      scanned += body.data?.length ?? 0;
      for (const s of body.data ?? []) {
        if (!s.customer?.email || !s.product?.id || !products.has(s.product.id)) continue;
        const country = (typeof s.customer.country === "string" ? s.customer.country : s.customer.country?.code) || phoneCountry(s.customer.phone);
        const outcome = await recordProspectEvent({
          email: s.customer.email,
          name: s.customer.name ?? null,
          phone: normalizePhone(s.customer.phone),
          country: country ?? null,
          event: status,
          occurredAt: new Date(s.abandoned_at || s.failed_at || s.created_at || Date.now()),
          saleId: s.id,
          amount: Math.round(Number(s.amount?.value ?? 0)) || null,
          source: "chariow_import",
          startSequence: false,
        });
        if (outcome === "created") added++;
        if (outcome === "customer") customers++;
      }
      cursor = body.pagination?.next_cursor ?? null;
      if (!cursor || body.pagination?.has_more === false) break;
    }
  }
  // Filet de sécurité : un prospect importé qui a payé plus tard (autre tentative) passe en « converti ».
  const reconciled = await reconcileProspects();
  return { scanned, added, customers, reconciled };
}

/** Lance la séquence pour les prospects importés récents qui n'en ont jamais reçu (depuis l'admin). */
export async function startSequenceForRecent(days: number) {
  const now = new Date();
  const rows = await getDb()
    .update(schema.prospects)
    .set({ sequenceStep: 0, sequenceStartedAt: now, nextEmailAt: now, updatedAt: now })
    .where(
      and(
        eq(schema.prospects.status, "open"),
        isNull(schema.prospects.sequenceStartedAt),
        gte(schema.prospects.lastEventAt, new Date(now.getTime() - days * 24 * 3_600_000)),
      ),
    )
    .returning({ id: schema.prospects.id });
  return rows.length;
}
