import { and, desc, eq, gte, inArray, sum } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/db";
import { CopyButton } from "@/components/admin/CopyButton";
import { Badge, fmtDateTime, PageTitle, Table } from "@/components/admin/ui";
import { siteUrl } from "@/lib/env";
import { inChunks } from "@/lib/sql-chunks";
import { formatFcfa } from "@/lib/plans";
import { UPSELL, formatDeadline, upsellCataloguePath, upsellDeadline } from "@/lib/upsell";
import { upsellPrices } from "@/lib/upsell-server";
import { memberLinkMessage, memberLinkPath, whatsappUrl } from "@/lib/member-link-message";
import { MEMBER_LINK_DAYS, signToken } from "@/lib/session";
import { requireAdmin } from "@/lib/auth";

const TONES = { completed: "good", abandoned: "warn", failed: "bad", refunded: "neutral" } as const;
const LABELS = { completed: "Payée", abandoned: "Abandonnée", failed: "Échouée", refunded: "Remboursée" } as const;

/**
 * Message WhatsApp pour renvoyer à la main un plan et devis payé (email non reçu, adresse erronée…),
 * avec l'offre aux clients : plans supplémentaires avec le code, jusqu'à 24 h après l'achat
 * (envoyé plus tard : 24 h à partir de l'envoi). Le client est renvoyé vers le site pour utiliser son code.
 */
function planDevisWhatsapp(params: { phone: string; name: string | null; code: string; category: string | null; intentId: string; paidAt: Date; country: string | null }) {
  const first = (params.name || "").trim().split(/\s+/)[0];
  const now = Date.now();
  const saleDeadline = upsellDeadline(params.paidAt);
  const deadline = saleDeadline.getTime() > now + 3600_000 ? saleDeadline : upsellDeadline(now);
  const { price, fullPrice } = upsellPrices(params.country);
  const text = [
    `Bonjour${first ? ` ${first}` : ""}, merci pour votre achat chez WOOPLANS.`,
    `Voici votre plan et devis du modèle ${params.code} (document marqué à votre nom) : ${siteUrl(`/api/plan-devis/${params.intentId}`)}`,
    "Je vous l'envoie aussi en PDF ici. Pour toute modification du plan, répondez simplement à ce message.",
    `🎁 *OFFRE RÉSERVÉE AUX CLIENTS, 24 H SEULEMENT*\nChaque plan et devis supplémentaire à *${price}* au lieu de ${fullPrice}. Prenez-en autant que vous voulez pour comparer les modèles qui vous intéressent.`,
    `Votre code : *${UPSELL.code}*\n⏳ Valable jusqu'au ${formatDeadline(deadline)} (heure du Cameroun).`,
    `👉 ${params.category === "duplex" ? "Tous nos duplex" : params.category === "villa" ? "Toutes nos villas" : "Tous nos modèles"} avec le code déjà appliqué : ${siteUrl(upsellCataloguePath(params.category))}`,
  ].join("\n\n");
  return `https://wa.me/${params.phone}?text=${encodeURIComponent(text)}`;
}

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  // Contrôle ici et pas seulement dans le layout : Next rend la page en parallèle du layout,
  // ses données partiraient sinon dans la réponse de redirection envoyée aux visiteurs non connectés.
  await requireAdmin();
  const { statut } = await searchParams;
  const status = (["completed", "abandoned", "failed"] as const).find((s) => s === statut);
  const db = getDb();
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [sales, [month]] = await Promise.all([
    db.query.sales.findMany({
      where: status ? eq(schema.sales.status, status) : undefined,
      orderBy: desc(schema.sales.occurredAt),
      limit: 300,
    }),
    db
      .select({ total: sum(schema.sales.amount) })
      .from(schema.sales)
      .where(and(eq(schema.sales.status, "completed"), gte(schema.sales.occurredAt, monthStart))),
  ]);
  // Achats du plan et devis : modèle acheté et nombre de téléchargements, pour le renvoi sur WhatsApp.
  // D1 refuse plus de 100 paramètres par requête (la page plantait au-delà de 100 ventes liées) : lots de 50, en une seule jointure.
  const intentIds = [...new Set(sales.map((s) => s.intentId).filter((id): id is string => Boolean(id)))];
  const intents = await inChunks(intentIds, (ids) =>
    db
      .select({
        id: schema.checkoutIntents.id,
        planSlug: schema.checkoutIntents.planSlug,
        status: schema.checkoutIntents.status,
        downloads: schema.checkoutIntents.downloads,
        code: schema.plans.code,
        category: schema.plans.category,
      })
      .from(schema.checkoutIntents)
      .leftJoin(schema.plans, eq(schema.plans.slug, schema.checkoutIntents.planSlug))
      .where(inArray(schema.checkoutIntents.id, ids)),
  );
  const intentById = new Map(intents.map((i) => [i.id, i]));

  // Accès Premium des ventes payées : lien de connexion personnel (email + accès pré-remplis) à envoyer sur WhatsApp
  // ou à copier, pour les clients qui ne trouvent pas l'email du code d'accès. Aucun nouveau code : celui de l'email reste valable.
  const paid = sales.filter((s) => s.status === "completed");
  const memberIds = [...new Set(paid.map((s) => s.memberId).filter((id): id is string => Boolean(id)))];
  const emails = [...new Set(paid.map((s) => (s.email || "").trim().toLowerCase()).filter(Boolean))];
  const memberColumns = { id: schema.members.id, email: schema.members.email, status: schema.members.status, sessionVersion: schema.members.sessionVersion };
  const [membersById, membersByEmail] = await Promise.all([
    inChunks(memberIds, (ids) => db.select(memberColumns).from(schema.members).where(inArray(schema.members.id, ids))),
    inChunks(emails, (list) => db.select(memberColumns).from(schema.members).where(inArray(schema.members.email, list))),
  ]);
  const activeMembers = [...membersById, ...membersByEmail].filter((m) => m.status === "active");
  const memberById = new Map(activeMembers.map((m) => [m.id, m]));
  const memberByEmail = new Map(activeMembers.map((m) => [m.email, m]));
  const linkExp = Date.now() + MEMBER_LINK_DAYS * 86400_000;
  const accessLinks = new Map<string, string>();
  await Promise.all(
    [...memberById.values()].map(async (m) => {
      const token = await signToken({ kind: "member-link", sub: m.id, ver: m.sessionVersion, exp: linkExp });
      accessLinks.set(m.id, siteUrl(memberLinkPath(m.email, token)));
    }),
  );

  return (
    <>
      <PageTitle
        title="Ventes"
        subtitle={`Ce mois-ci : ${formatFcfa(Number(month?.total ?? 0))}. Les paniers abandonnés sont à relancer sur WhatsApp. Plan et devis non reçu : bouton WhatsApp et PDF sur la ligne de la vente. Client qui ne trouve pas l'email d'accès : « Accès Premium sur WhatsApp » (lien de connexion déjà rempli, valable ${MEMBER_LINK_DAYS} jours).`}
      />
      <div className="mb-4 flex gap-2 text-sm">
        {[["", "Toutes"], ["completed", "Payées"], ["abandoned", "Abandonnées"], ["failed", "Échouées"]].map(([v, l]) => (
          <Link key={v} href={v ? `/admin/ventes?statut=${v}` : "/admin/ventes"} className={`rounded-full border px-3 py-1 font-medium ${statut === v || (!statut && !v) ? "border-primary bg-primary text-white" : "border-outline bg-surface text-foreground/70 hover:text-primary"}`}>
            {l}
          </Link>
        ))}
      </div>
      <Table head={["Date", "Client", "Montant", "Statut", "Source / campagne", "Produit"]} empty={sales.length === 0}>
        {sales.map((s) => {
          const phone = (s.phone || "").replace(/\D/g, "");
          const intent = s.intentId ? intentById.get(s.intentId) : undefined;
          const planDevis = s.status === "completed" && intent?.planSlug && (intent.status === "paid" || intent.status === "gift") ? intent : null;
          const code = planDevis?.planSlug ? (planDevis.code ?? planDevis.planSlug) : null;
          const member = s.status === "completed" ? ((s.memberId && memberById.get(s.memberId)) || memberByEmail.get((s.email || "").trim().toLowerCase())) : undefined;
          const accessUrl = member ? accessLinks.get(member.id) : undefined;
          const accessText = accessUrl ? memberLinkMessage({ name: s.name, url: accessUrl, days: MEMBER_LINK_DAYS }) : null;
          return (
            <tr key={s.id}>
              <td className="px-4 py-2.5 whitespace-nowrap">{fmtDateTime(s.occurredAt)}</td>
              <td className="px-4 py-2.5">
                <p className="font-medium">{s.name || "—"}</p>
                <p className="text-xs text-muted">
                  {s.email}
                  {phone ? <> · <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" className="text-primary">{s.phone}</a></> : null}
                </p>
              </td>
              <td className="px-4 py-2.5">{formatFcfa(s.amount)}</td>
              <td className="px-4 py-2.5"><Badge tone={TONES[s.status]}>{LABELS[s.status]}</Badge></td>
              <td className="px-4 py-2.5">{s.source || "—"}{s.utmCampaign ? ` · ${s.utmCampaign}` : ""}</td>
              <td className="px-4 py-2.5 text-xs text-muted">
                {s.productName}
                {accessText ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {phone ? (
                      <a href={whatsappUrl(phone, accessText)} target="_blank" rel="noopener noreferrer" className="rounded-full bg-[#25D366] px-3 py-1 font-semibold text-white">
                        Accès Premium sur WhatsApp
                      </a>
                    ) : null}
                    <CopyButton text={accessText} label="Copier le message d'accès" className="rounded-full border border-primary px-3 py-1 font-semibold text-primary" />
                  </div>
                ) : null}
                {planDevis && code ? (
                  <div className="mt-2 space-y-1.5">
                    <p className={planDevis.downloads === 0 ? "font-semibold text-secondary" : ""}>
                      {planDevis.downloads === 0 ? "Pas encore téléchargé" : `Téléchargé ${planDevis.downloads} fois`}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {phone ? (
                        <a
                          href={planDevisWhatsapp({ phone, name: s.name, code, category: planDevis.category ?? null, intentId: planDevis.id, paidAt: s.occurredAt, country: s.country })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-full bg-[#25D366] px-3 py-1 font-semibold text-white"
                        >
                          Envoyer sur WhatsApp
                        </a>
                      ) : null}
                      <a href={`/api/admin/plan-devis/${planDevis.id}`} className="rounded-full border border-primary px-3 py-1 font-semibold text-primary">
                        Télécharger le PDF
                      </a>
                    </div>
                  </div>
                ) : null}
              </td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
