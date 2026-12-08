import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch() * 1000)`;
const createdAt = () => integer("created_at", { mode: "timestamp_ms" }).notNull().default(now);
const updatedAt = () => integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now);

export type PlanRoom = { name: string; area: number; level?: string };
export type EstimateLot = { label: string; amount: number };

/* ─────────────────────────── Catalogue ─────────────────────────── */

export const plans = sqliteTable(
  "plans",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    /** Référence commerciale, ex. "V3-037" */
    code: text("code").notNull(),
    name: text("name").notNull(),
    category: text("category", { enum: ["villa", "duplex", "immeuble", "autre"] }).notNull(),
    status: text("status", { enum: ["draft", "published", "archived"] }).notNull().default("draft"),

    /* Public */
    summary: text("summary").notNull().default(""),
    description: text("description").notNull().default(""),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    bedrooms: integer("bedrooms").notNull().default(0),
    bathrooms: integer("bathrooms").notNull().default(0),
    levels: integer("levels").notNull().default(1),
    /** Surface totale habitable (m²) */
    surfaceTotal: integer("surface_total").notNull().default(0),
    /** Emprise au sol (m²) */
    footprint: integer("footprint"),
    /** Dimensions principales du bâtiment (m) */
    buildingWidth: real("building_width"),
    buildingDepth: real("building_depth"),
    /** Terrain minimum conseillé (m²) et dimensions (m) */
    landArea: integer("land_area"),
    landWidth: real("land_width"),
    landDepth: real("land_depth"),
    /** Budget de construction indicatif (FCFA) */
    budgetMin: integer("budget_min"),
    budgetMax: integer("budget_max"),
    /** Standing : coefficient appliqué au devis (réglages admin) ; « standard » par défaut */
    standing: text("standing", { enum: ["bas", "standard", "eleve"] }).notNull().default("standard"),
    coverImage: text("cover_image").notNull().default(""),
    renders: text("renders", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),

    /* Premium (jamais exposé côté public) */
    rooms: text("rooms", { mode: "json" }).$type<PlanRoom[]>().notNull().default(sql`'[]'`),
    floorPlans: text("floor_plans", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    estimateTotal: integer("estimate_total"),
    estimateLots: text("estimate_lots", { mode: "json" }).$type<EstimateLot[]>().notNull().default(sql`'[]'`),
    costAssumptions: text("cost_assumptions").notNull().default(""),
    strengths: text("strengths", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    watchouts: text("watchouts", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    premiumNotes: text("premium_notes").notNull().default(""),

    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("plans_slug_idx").on(t.slug),
    uniqueIndex("plans_code_idx").on(t.code),
    index("plans_status_idx").on(t.status),
    index("plans_category_idx").on(t.category),
  ],
);

/** Registre des fichiers R2 : la visibilité est contrôlée côté serveur. */
/**
 * render_original : rendu d'origine (privé, haute résolution) ; render : version du site, tirée de l'original
 * (allégée, filigranée, publique) ; floor_plan : distribution cotée ; document : PDF du modèle ; video : visite guidée.
 */
export const MEDIA_KINDS = ["render_original", "render", "floor_plan", "document", "video"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const media = sqliteTable(
  "media",
  {
    key: text("key").primaryKey(),
    visibility: text("visibility", { enum: ["public", "private"] }).notNull(),
    contentType: text("content_type").notNull().default("application/octet-stream"),
    size: integer("size").notNull().default(0),
    label: text("label"),
    /** Modèle auquel le fichier appartient (fichiers envoyés depuis 10/2026). */
    planId: text("plan_id"),
    /** Rôle du fichier pour ce modèle (null : fichiers plus anciens). */
    kind: text("kind", { enum: MEDIA_KINDS }),
    /** Version du site : clé de l'original dont elle est tirée. */
    sourceKey: text("source_key"),
    /** Fichier retiré du modèle : supprimé de R2 par la tâche quotidienne après cette date. */
    deleteAfter: integer("delete_after", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("media_visibility_idx").on(t.visibility), index("media_plan_idx").on(t.planId), index("media_delete_after_idx").on(t.deleteAfter)],
);

/* ─────────────────────────── Membres Premium ─────────────────────────── */

export const members = sqliteTable(
  "members",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull().default(""),
    phone: text("phone"),
    country: text("country"),
    status: text("status", { enum: ["active", "revoked"] }).notNull().default("active"),
    /** SHA-256(pepper + code) */
    codeHash: text("code_hash").notNull(),
    /** Incrémenté à chaque révocation / nouveau code : invalide les sessions ouvertes. */
    sessionVersion: integer("session_version").notNull().default(1),
    source: text("source", { enum: ["chariow", "wajub", "legacy_import", "manual"] }).notNull(),
    chariowCustomerId: text("chariow_customer_id"),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    revokedReason: text("revoked_reason"),
    lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
    /** Demande de témoignage envoyée par WhatsApp depuis l'admin : dernière date et nombre de demandes. */
    testimonialAskedAt: integer("testimonial_asked_at", { mode: "timestamp_ms" }),
    testimonialAskCount: integer("testimonial_ask_count").notNull().default(0),
    /** Avis reçu (marqué depuis l'admin) : arrête les demandes par email. */
    testimonialReceivedAt: integer("testimonial_received_at", { mode: "timestamp_ms" }),
    /** Séquence après l'achat (demande d'avis puis rappels espacés) : emails envoyés et prochain envoi (null = aucun). */
    afterSaleStep: integer("after_sale_step").notNull().default(0),
    afterSaleNextAt: integer("after_sale_next_at", { mode: "timestamp_ms" }),
    /** Relances WhatsApp Premium → plans complets (23 nov. 2026) : messages envoyés (0 à 3) et date du dernier. */
    premiumWaStep: integer("premium_wa_step").notNull().default(0),
    premiumWaLastAt: integer("premium_wa_last_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("members_email_idx").on(t.email),
    index("members_status_idx").on(t.status),
    index("members_after_sale_idx").on(t.afterSaleNextAt),
  ],
);

export const favorites = sqliteTable(
  "favorites",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.planId] })],
);

/** Fiches PDF téléchargées : quota par membre et traçabilité des exemplaires (identifiant W-…). */
export const pdfDownloads = sqliteTable(
  "pdf_downloads",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    planSlug: text("plan_slug").notNull(),
    planCode: text("plan_code").notNull(),
    /** Identifiant imprimé sur l'exemplaire, pour retrouver le compte d'origine d'une copie. */
    markId: text("mark_id").notNull(),
    ip: text("ip"),
    country: text("country"),
    createdAt: createdAt(),
  },
  (t) => [index("pdf_downloads_member_idx").on(t.memberId, t.createdAt), index("pdf_downloads_mark_idx").on(t.markId)],
);

/* ─────────────────────────── Tunnel & ventes ─────────────────────────── */

export const visitors = sqliteTable(
  "visitors",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    landingPath: text("landing_path").notNull(),
    referrer: text("referrer"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    fbclid: integer("fbclid", { mode: "boolean" }).notNull().default(false),
    country: text("country"),
    device: text("device"),
    createdAt: createdAt(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().default(now),
  },
  (t) => [index("visitors_created_idx").on(t.createdAt), index("visitors_source_idx").on(t.source)],
);

export const FUNNEL_EVENTS = [
  "page_view",
  "plan_view",
  "cta_click",
  "sales_page_view",
  "checkout_start",
  "purchase",
  "whatsapp_click",
  "custom_plan_request",
  "widget_ready",
] as const;

export const events = sqliteTable(
  "events",
  {
    id: text("id").primaryKey(),
    visitorId: text("visitor_id").notNull(),
    type: text("type").notNull(),
    path: text("path").notNull(),
    ctaId: text("cta_id"),
    planSlug: text("plan_slug"),
    createdAt: createdAt(),
  },
  (t) => [
    index("events_visitor_idx").on(t.visitorId),
    index("events_type_created_idx").on(t.type, t.createdAt),
  ],
);

/** Une intention d'achat : relie le visiteur (UTM) au paiement Chariow. */
export const checkoutIntents = sqliteTable(
  "checkout_intents",
  {
    id: text("id").primaryKey(),
    visitorId: text("visitor_id"),
    email: text("email"),
    ctaId: text("cta_id"),
    /** Achat du plan et devis d'un seul modèle (slug du modèle) ; null pour le Catalogue Premium. */
    planSlug: text("plan_slug"),
    /**
     * Offre « plan et devis + Catalogue Premium offert » (src/config/offres.json : 39k, 29k, 19k) ; null pour le
     * plan et devis seul ou le Catalogue Premium seul. Le modèle (planSlug) est alors ajouté aux fiches du membre.
     */
    offer: text("offer"),
    /** Téléchargements du plan et devis (lien personnel = identifiant de l'intention), plafonnés. */
    downloads: integer("downloads").notNull().default(0),
    /** gift = plan et devis offert (formulaire « Recevez gratuitement ») : téléchargeable comme un achat payé. */
    status: text("status", { enum: ["started", "paid", "failed", "abandoned", "gift"] }).notNull().default("started"),
    saleId: text("sale_id"),
    /** Code en clair, conservé quelques heures pour l'affichage sur /merci puis effacé. */
    revealCode: text("reveal_code"),
    revealUntil: integer("reveal_until", { mode: "timestamp_ms" }),
    /**
     * API de conversion Meta : contexte du navigateur au début du paiement (IP, user-agent, cookies _fbp / _fbc),
     * en JSON, pour l'achat confirmé plus tard par notification. Null si la mesure n'est pas autorisée.
     */
    metaContext: text("meta_context"),
    /** Guide des maisons : « Comment nous avez-vous connu ? » (src/lib/guide-rules.ts, HEARD_FROM_OPTIONS). */
    heardFrom: text("heard_from"),
    /** Guide des maisons : réponses aux 3 questions de la page de remerciement (JSON : terrain, start, budget). */
    qualification: text("qualification"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("intents_email_idx").on(t.email), index("intents_created_idx").on(t.createdAt)],
);

/** Ventes du catalogue (Chariow). */
export const sales = sqliteTable(
  "sales",
  {
    id: text("id").primaryKey(),
    chariowSaleId: text("chariow_sale_id").notNull(),
    productId: text("product_id").notNull(),
    productName: text("product_name").notNull(),
    status: text("status", { enum: ["completed", "abandoned", "failed", "refunded"] }).notNull(),
    amount: integer("amount").notNull().default(0),
    currency: text("currency").notNull().default("XAF"),
    email: text("email"),
    name: text("name"),
    phone: text("phone"),
    country: text("country"),
    memberId: text("member_id"),
    intentId: text("intent_id"),
    visitorId: text("visitor_id"),
    utmSource: text("utm_source"),
    utmCampaign: text("utm_campaign"),
    source: text("source"),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull().default(now),
    /** Fiche prospect (acheteur de l'extrait ou du guide) reconnue au paiement : lien personnel, email ou téléphone. */
    prospectId: text("prospect_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("sales_chariow_idx").on(t.chariowSaleId),
    index("sales_status_idx").on(t.status, t.occurredAt),
    index("sales_email_idx").on(t.email),
  ],
);

/** Journal des notifications Chariow (déduplication sur x-pulse-delivery-id). */
export const webhookDeliveries = sqliteTable("webhook_deliveries", {
  deliveryId: text("delivery_id").primaryKey(),
  event: text("event").notNull(),
  saleId: text("sale_id"),
  outcome: text("outcome").notNull(),
  receivedAt: createdAt(),
});

/* ─────────────────────────── CRM prospects du catalogue ─────────────────────────── */

/** bounced = adresse qui rejette nos emails (ou signalement en spam) : plus aucun email automatique. */
export const PROSPECT_STATUSES = ["open", "converted", "unsubscribed", "lost", "bounced"] as const;
/** Pipeline des acheteurs du guide : séquence WhatsApp en cours, puis chaud / tiède / froid, client, projet, désinscrit. */
export const PIPELINE_STAGES = ["sequence", "chaud", "tiede", "froid", "client", "projet", "desinscrit"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

/**
 * Personnes qui ont commencé l'achat du Catalogue Premium sans le payer (paiement abandonné ou échoué,
 * ou email laissé sur le site). Une ligne par email ; passe à « converted » dès qu'un paiement arrive.
 */
export const prospects = sqliteTable(
  "prospects",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name"),
    phone: text("phone"),
    country: text("country"),
    status: text("status", { enum: PROSPECT_STATUSES }).notNull().default("open"),
    /** Dernier évènement connu : paiement abandonné, échoué, ou email laissé sur le site. */
    lastEvent: text("last_event", { enum: ["abandoned", "failed", "started", "gift", "guide"] }).notNull(),
    lastEventAt: integer("last_event_at", { mode: "timestamp_ms" }).notNull(),
    lastSaleId: text("last_sale_id"),
    amount: integer("amount"),
    source: text("source", { enum: ["webhook", "chariow_import", "site", "gift", "guide"] }).notNull(),
    utmSource: text("utm_source"),
    utmCampaign: text("utm_campaign"),
    /** guide = acheteur du Guide des maisons (1 900 FCFA), jusqu'à la proposition du catalogue. */
    /** relance = paiement abandonné ou échoué ; bienvenue = plan et devis offert, jusqu'à la proposition du catalogue. */
    sequenceKind: text("sequence_kind", { enum: ["relance", "bienvenue", "offre", "guide", "guide_relance", "extrait", "etape1"] }).notNull().default("relance"),
    /** Séquence de relance : nombre d'emails déjà envoyés, début et prochain envoi (null = arrêtée). */
    sequenceStep: integer("sequence_step").notNull().default(0),
    sequenceStartedAt: integer("sequence_started_at", { mode: "timestamp_ms" }),
    nextEmailAt: integer("next_email_at", { mode: "timestamp_ms" }),
    lastEmailAt: integer("last_email_at", { mode: "timestamp_ms" }),
    /** Dernier message WhatsApp de relance marqué « envoyé » à la main depuis l'admin. */
    whatsappSentAt: integer("whatsapp_sent_at", { mode: "timestamp_ms" }),
    convertedAt: integer("converted_at", { mode: "timestamp_ms" }),
    notes: text("notes").notNull().default(""),
    /**
     * Séquence WhatsApp du guide (Genuka, 17 nov. 2026) : 3 messages modèles (livraison J0, vidéo du catalogue J1,
     * témoignage + prix J3), puis classement automatique dans le pipeline à J4.
     */
    waStep: integer("wa_step").notNull().default(0),
    waNextAt: integer("wa_next_at", { mode: "timestamp_ms" }),
    waLastSentAt: integer("wa_last_sent_at", { mode: "timestamp_ms" }),
    waReadAt: integer("wa_read_at", { mode: "timestamp_ms" }),
    waClickedAt: integer("wa_clicked_at", { mode: "timestamp_ms" }),
    waRepliedAt: integer("wa_replied_at", { mode: "timestamp_ms" }),
    waOptOutAt: integer("wa_opt_out_at", { mode: "timestamp_ms" }),
    /** Étape du pipeline (CRM des acheteurs du guide), modifiable à la main depuis l'admin. */
    pipelineStage: text("pipeline_stage", { enum: PIPELINE_STAGES }),
    pipelineUpdatedAt: integer("pipeline_updated_at", { mode: "timestamp_ms" }),
    /** Dernière campagne WhatsApp reçue (clé de src/config/wa-campaigns.json) et sa date : jamais deux fois la même. */
    waCampaign: text("wa_campaign"),
    waCampaignAt: integer("wa_campaign_at", { mode: "timestamp_ms" }),
    /** Formulaire « Mon projet » (lien personnel /mon-projet/<id>) : réponses en JSON (terrain, start, budget, type). */
    projectAnswers: text("project_answers"),
    projectAnsweredAt: integer("project_answered_at", { mode: "timestamp_ms" }),
    /** Première ouverture du formulaire (signal d'intérêt même sans réponse). */
    projectOpenedAt: integer("project_opened_at", { mode: "timestamp_ms" }),
    /** Lien du formulaire envoyé sur WhatsApp (relance manuelle J10). */
    projectSentAt: integer("project_sent_at", { mode: "timestamp_ms" }),
    /** Numéro de la fiche sans WhatsApp (signalé par Tao) : plus de relance WhatsApp, les emails continuent. */
    waInvalidAt: integer("wa_invalid_at", { mode: "timestamp_ms" }),
    /** « Rouvrir l'offre 24 h » (admin) : prix réservé du catalogue valable jusqu'à cette date, même après J7. */
    offerReopenUntil: integer("offer_reopen_until", { mode: "timestamp_ms" }),
    /**
     * Qualification par l'IA (DeepSeek) d'après la conversation WhatsApp (23 nov. 2026) : étape (chaud, tiède, froid,
     * client probable, perdu), score 0-100, résumé, prochaine action conseillée à Tao. last_inbound_at : dernier message reçu.
     */
    aiStage: text("ai_stage"),
    aiScore: integer("ai_score"),
    aiSummary: text("ai_summary"),
    aiNextAction: text("ai_next_action"),
    aiUpdatedAt: integer("ai_updated_at", { mode: "timestamp_ms" }),
    lastInboundAt: integer("last_inbound_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("prospects_email_idx").on(t.email),
    index("prospects_wa_next_idx").on(t.waNextAt),
    index("prospects_pipeline_idx").on(t.pipelineStage),
    index("prospects_status_idx").on(t.status, t.lastEventAt),
    index("prospects_next_email_idx").on(t.nextEmailAt),
  ],
);

/** Désinscriptions des emails automatiques (relances prospects, actualités membres). */
export const EMAIL_OPTOUT_SCOPES = ["prospects", "members", "clients"] as const;
export type EmailOptoutScope = (typeof EMAIL_OPTOUT_SCOPES)[number];

export const emailOptouts = sqliteTable(
  "email_optouts",
  {
    email: text("email").notNull(),
    scope: text("scope", { enum: EMAIL_OPTOUT_SCOPES }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.email, t.scope] })],
);

/* ─────────────────────────── CRM plans complets ─────────────────────────── */

/**
 * Colonnes du CRM : d'abord le niveau d'engagement du prospect (froid → brûlant, décision de Tao du 8 déc. 2026,
 * à la place de « Demande » et « Qualification »), puis le devis et la commande.
 */
export const LEAD_STAGES = [
  "froid",
  "tiede",
  "chaud",
  "brulant",
  "devis",
  "commande",
  "production",
  "livraison",
  "termine",
  "perdu",
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const leads = sqliteTable(
  "leads",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    country: text("country"),
    city: text("city"),
    memberId: text("member_id"),
    planId: text("plan_id"),
    planLabel: text("plan_label"),
    channel: text("channel", { enum: ["site", "whatsapp", "telephone", "facebook", "bouche_a_oreille", "autre"] })
      .notNull()
      .default("site"),
    stage: text("stage", { enum: LEAD_STAGES }).notNull().default("tiede"),
    projectDetails: text("project_details").notNull().default(""),
    landDetails: text("land_details").notNull().default(""),
    budget: integer("budget"),
    /** Honoraires convenus pour les plans personnalisés (FCFA) */
    agreedPrice: integer("agreed_price"),
    /** Crédit catalogue déduit (FCFA) */
    catalogueCredit: integer("catalogue_credit").notNull().default(0),
    nextFollowUpAt: integer("next_follow_up_at", { mode: "timestamp_ms" }),
    lostReason: text("lost_reason"),
    utmSource: text("utm_source"),
    utmCampaign: text("utm_campaign"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("leads_stage_idx").on(t.stage), index("leads_follow_idx").on(t.nextFollowUpAt)],
);

export const leadActivities = sqliteTable(
  "lead_activities",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["note", "stage", "email", "payment", "call"] }).notNull(),
    body: text("body").notNull(),
    author: text("author").notNull().default("admin"),
    createdAt: createdAt(),
  },
  (t) => [index("lead_activities_lead_idx").on(t.leadId, t.createdAt)],
);

/** Encaissements des plans complets — séparés des ventes du catalogue. */
export const leadPayments = sqliteTable(
  "lead_payments",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    method: text("method").notNull().default("mobile_money"),
    reference: text("reference"),
    paidAt: integer("paid_at", { mode: "timestamp_ms" }).notNull().default(now),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("lead_payments_lead_idx").on(t.leadId), index("lead_payments_paid_idx").on(t.paidAt)],
);

/* ─────────────────────────── Système ─────────────────────────── */

export const admins = sqliteTable(
  "admins",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull().default(""),
    passwordHash: text("password_hash").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("admins_email_idx").on(t.email)],
);

export const emailLog = sqliteTable(
  "email_log",
  {
    id: text("id").primaryKey(),
    to: text("to").notNull(),
    template: text("template").notNull(),
    subject: text("subject").notNull(),
    status: text("status", { enum: ["sent", "failed", "skipped"] }).notNull(),
    providerId: text("provider_id"),
    error: text("error"),
    memberId: text("member_id"),
    leadId: text("lead_id"),
    createdAt: createdAt(),
  },
  (t) => [index("email_log_created_idx").on(t.createdAt), index("email_log_member_idx").on(t.memberId, t.template)],
);

/** Réglages modifiables depuis l'admin (ex. textes, grille de prix des plans complets). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
  updatedAt: updatedAt(),
});

/** Limitation de débit simple (connexion, renvoi de code). */
export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: integer("window_start", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Extrait du Catalogue Premium en page web (/mon-extrait/<achat>, 23 nov. 2026) : ouvertures, maisons regardées,
 * clics sur un contenu verrouillé, fiches PDF téléchargées. Sert au score d'intérêt de l'acheteur (relances).
 */
export const extraitEvents = sqliteTable(
  "extrait_events",
  {
    id: text("id").primaryKey(),
    intentId: text("intent_id").notNull(),
    email: text("email"),
    type: text("type", { enum: ["open", "view", "locked", "pdf", "offer"] }).notNull(),
    planSlug: text("plan_slug"),
    createdAt: createdAt(),
  },
  (t) => [index("extrait_events_intent_idx").on(t.intentId), index("extrait_events_email_idx").on(t.email)],
);

/**
 * Pages vidéo envoyées sur WhatsApp à la place des pièces jointes (/video/<clé>, 23 nov. 2026) : ouverture, lecture,
 * moitié, fin. prospect_id : fiche reconnue par le lien personnel (cookie wp_res), sinon null (visiteur anonyme).
 */
export const videoEvents = sqliteTable(
  "video_events",
  {
    id: text("id").primaryKey(),
    prospectId: text("prospect_id"),
    video: text("video").notNull(),
    event: text("event", { enum: ["open", "play", "half", "end", "cta"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("video_events_prospect_idx").on(t.prospectId)],
);

/**
 * Dépenses publicitaires Meta par jour et par campagne (USD), relevées chaque dimanche à 00:00 par une tâche planifiée
 * (connecteur Meta Ads) ; product : catalogue, extrait, guide, plan_devis ou autre (tableau « Gain réel »).
 */
export const adSpend = sqliteTable(
  "ad_spend",
  {
    date: text("date").notNull(),
    campaignId: text("campaign_id").notNull(),
    campaignName: text("campaign_name").notNull(),
    spendUsd: real("spend_usd").notNull(),
    product: text("product").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.date, t.campaignId] })],
);

/** Dépenses ponctuelles saisies (crédits ElevenLabs, Poyo…) en FCFA ; les abonnements fixes sont dans src/config/couts.json. */
export const expenses = sqliteTable(
  "expenses",
  {
    id: text("id").primaryKey(),
    date: text("date").notNull(),
    category: text("category").notNull(),
    label: text("label").notNull(),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("XAF"),
    originalAmount: real("original_amount"),
    createdAt: createdAt(),
  },
  (t) => [index("expenses_date_idx").on(t.date)],
);

/**
 * Conversation WhatsApp (webhook Genuka, 23 nov. 2026) : messages reçus et copies des messages que Tao envoie depuis
 * WhatsApp Business. Notes vocales : transcrites par ElevenLabs (media_status pending → done / failed).
 */
export const waMessages = sqliteTable(
  "wa_messages",
  {
    id: text("id").primaryKey(),
    prospectId: text("prospect_id"),
    phone: text("phone").notNull(),
    direction: text("direction", { enum: ["in", "out"] }).notNull(),
    type: text("type").notNull(),
    body: text("body"),
    transcript: text("transcript"),
    mediaStatus: text("media_status", { enum: ["pending", "done", "failed"] }),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("wa_messages_prospect_idx").on(t.prospectId, t.sentAt), index("wa_messages_media_idx").on(t.mediaStatus)],
);

/**
 * Formulaire « Démarre ton chantier » (24 nov. 2026) : réponses de qualification, rattachées au numéro WhatsApp quand la
 * personne envoie le message pré-rempli avec son code (CH-123456). Fiche CRM créée à ce moment-là (leadId).
 */
export const chantierRequests = sqliteTable(
  "chantier_requests",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    terrain: text("terrain").notNull(),
    start: text("start").notNull(),
    plans: text("plans").notNull(),
    houseType: text("house_type").notNull(),
    bedrooms: text("bedrooms").notNull(),
    budget: text("budget").notNull(),
    /** Relief du terrain : plat, pente, nsp, ou na (pas de terrain) */
    relief: text("relief").notNull().default("na"),
    /** Ville du chantier, saisie dans le formulaire */
    city: text("city"),
    /** Le projet décrit en une phrase par le prospect (champ à saisir, filtre de sérieux, 25 nov. 2026) */
    projectNote: text("project_note"),
    profile: text("profile").notNull(),
    utmSource: text("utm_source"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    phone: text("phone"),
    country: text("country"),
    linkedAt: integer("linked_at", { mode: "timestamp_ms" }),
    leadId: text("lead_id"),
    /* Suivi par l'IA (src/lib/chantier-ai.ts) : étape du protocole, preuve du terrain, relance, message conseillé. */
    aiStep: text("ai_step"),
    aiLand: text("ai_land"),
    aiLandDetails: text("ai_land_details"),
    aiRelief: text("ai_relief"),
    aiSummary: text("ai_summary"),
    aiNextAction: text("ai_next_action"),
    aiMessageId: text("ai_message_id"),
    /** Date de relance AAAA-MM-JJ */
    aiFollowUp: text("ai_follow_up"),
    aiLostReason: text("ai_lost_reason"),
    aiUpdatedAt: integer("ai_updated_at", { mode: "timestamp_ms" }),
    /** 1 si le dernier message du prospect attend une réponse de Tao, 0 si c'est une simple politesse (« merci », « ok ») */
    aiAwaiting: integer("ai_awaiting"),
    /** Niveau d'engagement vu par l'IA : froid, tiede, chaud, brulant */
    aiHeat: text("ai_heat"),
    /** Priorité de la relance, de 0 à 100 (100 = à faire en premier), et sa raison en une phrase */
    aiPriority: integer("ai_priority"),
    aiPriorityReason: text("ai_priority_reason"),
    /** Dernier clic sur la carte de relance (onglet Plans complets) */
    relanceClickedAt: integer("relance_clicked_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("chantier_requests_code_idx").on(t.code), index("chantier_requests_created_idx").on(t.createdAt)],
);
