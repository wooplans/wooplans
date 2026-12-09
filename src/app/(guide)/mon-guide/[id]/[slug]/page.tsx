import type { Metadata } from "next";

export { default } from "../../../mon-extrait/[id]/[slug]/page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Votre Guide WooPlans des maisons", robots: { index: false, follow: false } };
