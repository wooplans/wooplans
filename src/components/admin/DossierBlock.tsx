import { isEmptyDossier, leadIsGuideEcho, leadText, type Dossier } from "@/lib/dossier-rules";

const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Ce que la personne a déjà dit ou répondu (formulaire « Mon projet » et son commentaire, questions du guide, demande de
 * plans complets), pour que Tao ait tout le contexte en tête avant d'écrire. Même source que l'IA (src/lib/dossier-rules.ts).
 */
export function DossierBlock({ dossier, notes }: { dossier: Dossier; notes?: string }) {
  const lastNotes = (notes || "").split("\n").filter(Boolean).slice(-3);
  if (isEmptyDossier(dossier) && lastNotes.length === 0) {
    return <p className="mt-1.5 rounded-md bg-slate-50 px-2 py-1 text-xs text-muted">📋 Aucun renseignement saisi (ni formulaire, ni commentaire).</p>;
  }
  return (
    <div className="mt-1.5 space-y-1 rounded-md bg-amber-50 px-2 py-1.5 text-xs">
      {dossier.project ? (
        <>
          <p>
            📋 <strong>Projet</strong>
            {dossier.project.answeredAt ? <span className="text-muted"> ({day(dossier.project.answeredAt)})</span> : null} :{" "}
            {dossier.project.answers.map((a) => `${a.name} ${a.value.toLowerCase()}`).join(" · ") || "formulaire ouvert, sans réponse"}
          </p>
          {dossier.project.comment ? <p className="whitespace-pre-line rounded bg-white/70 px-1.5 py-1 italic">💬 « {dossier.project.comment} »</p> : null}
        </>
      ) : null}
      {dossier.guide ? (
        <p>
          📘 <strong>Guide</strong> :{" "}
          {[dossier.guide.terrain && `terrain ${dossier.guide.terrain.toLowerCase()}`, dossier.guide.start && `démarrage ${dossier.guide.start.toLowerCase()}`, dossier.guide.budget && `budget ${dossier.guide.budget.toLowerCase()}`, dossier.guide.heardFrom && `connu par ${dossier.guide.heardFrom}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
      {dossier.lead && !leadIsGuideEcho(dossier.lead) ? (
        <p className="whitespace-pre-line">
          📨 <strong>Demande de plans</strong> ({day(dossier.lead.createdAt)}
          {dossier.lead.plan ? `, ${dossier.lead.plan}` : ""}) : {leadText(dossier.lead) || "sans détail"}
        </p>
      ) : null}
      {lastNotes.length ? (
        <details>
          <summary className="cursor-pointer text-muted">Notes ({lastNotes.length} dernières lignes)</summary>
          <p className="mt-0.5 whitespace-pre-line text-foreground/80">{lastNotes.join("\n")}</p>
        </details>
      ) : null}
    </div>
  );
}
