import Link from "next/link";

/**
 * Barre de recherche d'un prospect (formulaire GET : l'adresse garde le mot cherché, ?q=…). Fonctionne sans JavaScript.
 * `hidden` : autres paramètres de l'adresse à conserver.
 */
export function SearchBox({ q, path, placeholder = "Chercher un prospect : nom, numéro, email, code…", hidden = {}, count }: { q: string; path: string; placeholder?: string; hidden?: Record<string, string>; count?: number }) {
  return (
    <form action={path} method="get" role="search" className="mb-4 flex gap-2">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input
        type="search"
        name="q"
        defaultValue={q}
        placeholder={placeholder}
        aria-label="Chercher un prospect"
        autoComplete="off"
        className="input min-w-0 flex-1"
      />
      <button className="btn-primary shrink-0 py-2">Chercher</button>
      {q ? (
        <Link href={path} className="btn-ghost shrink-0 py-2">
          Effacer
        </Link>
      ) : null}
      {q && count !== undefined ? <span className="sr-only">{count} résultat(s)</span> : null}
    </form>
  );
}

/** Message sous la barre quand une recherche est en cours. */
export function SearchNote({ q, count }: { q: string; count: number }) {
  if (!q) return null;
  return (
    <p className="mb-4 text-sm text-muted">
      {count ? (
        <>
          <strong>{count}</strong> résultat{count > 1 ? "s" : ""} pour « {q} »
        </>
      ) : (
        <>Aucun résultat pour « {q} ».</>
      )}
    </p>
  );
}
