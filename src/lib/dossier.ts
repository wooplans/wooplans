import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { LEAD_CTA_IDS } from "@/lib/lead-offers";
import { inChunks } from "@/lib/sql-chunks";
import { EMPTY_DOSSIER, parseGuideAnswers, parseStoredProject, projectAnswerLabels, type Dossier, type LeadInfo } from "@/lib/dossier-rules";

type ProspectRef = { id: string; email: string; phone: string | null; projectAnswers: string | null; projectAnsweredAt: Date | null };

const last8 = (phone: string | null | undefined) => {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-8) : null;
};

/**
 * Dossiers de plusieurs prospects en 2 requêtes (réponses du guide, demandes de plans complets du CRM) : le formulaire
 * « Mon projet » est déjà sur la fiche. Les demandes du CRM sont rattachées par email ou par les 8 derniers chiffres du numéro.
 */
export async function loadDossiers(prospects: ProspectRef[]): Promise<Map<string, Dossier>> {
  const out = new Map<string, Dossier>();
  if (prospects.length === 0) return out;
  const db = getDb();
  const [intents, leads] = await Promise.all([
    inChunks(
      prospects.map((p) => p.email),
      (emails) =>
        db.query.checkoutIntents.findMany({
          where: and(inArray(schema.checkoutIntents.email, emails), inArray(schema.checkoutIntents.ctaId, LEAD_CTA_IDS), eq(schema.checkoutIntents.status, "paid")),
          orderBy: [desc(schema.checkoutIntents.createdAt)],
          columns: { email: true, qualification: true, heardFrom: true },
        }),
      40,
    ),
    db.query.leads.findMany({
      where: ne(schema.leads.projectDetails, ""),
      orderBy: [desc(schema.leads.createdAt)],
      limit: 1500,
      columns: { email: true, phone: true, projectDetails: true, landDetails: true, budget: true, stage: true, planLabel: true, createdAt: true },
    }),
  ]);
  const intentByEmail = new Map<string, (typeof intents)[number]>();
  for (const i of intents) if (i.email && !intentByEmail.has(i.email) && (i.qualification || i.heardFrom)) intentByEmail.set(i.email, i);
  const leadByEmail = new Map<string, LeadInfo>();
  const leadByPhone = new Map<string, LeadInfo>();
  for (const l of leads) {
    const info: LeadInfo = { details: l.projectDetails, land: l.landDetails ?? "", budget: l.budget, stage: l.stage, plan: l.planLabel, createdAt: l.createdAt };
    if (l.email && !leadByEmail.has(l.email.toLowerCase())) leadByEmail.set(l.email.toLowerCase(), info);
    const key = last8(l.phone);
    if (key && !leadByPhone.has(key)) leadByPhone.set(key, info);
  }
  for (const p of prospects) {
    const stored = parseStoredProject(p.projectAnswers);
    const intent = intentByEmail.get(p.email);
    const phoneKey = last8(p.phone);
    const dossier: Dossier = {
      project: stored ? { answers: projectAnswerLabels(stored.answers), comment: stored.comment, answeredAt: p.projectAnsweredAt } : null,
      guide: intent ? parseGuideAnswers(intent.qualification, intent.heardFrom) : null,
      lead: leadByEmail.get(p.email.toLowerCase()) ?? (phoneKey ? leadByPhone.get(phoneKey) : undefined) ?? null,
    };
    out.set(p.id, dossier);
  }
  return out;
}

export async function loadDossier(prospect: ProspectRef): Promise<Dossier> {
  return (await loadDossiers([prospect])).get(prospect.id) ?? EMPTY_DOSSIER;
}
