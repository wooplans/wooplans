import config from "@/config/kit.json";

export type KitFiche = { code: string; label: string; source: string; r2Key: string; fileName: string };

export const KIT: { enabled: boolean; fiches: KitFiche[] } = config;

export function kitEnabled() {
  return KIT.enabled === true;
}

/** Fichier du kit : « guide » (Guide des maisons) ou le code d'une des 3 fiches démo, sans tenir compte de la casse. */
export function kitFiche(file: string) {
  return KIT.fiches.find((f) => f.code.toLowerCase() === file.toLowerCase()) ?? null;
}

/** Liens personnels du kit pour un achat (l'identifiant de l'achat fait office de clé). */
export function kitLinks(siteUrl: (path: string) => string, intentId: string) {
  return {
    guideUrl: siteUrl(`/api/kit/${intentId}/guide`),
    fiches: KIT.fiches.map((f) => ({ code: f.code, label: f.label, url: siteUrl(`/api/kit/${intentId}/${f.code}`) })),
  };
}
