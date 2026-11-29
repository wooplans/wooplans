import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { FollowUpEmailForm } from "@/components/admin/FollowUpEmailForm";
import { Badge, fmtDate, fmtDateTime, PageTitle } from "@/components/admin/ui";
import { adModelCode, chantierMessages } from "@/lib/chantier-rules";
import { STEP_LABEL, type ChantierStep } from "@/lib/chantier-ai-rules";
import { landLabel } from "@/lib/chantier-ai";
import { CHANNEL_LABELS, FOLLOW_UP_TEMPLATES, STAGES } from "@/lib/crm";
import { formatFcfa } from "@/lib/plans";
import { whatsappLink } from "@/lib/site";
import { addNote, addPayment, deleteLead, deletePayment, sendLeadEmail, updateLead } from "../actions";
import { requireAdmin } from "@/lib/auth";

const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  // Contrôle ici et pas seulement dans le layout : Next rend la page en parallèle du layout,
  // ses données partiraient sinon dans la réponse de redirection envoyée aux visiteurs non connectés.
  await requireAdmin();
  const { id } = await params;
  const db = getDb();
  const lead = await db.query.leads.findFirst({ where: eq(schema.leads.id, id) });
  if (!lead) notFound();
  const [activities, payments, member] = await Promise.all([
    db.query.leadActivities.findMany({ where: eq(schema.leadActivities.leadId, id), orderBy: desc(schema.leadActivities.createdAt) }),
    db.query.leadPayments.findMany({ where: eq(schema.leadPayments.leadId, id), orderBy: desc(schema.leadPayments.paidAt) }),
    lead.memberId ? db.query.members.findFirst({ where: eq(schema.members.id, lead.memberId) }) : null,
  ]);
  const chantier = await db.query.chantierRequests.findFirst({ where: eq(schema.chantierRequests.leadId, id) });
  const pfType = chantier && ["villa", "duplex", "immeuble"].includes(chantier.houseType) ? chantier.houseType : "villa";
  const messages = chantierMessages({
    name: lead.name,
    code: chantier?.code,
    type: chantier?.houseType,
    model: adModelCode(chantier?.utmContent) ?? adModelCode(lead.planLabel),
    city: lead.city ?? chantier?.city,
    start: chantier?.start,
  });
  const messageSteps = [...new Set(messages.map((m) => m.step))];
  const suggested = chantier?.aiMessageId ? messages.find((m) => m.id === chantier.aiMessageId) : undefined;
  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
  const due = Math.max(0, (lead.agreedPrice ?? 0) - lead.catalogueCredit - totalPaid);
  const phoneDigits = (lead.phone || "").replace(/\D/g, "");

  return (
    <>
      <PageTitle
        title={lead.name}
        subtitle={`${CHANNEL_LABELS[lead.channel]} · créée le ${fmtDate(lead.createdAt)}${lead.utmCampaign ? ` · campagne ${lead.utmCampaign}` : ""}`}
        actions={
          <>
            {phoneDigits ? (
              <a href={whatsappLink(`Bonjour ${lead.name}, `, phoneDigits)} target="_blank" rel="noopener noreferrer" className="btn bg-[#25D366] py-2 text-white">
                WhatsApp
              </a>
            ) : null}
            <Link href="/admin/crm" className="btn-ghost py-2">← Pipeline</Link>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <form action={updateLead.bind(null, id)} className="card grid gap-4 p-5 sm:grid-cols-2">
            <label>
              <span className="label">Étape</span>
              <select name="stage" defaultValue={lead.stage} className="input">
                {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            <label><span className="label">Prochaine relance</span><input type="date" name="nextFollowUpAt" defaultValue={isoDate(lead.nextFollowUpAt)} className="input" /></label>
            <label><span className="label">Nom</span><input name="name" defaultValue={lead.name} className="input" /></label>
            <label><span className="label">Téléphone</span><input name="phone" defaultValue={lead.phone ?? ""} className="input" /></label>
            <label><span className="label">Email</span><input name="email" type="email" defaultValue={lead.email ?? ""} className="input" /></label>
            <label><span className="label">Modèle (réf.)</span><input name="planLabel" defaultValue={lead.planLabel ?? ""} className="input" /></label>
            <label><span className="label">Ville</span><input name="city" defaultValue={lead.city ?? ""} className="input" /></label>
            <label><span className="label">Pays</span><input name="country" defaultValue={lead.country ?? ""} className="input" /></label>
            <label><span className="label">Budget construction du client (FCFA)</span><input name="budget" inputMode="numeric" defaultValue={lead.budget ?? ""} className="input" /></label>
            <label><span className="label">Honoraires convenus (FCFA)</span><input name="agreedPrice" inputMode="numeric" defaultValue={lead.agreedPrice ?? ""} className="input" /></label>
            <label><span className="label">Crédit catalogue déduit (FCFA)</span><input name="catalogueCredit" inputMode="numeric" defaultValue={lead.catalogueCredit} className="input" /></label>
            <label><span className="label">Raison si perdu</span><input name="lostReason" defaultValue={lead.lostReason ?? ""} className="input" /></label>
            <label className="sm:col-span-2"><span className="label">Projet</span><textarea name="projectDetails" rows={3} defaultValue={lead.projectDetails} className="input" /></label>
            <label className="sm:col-span-2"><span className="label">Terrain</span><textarea name="landDetails" rows={2} defaultValue={lead.landDetails} className="input" /></label>
            <div className="sm:col-span-2"><button className="btn-primary">Enregistrer</button></div>
          </form>

          <section className="card p-5">
            <h2 className="font-semibold">Encaissements (plans complets)</h2>
            <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
              <div><p className="text-muted">Honoraires</p><p className="font-semibold">{formatFcfa(lead.agreedPrice)}</p></div>
              <div><p className="text-muted">Encaissé</p><p className="font-semibold text-emerald-700">{formatFcfa(totalPaid)}</p></div>
              <div><p className="text-muted">Reste à payer</p><p className="font-semibold">{formatFcfa(due)}</p></div>
            </div>
            {lead.catalogueCredit ? <p className="mt-2 text-xs text-muted">Crédit catalogue de {formatFcfa(lead.catalogueCredit)} déjà déduit du reste à payer.</p> : null}
            <ul className="mt-4 divide-y divide-outline text-sm">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                  <span>{fmtDate(p.paidAt)} · {p.method}{p.reference ? ` · ${p.reference}` : ""}</span>
                  <span className="flex items-center gap-3">
                    <strong>{formatFcfa(p.amount)}</strong>
                    <form action={deletePayment.bind(null, id, p.id)}><button className="text-xs text-secondary">Supprimer</button></form>
                  </span>
                </li>
              ))}
            </ul>
            <form action={addPayment.bind(null, id)} className="mt-4 grid gap-3 sm:grid-cols-4">
              <input name="amount" required inputMode="numeric" placeholder="Montant" className="input" />
              <select name="method" className="input">
                <option value="mobile_money">Mobile Money</option>
                <option value="virement">Virement</option>
                <option value="especes">Espèces</option>
                <option value="chariow">Chariow</option>
              </select>
              <input name="paidAt" type="date" className="input" />
              <input name="reference" placeholder="Référence" className="input" />
              <button className="btn-primary sm:col-span-4">Ajouter un encaissement</button>
            </form>
          </section>
        </div>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="font-semibold">Proforma</h2>
            <p className="mt-1 text-xs text-muted">
              {chantier ? <>Dossier <strong>{chantier.code}</strong>. </> : null}
              Villa 200 000, duplex 300 000 FCFA (prix vide = prix de base). Remise 50 000 au plus. Immeuble : saisir le prix négocié.
            </p>
            <form action={`/admin/crm/${id}/proforma`} method="get" target="_blank" className="mt-3 grid grid-cols-2 gap-3">
              <label>
                <span className="label">Type</span>
                <select name="type" defaultValue={pfType} className="input">
                  <option value="villa">Villa</option>
                  <option value="duplex">Duplex</option>
                  <option value="immeuble">Immeuble</option>
                </select>
              </label>
              <label>
                <span className="label">Chambres</span>
                <select name="chambres" defaultValue={chantier && chantier.bedrooms !== "na" ? chantier.bedrooms : ""} className="input">
                  <option value="">—</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                  <option value="5+">5 et plus</option>
                </select>
              </label>
              <label><span className="label">Prix (FCFA)</span><input name="prix" inputMode="numeric" placeholder="prix de base" className="input" /></label>
              <label><span className="label">Remise (FCFA)</span><input name="remise" inputMode="numeric" placeholder="0" className="input" /></label>
              <label><span className="label">Visite de terrain (FCFA)</span><input name="visite" inputMode="numeric" placeholder="0" className="input" /></label>
              <label><span className="label">Modèle de référence</span><input name="modele" placeholder="ex. D4-034" className="input" /></label>
              <button className="btn-primary col-span-2">Générer la proforma (PDF)</button>
            </form>
          </section>

          {chantier ? (
            <section className="card border-l-4 border-l-highlight p-5 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-semibold">Suivi IA · {chantier.code}</h2>
                {chantier.aiUpdatedAt ? <span className="text-xs text-muted">{fmtDateTime(chantier.aiUpdatedAt)}</span> : null}
              </div>
              {chantier.aiStep ? (
                <dl className="mt-3 grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5">
                  <dt className="text-muted">Étape</dt>
                  <dd className="font-semibold">{STEP_LABEL[chantier.aiStep as ChantierStep] ?? chantier.aiStep}</dd>
                  <dt className="text-muted">Terrain</dt>
                  <dd>{landLabel(chantier.aiLand, chantier.aiLandDetails)}{chantier.aiRelief && chantier.aiRelief !== "inconnu" ? ` · ${chantier.aiRelief}` : ""}</dd>
                  <dt className="text-muted">Relance</dt>
                  <dd>{chantier.aiFollowUp ? new Date(`${chantier.aiFollowUp}T08:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "—"}</dd>
                  <dt className="text-muted">Où il en est</dt>
                  <dd>{chantier.aiSummary}</dd>
                  <dt className="text-muted">À faire</dt>
                  <dd className="font-medium text-primary">{chantier.aiNextAction}</dd>
                  {chantier.aiLostReason ? (<><dt className="text-muted">Motif</dt><dd>{chantier.aiLostReason}</dd></>) : null}
                </dl>
              ) : (
                <p className="mt-2 text-muted">L&apos;IA lira la conversation 10 minutes après le prochain message.</p>
              )}
            </section>
          ) : null}

          <section className="card p-5">
            <h2 className="font-semibold">Messages WhatsApp</h2>
            <p className="mt-1 text-xs text-muted">Déjà personnalisés. Complétez les mots entre [crochets] dans WhatsApp avant d&apos;envoyer.</p>
            <div className="mt-3 space-y-2">
              {messageSteps.map((step, i) => (
                <details key={step} open={suggested ? suggested.step === step : i === 0} className="rounded-lg border border-outline">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">{step}</summary>
                  <ul className="divide-y divide-outline">
                    {messages
                      .filter((m) => m.step === step)
                      .map((m) => (
                        <li key={m.id} className="px-3 py-2.5 text-sm">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium">
                                {m.title}
                                {m.id === suggested?.id ? <span className="ml-2 rounded-full bg-highlight px-2 py-0.5 text-[10px] font-bold text-primary">conseillé par l&apos;IA</span> : null}
                              </p>
                              <p className="text-xs text-muted">{m.when}</p>
                            </div>
                            {phoneDigits ? (
                              <a
                                href={whatsappLink(m.text, phoneDigits)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0 rounded-md bg-[#25D366] px-2.5 py-1 text-xs font-semibold text-white"
                              >
                                Ouvrir
                              </a>
                            ) : null}
                          </div>
                          <p className="mt-1.5 whitespace-pre-line text-xs text-foreground/75">{m.text}</p>
                        </li>
                      ))}
                  </ul>
                </details>
              ))}
            </div>
          </section>

          {member ? (
            <section className="card p-5 text-sm">
              <p className="font-semibold">Membre Premium</p>
              <p className="mt-1 text-muted">{member.email} · <Badge tone={member.status === "active" ? "good" : "bad"}>{member.status === "active" ? "actif" : "révoqué"}</Badge></p>
            </section>
          ) : null}

          <section className="card p-5">
            <h2 className="font-semibold">Ajouter une note</h2>
            <form action={addNote.bind(null, id)} className="mt-3 grid gap-3">
              <textarea name="body" rows={3} placeholder="Compte rendu d'appel, besoin du client…" className="input" />
              <div className="grid grid-cols-2 gap-3">
                <select name="kind" className="input"><option value="note">Note</option><option value="call">Appel</option></select>
                <input type="date" name="nextFollowUpAt" className="input" aria-label="Prochaine relance" />
              </div>
              <button className="btn-primary">Enregistrer la note</button>
            </form>
          </section>

          {lead.email ? (
            <section className="card p-5">
              <h2 className="font-semibold">Relance par email</h2>
              <FollowUpEmailForm templates={FOLLOW_UP_TEMPLATES} action={sendLeadEmail.bind(null, id)} />
            </section>
          ) : null}

          <section className="card p-5">
            <h2 className="font-semibold">Historique</h2>
            <ol className="mt-3 space-y-3 text-sm">
              {activities.map((a) => (
                <li key={a.id} className="border-l-2 border-outline pl-3">
                  <p className="text-xs text-muted">{fmtDateTime(a.createdAt)} · {a.kind} · {a.author}</p>
                  <p className="whitespace-pre-line">{a.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <form action={deleteLead.bind(null, id)}>
            <button className="text-sm text-secondary hover:underline">Supprimer cette demande</button>
          </form>
        </div>
      </div>
    </>
  );
}

