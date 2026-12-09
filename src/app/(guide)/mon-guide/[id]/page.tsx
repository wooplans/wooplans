import type { Metadata } from "next";

/** Guide des maisons en page web (9 déc. 2026) : même page que l'extrait en ligne, en version guide. */
export { default } from "../../mon-extrait/[id]/page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Votre Guide WooPlans des maisons",
  description: "Nos villas et duplex avec leur budget de construction, à voir sur votre téléphone.",
  robots: { index: false, follow: false },
};
