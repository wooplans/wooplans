import { PageTitle } from "@/components/admin/ui";
import { WhatsappSendButton } from "@/components/admin/WhatsappSendButton";
import { requireAdmin } from "@/lib/auth";
import { formatFcfa } from "@/lib/plans";
import { noelBoard } from "@/lib/promo-noel";
import { NOEL_SEGMENT_LABEL, type NoelSegment } from "@/lib/promo-noel-rules";
import { skipNoel, undoNoel } from "./actions";

export const dynamic = "force-dynamic";

/** Cartes affichées à la fois : les suivantes remontent au fur et à mesure des envois. */
const PAGE = 30;
const time = (d: Date | string) => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" });

export default async function PromoNoelPage() {
  await requireAdmin();
  const { pending, sent, paid, sample, hidden, genukaDown } = await noelBoard();
  const count = (s: NoelSegment) => pending.filter((i) => i.segment === s).length;
  const total = paid.reduce((sum, s) => sum + s.amount, 0);

  return (
    <div className="space-y-6">
      <PageTitle title="Promo Noël" />

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ["À envoyer", pending.length],
          ["Envoyés", sent.length],
          ["Payés", paid.length],
        ].map(([label, n]) => (
          <div key={label} className="rounded-xl border border-outline bg-white p-3">
            <p className="text-2xl font-bold">{n}</p>
            <p className="text-xs text-muted">{label}</p>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted">
        Paniers : {count("panier")} · Extrait : {count("extrait")} · Guide : {count("guide")}. Les clients du catalogue sont déjà retirés.
      </p>
      <p className="rounded-xl bg-amber-50 p-3 text-sm">
        Seules les personnes qui ont déjà écrit au 653 sont affichées ({hidden} autres masquées). Envoyez par petites séries, avec des pauses.
      </p>
      {genukaDown ? <p className="text-sm font-semibold text-red-600">Historique WhatsApp incomplet pour le moment : rechargez la page.</p> : null}

      <details className="rounded-xl border border-outline bg-white p-3 text-sm">
        <summary className="cursor-pointer font-semibold">Voir le message</summary>
        <p className="mt-2 whitespace-pre-wrap">{sample}</p>
      </details>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {pending.slice(0, PAGE).map((i) => (
          <article key={i.key} className="rounded-xl border border-outline bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{i.name || "Sans nom"}</p>
                <p className="text-xs text-muted">+{i.phone} · {NOEL_SEGMENT_LABEL[i.segment]}</p>
                <p className="text-xs text-muted">Vous a écrit le {i.wroteAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Douala" })}</p>
              </div>
              <form action={skipNoel}>
                <input type="hidden" name="id" value={i.key} />
                <button className="text-xs text-muted underline">Retirer</button>
              </form>
            </div>
            <WhatsappSendButton waUrl={`https://wa.me/${i.phone}?text=${encodeURIComponent(i.message)}`} recordUrl={`/admin/promo-noel/noter?id=${i.key}`}>
              Envoyer la promo
            </WhatsappSendButton>
          </article>
        ))}
      </section>
      {pending.length === 0 ? <p className="font-semibold">Tout est envoyé 🎄</p> : null}
      {pending.length > PAGE ? <p className="text-sm text-muted">+ {pending.length - PAGE} autres : ils apparaissent au fur et à mesure.</p> : null}

      <section>
        <h2 className="mb-2 font-bold">Ont payé aujourd&apos;hui{paid.length ? ` · ${formatFcfa(total)}` : ""}</h2>
        {paid.length === 0 ? <p className="text-sm text-muted">Aucun paiement pour le moment.</p> : null}
        <ul className="space-y-1 text-sm">
          {paid.map((s, n) => (
            <li key={n} className="rounded-lg bg-emerald-50 px-3 py-2">
              <b>{s.name || s.email}</b> · {formatFcfa(s.amount)} · {time(s.occurredAt)}
              {s.contacted ? " · après votre message" : ""}
            </li>
          ))}
        </ul>
      </section>

      {sent.length ? (
        <details>
          <summary className="cursor-pointer font-bold">Envoyés ({sent.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {sent.map((i) => (
              <li key={i.key} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
                <span className="truncate">{i.name || `+${i.phone}`} · {time(i.mark!.at)}</span>
                <form action={undoNoel}>
                  <input type="hidden" name="id" value={i.key} />
                  <button className="text-xs text-muted underline">Pas envoyé</button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
