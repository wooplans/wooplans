import Link from "next/link";
import { PageTitle } from "@/components/admin/ui";
import { ChantierCardButtons } from "@/components/admin/ChantierCardButtons";
import { STEP_LABEL, type ChantierStep } from "@/lib/chantier-ai-rules";
import { chantierRelances } from "@/lib/chantier-relances";
import { GROUP_LABEL, ago, cameroonDay, suggestedMessageId, type RelanceGroup } from "@/lib/chantier-relances-rules";
import { adModelCode, chantierMessages } from "@/lib/chantier-rules";
import { HEAT_LABEL } from "@/lib/lead-heat-rules";
import { whatsappLink } from "@/lib/site";
import { depositReceived, markLost, postpone, rereadAll } from "./actions";
import { requireAdmin } from "@/lib/auth";
import { SearchBox, SearchNote } from "@/components/admin/SearchBox";
import { matchesSearch, searchParam } from "@/lib/admin-search";

export const dynamic = "force-dynamic";

const PILL: Record<RelanceGroup, string> = {
  repondre: "bg-red-600 text-white",
  engage: "bg-emerald-600 text-white",
  proforma: "bg-amber-500 text-white",
  terrain: "bg-primary text-white",
  chaud: "bg-orange-100 text-orange-800",
  attente: "bg-slate-200 text-slate-700",
  autre: "bg-slate-100 text-slate-600",
};
const DOT: Record<RelanceGroup, string> = {
  repondre: "bg-red-600",
  engage: "bg-emerald-600",
  proforma: "bg-amber-500",
  terrain: "bg-primary",
  chaud: "bg-orange-400",
  attente: "bg-slate-400",
  autre: "bg-slate-300",
};
const SHORT: Record<RelanceGroup, string> = {
  repondre: "Répondre",
  engage: "Engagé",
  proforma: "Proforma",
  terrain: "Proforma à faire",
  chaud: "Chaud",
  attente: "Tiède/froid",
  autre: "Hors relance du jour",
};
const TYPE: Record<string, string> = { villa: "Villa", duplex: "Duplex", immeuble: "Immeuble", indecis: "Type à définir" };
const COUNTRY: Record<string, string> = { CM: "Cameroun", CI: "Côte d'Ivoire", GN: "Guinée", SN: "Sénégal", TD: "Tchad", GA: "Gabon" };

function landText(land: string | null, details: string | null, relief: string | null) {
  const base = land === "dossier" ? "✅ Dossier technique" : land === "dimensions" ? "📐 Dimensions" : "❔ Ni dossier ni dimensions";
  return [base, details, relief && relief !== "inconnu" ? `terrain ${relief}` : null].filter(Boolean).join(" · ");
}

/**
 * Onglet « Plans complets » (décisions de Tao du 25 nov. 2026) : les relances du jour, une carte par prospect, triées
 * par priorité. Un clic ouvre WhatsApp avec le message proposé par l'IA (ou sans message, pour un audio).
 */
export default async function ChantierRelancesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  // Contrôle ici et pas seulement dans le layout : Next rend la page en parallèle du layout,
  // ses données partiraient sinon dans la réponse de redirection envoyée aux visiteurs non connectés.
  await requireAdmin();
  const now = new Date();
  const q = searchParam((await searchParams).q);
  // Recherche : tous les dossiers sont cherchés (même ceux sans relance aujourd'hui), pas seulement la file du jour.
  const { cards: all, lastTexts } = await chantierRelances(now, Boolean(q));
  const cards = all.filter((c) => matchesSearch(q, [c.name, c.code, c.phone, c.city, c.country, c.projectNote]));
  const todo = cards.filter((c) => !c.clicked);
  const counts = new Map<RelanceGroup, number>();
  for (const c of todo) counts.set(c.group, (counts.get(c.group) ?? 0) + 1);
  const tomorrow = cameroonDay(now.getTime() + 86_400_000);
  // Une seule file, par priorité décroissante (déjà triée) ; les cartes déjà ouvertes en bas.
  const ranked = [...todo, ...cards.filter((x) => x.clicked)];

  return (
    <>
      <PageTitle
        title="Plans complets"
        subtitle={todo.length ? `${todo.length} relance${todo.length > 1 ? "s" : ""} à faire, classées par priorité : la plus urgente en haut` : "Aucune relance à faire pour l'instant 🎉"}
        actions={
          <form action={rereadAll}>
            <button className="btn-ghost py-2" title="L'IA relit les conversations et recalcule les priorités">🔄 Relire les conversations</button>
          </form>
        }
      />
      {counts.size ? (
        <div className="-mx-4 -mt-2 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1 text-xs md:mx-0 md:flex-wrap md:px-0">
          {[...counts].map(([g, n]) => (
            <span key={g} className={`shrink-0 rounded-full px-3 py-1.5 font-semibold ${PILL[g]}`}>
              {n} · {SHORT[g]}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mx-auto mb-3 max-w-xl">
        <SearchBox q={q} path="/admin/chantier" placeholder="Chercher : nom, numéro, code du dossier, ville…" />
        <SearchNote q={q} count={cards.length} />
      </div>

      <div className="mx-auto max-w-xl space-y-5">
        {[ranked].map((list) => (
          <section key="file">
            <div className="space-y-3">
              {list.map((c, rank) => {
                const digits = (c.phone || "").replace(/\D/g, "");
                const messages = chantierMessages({ name: c.name, code: c.code, type: c.houseType, model: adModelCode(c.utmContent), city: c.city, start: c.start });
                const mid = suggestedMessageId(c);
                const msg = mid ? messages.find((m) => m.id === mid) : undefined;
                const place = [c.city, c.country && c.country !== "CM" ? COUNTRY[c.country] ?? c.country : null].filter(Boolean).join(", ");
                const house = `${TYPE[c.houseType] ?? c.houseType}${c.bedrooms !== "na" && c.houseType !== "immeuble" ? ` ${c.bedrooms === "5+" ? "5+" : c.bedrooms} ch.` : ""}`;
                const model = adModelCode(c.utmContent);
                const last =
                  c.waiting && c.lastIn
                    ? `Lui, ${ago(c.lastIn, now.getTime())} : « ${(lastTexts.get(c.id) ?? "").slice(0, 160)} »`
                    : c.lastOut
                      ? `Vous, ${ago(c.lastOut, now.getTime())}${c.lastIn ? ` · lui, ${ago(c.lastIn, now.getTime())}` : ""}`
                      : "Pas encore de réponse de votre part";
                const proforma = c.leadId && c.group !== "attente" ? `/admin/crm/${c.leadId}/proforma` : null;
                return (
                  <article key={c.id} className={`overflow-hidden rounded-2xl border border-outline bg-white shadow-sm ${c.clicked ? "opacity-50" : ""}`}>
                    <div className={`h-1 ${DOT[c.group]}`} aria-hidden />
                    <div className="p-4">
                      <header className="flex items-start justify-between gap-2">
                        <h3 className="min-w-0 truncate text-[17px] font-bold leading-tight">
                          <span className="mr-1.5 text-muted">#{rank + 1}</span>
                          {c.name}
                        </h3>
                        {c.clicked ? (
                          <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">Ouvert</span>
                        ) : c.overdue ? (
                          <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">En retard</span>
                        ) : null}
                      </header>
                      <p className="mt-0.5 text-[13px] text-muted">
                        📍 {place || "Ville inconnue"} · 🏠 {house}
                        {model ? ` · pub ${model}` : ""}
                      </p>

                      <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] font-semibold">
                        <span className={`rounded-full px-2 py-0.5 ${PILL[c.group]}`}>{GROUP_LABEL[c.group]}</span>
                        {c.aiHeat && c.aiHeat in HEAT_LABEL ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{HEAT_LABEL[c.aiHeat as keyof typeof HEAT_LABEL]}</span> : null}
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">priorité {c.priority}/100</span>
                      </p>
                      {c.aiPriorityReason ? <p className="mt-1 text-[13px] text-foreground/70">⏱ {c.aiPriorityReason}</p> : null}

                      <div className="mt-3 space-y-1.5 text-[14px] leading-snug">
                        <p>{landText(c.aiLand, c.aiLandDetails, c.aiRelief)}</p>
                        {c.projectNote ? <p className="line-clamp-2 italic text-foreground/75">📝 « {c.projectNote} »</p> : null}
                        <p className={`line-clamp-3 ${c.waiting ? "font-semibold text-red-700" : "text-foreground/75"}`}>💬 {last}</p>
                        {c.aiNextAction ? <p className="line-clamp-3 font-medium text-primary">👉 {c.aiNextAction}</p> : null}
                      </div>

                      {digits ? <ChantierCardButtons id={c.id} withText={msg ? whatsappLink(msg.text, digits) : null} withoutText={`https://wa.me/${digits}`} proformaUrl={proforma} /> : null}

                      <details className="group mt-3 rounded-xl bg-slate-50">
                        <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-[13px] font-semibold text-foreground/70">
                          <span>{msg ? `Message proposé · ${msg.title}` : "Plus d'options"}</span>
                          <span className="transition group-open:rotate-180" aria-hidden>
                            ▾
                          </span>
                        </summary>
                        <div className="space-y-3 border-t border-outline px-3 pb-3 pt-2">
                          {msg ? <p className="whitespace-pre-line text-[13px] text-foreground/80">{msg.text}</p> : null}
                          {!msg && c.waiting ? <p className="text-[13px] text-amber-800">L&apos;IA n&apos;a pas encore lu son dernier message : répondez librement ou par audio.</p> : null}
                          <div className="grid grid-cols-2 gap-2 text-[13px]">
                            <form action={depositReceived.bind(null, c.id)}>
                              <button className="w-full rounded-xl bg-emerald-100 px-3 py-2.5 font-semibold text-emerald-800">💰 Avance reçue</button>
                            </form>
                            <form action={markLost.bind(null, c.id)}>
                              <button className="w-full rounded-xl bg-red-50 px-3 py-2.5 font-semibold text-red-700">✕ Perdu</button>
                            </form>
                          </div>
                          <form action={postpone.bind(null, c.id)} className="flex gap-2 text-[13px]">
                            <input type="date" name="date" defaultValue={tomorrow} min={tomorrow} aria-label="Nouvelle date de relance" className="min-w-0 flex-1 rounded-xl border border-outline bg-white px-3 py-2" />
                            <button className="shrink-0 rounded-xl bg-slate-200 px-3 py-2.5 font-semibold">Reporter</button>
                          </form>
                          <p className="flex items-center justify-between text-[12px] text-muted">
                            <span className="font-mono">{c.code}</span>
                            {c.leadId ? (
                              <Link href={`/admin/crm/${c.leadId}`} className="font-semibold text-primary">
                                Ouvrir la fiche →
                              </Link>
                            ) : null}
                          </p>
                          {c.aiStep && STEP_LABEL[c.aiStep as ChantierStep] ? <p className="text-[11px] text-muted">Étape IA : {STEP_LABEL[c.aiStep as ChantierStep]}</p> : null}
                        </div>
                      </details>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
