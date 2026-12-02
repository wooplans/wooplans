import { and, asc, count, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";

export type PlanRow = typeof schema.plans.$inferSelect;

/** Champs visibles par tous. Les distributions cotées et le devis détaillé n'y figurent jamais. */
export type PublicPlan = Pick<
  PlanRow,
  | "id"
  | "slug"
  | "code"
  | "name"
  | "category"
  | "summary"
  | "description"
  | "seoTitle"
  | "seoDescription"
  | "bedrooms"
  | "bathrooms"
  | "levels"
  | "surfaceTotal"
  | "footprint"
  | "buildingWidth"
  | "buildingDepth"
  | "landArea"
  | "landWidth"
  | "landDepth"
  | "budgetMin"
  | "budgetMax"
  | "coverImage"
  | "renders"
  | "featured"
  | "publishedAt"
  | "updatedAt"
>;

const publicColumns = {
  id: true,
  slug: true,
  code: true,
  name: true,
  category: true,
  summary: true,
  description: true,
  seoTitle: true,
  seoDescription: true,
  bedrooms: true,
  bathrooms: true,
  levels: true,
  surfaceTotal: true,
  footprint: true,
  buildingWidth: true,
  buildingDepth: true,
  landArea: true,
  landWidth: true,
  landDepth: true,
  budgetMin: true,
  budgetMax: true,
  coverImage: true,
  renders: true,
  featured: true,
  publishedAt: true,
  updatedAt: true,
} as const;

const published = eq(schema.plans.status, "published");
const order = [desc(schema.plans.featured), asc(schema.plans.sortOrder), desc(schema.plans.publishedAt)];

export async function listPublicPlans(filter?: { category?: string; featured?: boolean; limit?: number }) {
  const conditions = [published];
  if (filter?.category) conditions.push(eq(schema.plans.category, filter.category as PlanRow["category"]));
  if (filter?.featured) conditions.push(eq(schema.plans.featured, true));
  return getDb().query.plans.findMany({
    columns: publicColumns,
    where: and(...conditions),
    orderBy: order,
    limit: filter?.limit,
  }) as Promise<PublicPlan[]>;
}

const COUNT_TTL_MS = 5 * 60_000;
let publishedCount: { at: number; n: number } | null = null;

/** Nombre de modèles publiés, gardé 5 min en mémoire ; null si la base est indisponible. */
export async function countPublishedPlans(): Promise<number | null> {
  if (publishedCount && Date.now() - publishedCount.at < COUNT_TTL_MS) return publishedCount.n;
  try {
    const [row] = await getDb().select({ n: count() }).from(schema.plans).where(published);
    publishedCount = { at: Date.now(), n: row?.n ?? 0 };
    return publishedCount.n;
  } catch (error) {
    console.error("Nombre de modèles publiés indisponible", error);
    return null;
  }
}

/** « 55 villas et duplex » ; sans nombre connu, la formule de repli (« tous nos modèles de villas et duplex »). */
export function withPlanCount(n: number | null, noun: string, fallback: string) {
  return n ? `${n} ${noun}` : `${fallback} ${noun}`;
}

export async function getPublicPlan(slug: string) {
  return (await getDb().query.plans.findFirst({
    columns: publicColumns,
    where: and(published, eq(schema.plans.slug, slug)),
  })) as PublicPlan | undefined;
}

/** Modèles publiés par référence (V3-005…), dans l'ordre demandé : plans offerts en bonus de la fiche en 2 étapes. */
export async function getPublicPlansByCodes(codes: string[]) {
  if (codes.length === 0) return [];
  const rows = (await getDb().query.plans.findMany({ columns: publicColumns, where: and(published, inArray(schema.plans.code, codes)) })) as PublicPlan[];
  return codes.flatMap((c) => rows.filter((r) => r.code === c));
}

export async function getSimilarPublicPlans(plan: PublicPlan, limit = 3) {
  return getDb().query.plans.findMany({
    columns: publicColumns,
    where: and(published, eq(schema.plans.category, plan.category), ne(schema.plans.id, plan.id)),
    orderBy: order,
    limit,
  }) as Promise<PublicPlan[]>;
}

/**
 * Modèles proposés après l'achat d'un plan et devis (offre aux clients) : uniquement le même type
 * (villa → villas, duplex → duplex), les budgets les plus proches d'abord.
 */
export async function getUpsellPlans(boughtSlug: string, limit = 4) {
  const bought = await getDb().query.plans.findFirst({ columns: publicColumns, where: eq(schema.plans.slug, boughtSlug) });
  if (!bought || (bought.category !== "villa" && bought.category !== "duplex")) return [];
  const all = (await getDb().query.plans.findMany({
    columns: publicColumns,
    where: and(published, eq(schema.plans.category, bought.category), ne(schema.plans.slug, boughtSlug)),
    orderBy: order,
  })) as PublicPlan[];
  const budget = (p: { budgetMin: number | null; budgetMax: number | null }) => p.budgetMin ?? p.budgetMax ?? 0;
  return all
    .map((p, i) => ({ p, i }))
    .sort((a, b) => Math.abs(budget(a.p) - budget(bought)) - Math.abs(budget(b.p) - budget(bought)) || a.i - b.i)
    .slice(0, limit)
    .map(({ p }) => p);
}

/**
 * Teaser « Plan et devis » de la fiche publique : nombre de distributions et postes du devis. Les montants ne
 * sortent jamais d'ici : seul leur nombre de chiffres est renvoyé, pour dessiner des montants factices floutés.
 */
export async function getPlanTeaser(slug: string) {
  const row = await getDb().query.plans.findFirst({
    columns: { category: true, floorPlans: true, estimateLots: true },
    where: and(published, eq(schema.plans.slug, slug)),
  });
  if (!row) return null;
  return {
    /** Numéros (1, 2…) des distributions en image, pour /api/apercu/fiche/<modèle>?n=… (les PDF n'ont pas d'aperçu). */
    // Une villa a un seul plan de distribution, un duplex deux (RDC + étage) : on n'en montre pas plus. Certaines
    // fiches rangent aussi une image du devis ou une variante meublée après les plans (V3-018, V3-037, D4-034…).
    floorPlans: row.floorPlans
      .slice(0, row.category === "duplex" ? 2 : 1)
      .flatMap((f, i) => (/\.pdf$/i.test(f) ? [] : [i + 1])),
    lots: row.estimateLots.map((l) => ({ label: l.label, digits: String(Math.round(l.amount)).length })),
  };
}

/* ─── Premium : réservé aux membres authentifiés (appelé après requireMember) ─── */

export async function listPremiumPlans() {
  return getDb().query.plans.findMany({ where: published, orderBy: order });
}

export async function getPremiumPlan(slug: string) {
  return getDb().query.plans.findFirst({ where: and(published, eq(schema.plans.slug, slug)) });
}

export async function getPremiumPlansBySlugs(slugs: string[]) {
  if (slugs.length === 0) return [];
  return getDb().query.plans.findMany({ where: and(published, inArray(schema.plans.slug, slugs)) });
}

/* ─── Formatage ─── */

// Libellés et budgets : dans plan-format, sans dépendance à la base, pour les composants client.
export { CATEGORY_LABELS, formatBudgetRange, levelsLabel } from "./plan-format";

export function formatFcfa(value: number | null | undefined) {
  if (!value) return "—";
  return `${new Intl.NumberFormat("fr-FR").format(Math.round(value)).replace(/ | /g, " ")} FCFA`;
}

export function formatDimensions(width: number | null, depth: number | null) {
  if (!width || !depth) return null;
  const f = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  return `${f(width)} m × ${f(depth)} m`;
}
