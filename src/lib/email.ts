import { getDb, schema } from "@/db";
import { randomId } from "@/lib/crypto";
import { CUSTOM_PLAN_OFFERS } from "@/lib/custom-plans";
import { formatFcfa } from "@/lib/plans";
import { getEnv, siteUrl } from "@/lib/env";

type SendInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: string;
  memberId?: string | null;
  leadId?: string | null;
  replyTo?: string;
  /** En-têtes supplémentaires (ex. List-Unsubscribe pour les emails automatiques). */
  headers?: Record<string, string>;
};

export async function sendEmail(input: SendInput) {
  const env = getEnv();
  const log = (status: "sent" | "failed" | "skipped", providerId?: string, error?: string) =>
    getDb()
      .insert(schema.emailLog)
      .values({
        id: randomId(),
        to: input.to,
        template: input.template,
        subject: input.subject,
        status,
        providerId: providerId ?? null,
        error: error ?? null,
        memberId: input.memberId ?? null,
        leadId: input.leadId ?? null,
      })
      .catch((e) => console.error("email_log insert failed", e));

  if (!env.RESEND_API_KEY) {
    console.warn(`RESEND_API_KEY absent : email "${input.template}" non envoyé à ${input.to}`);
    await log("skipped", undefined, "RESEND_API_KEY absent");
    return { ok: false as const, error: "RESEND_API_KEY absent" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
        reply_to: input.replyTo ?? (env.EMAIL_REPLY_TO || undefined),
        headers: input.headers,
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!response.ok) {
      await log("failed", undefined, data.message || `HTTP ${response.status}`);
      return { ok: false as const, error: data.message || `HTTP ${response.status}` };
    }
    await log("sent", data.id);
    return { ok: true as const, id: data.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await log("failed", undefined, message);
    return { ok: false as const, error: message };
  }
}

/* ─────────────── Gabarits ─────────────── */

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, bodyHtml: string, unsubscribe?: string) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#F5F7F9;font-family:Segoe UI,Arial,sans-serif;color:#1E2933">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0F5B59;padding:20px 28px;color:#fff;font-size:20px;font-weight:700">WOOPLANS</td></tr>
<tr><td style="padding:28px">
<h1 style="font-size:20px;margin:0 0 16px">${escape(title)}</h1>
${bodyHtml}
</td></tr>
<tr><td style="padding:16px 28px;background:#F5F7F9;color:#6B7280;font-size:12px">WOOPLANS · Plans de villas et duplex pour l'Afrique · <a href="${siteUrl()}" style="color:#0F5B59">wooplans.com</a>${
    unsubscribe ? `<br><a href="${unsubscribe}" style="color:#6B7280">Ne plus recevoir ces emails</a>` : ""
  }</td></tr>
</table></td></tr></table></body></html>`;
}

/** Bouton vert WhatsApp (emails de livraison : le client nous écrit en premier sur WhatsApp). */
function whatsappButton(href: string, label: string) {
  return `<p style="margin:16px 0 24px"><a href="${href}" style="background:#25D366;color:#fff;text-decoration:none;padding:14px 22px;border-radius:999px;font-weight:700;display:inline-block">${escape(label)}</a></p>`;
}

function button(href: string, label: string) {
  return `<p style="margin:24px 0"><a href="${href}" style="background:#F08A2E;color:#fff;text-decoration:none;padding:14px 22px;border-radius:999px;font-weight:700;display:inline-block">${escape(label)}</a></p>`;
}

type AccessEmailKind = "purchase" | "new_code" | "legacy" | "legacy_reminder" | "offre";

const ACCESS_EMAIL: Record<AccessEmailKind, { subject: string; intro: string }> = {
  // Offre « plan et devis + Catalogue Premium offert » : texte complété avec le modèle acheté (accessCodeEmail).
  offre: {
    subject: "Votre plan et devis + votre Catalogue Premium offert",
    intro: "Merci pour votre achat ! Tout se passe dans votre espace Premium en ligne.",
  },
  purchase: {
    subject: "Votre accès au Catalogue Premium WOOPLANS",
    intro: "Merci pour votre achat ! Votre Catalogue Premium est prêt : tout se passe dans votre espace Premium en ligne.",
  },
  new_code: {
    subject: "Votre nouveau code d'accès WOOPLANS Premium",
    intro: "Voici votre nouveau code d'accès à l'espace Premium. L'ancien code ne fonctionne plus.",
  },
  legacy: {
    subject: "Nouveau : votre Catalogue Premium WOOPLANS est en ligne",
    intro: "Vous avez acheté le Catalogue Premium WOOPLANS : il est désormais en ligne, dans un espace Premium qui vous est réservé. Voici vos accès personnels.",
  },
  legacy_reminder: {
    subject: "Rappel : votre espace Premium WOOPLANS vous attend",
    intro: "Vous n'avez pas encore ouvert votre espace Premium WOOPLANS, où se trouve désormais le Catalogue Premium que vous avez acheté. Voici un nouveau code d'accès (il remplace le précédent) : un clic sur le bouton suffit pour entrer.",
  },
};

const PREMIUM_FEATURES = [
  "Tous les modèles de villas et duplex, avec rendus 3D, distributions cotées et devis détaillé par lot",
  "La fiche PDF de chaque modèle, à télécharger une par une : bouton « Fiche PDF » sur la page du modèle, ou rubrique « Téléchargements »",
  "Vos favoris et le comparateur de modèles",
  "Les nouveaux modèles, ajoutés automatiquement",
];

/**
 * Email des accès Premium. Le bouton ouvre la page de connexion déjà remplie :
 * email dans l'adresse, code dans le fragment (#code=…), qui n'est jamais envoyé au serveur.
 */
export function accessCodeEmail(params: {
  name?: string | null;
  email: string;
  code: string;
  kind?: AccessEmailKind;
  /** Offre : modèle acheté, qui attend le membre dans « Fiches PDF ». */
  plan?: { code: string; name: string };
}) {
  const base = ACCESS_EMAIL[params.kind ?? "purchase"];
  const subject = params.plan ? `Votre plan et devis ${params.plan.code} + votre Catalogue Premium offert` : base.subject;
  const intro = params.plan
    ? `Merci pour votre achat ! Le plan et devis du modèle ${params.plan.code} vous attend dans votre espace Premium, rubrique « Fiches PDF », prêt à télécharger. Le Catalogue Premium vous est offert : comparez-le avec tous nos autres modèles.`
    : base.intro;
  const hello = params.name ? `Bonjour ${escape(params.name)},` : "Bonjour,";
  // Offre : la connexion mène directement aux fiches PDF, où le modèle acheté attend le membre.
  const suite = params.plan ? "&suite=%2Fespace-premium%2Ftelechargements" : "";
  const loginUrl = siteUrl(`/connexion?email=${encodeURIComponent(params.email)}${suite}#code=${encodeURIComponent(params.code)}`);
  const features = PREMIUM_FEATURES.map((f) => `<li style="margin:0 0 6px">${escape(f)}</li>`).join("");
  const html = layout(subject, `<p>${hello}</p><p>${escape(intro)}</p>
${button(loginUrl, params.plan ? "Télécharger mon plan et devis" : "Ouvrir mon espace Premium")}
<p style="color:#6B7280;font-size:13px;margin-top:-8px">Le bouton ouvre la page de connexion avec vos identifiants déjà remplis : il suffit d'appuyer sur « Se connecter ».</p>
<p style="margin:20px 0 6px;color:#6B7280">Votre identifiant</p><p style="margin:0;font-weight:700">${escape(params.email)}</p>
<p style="margin:16px 0 6px;color:#6B7280">Votre code d'accès</p>
<p style="margin:0;font-size:28px;letter-spacing:6px;font-weight:800;color:#0F5B59">${escape(params.code)}</p>
<p style="margin:24px 0 8px;font-weight:700">Dans votre espace Premium</p>
<ul style="margin:0;padding-left:20px">${features}</ul>
<p style="color:#6B7280;font-size:13px;margin-top:24px">Ce code est personnel, gardez-le pour vous. Perdu ? Demandez-en un nouveau depuis la page de connexion.</p>`);
  const text = [
    `${hello}`,
    intro,
    `Ouvrir mon espace Premium (identifiants déjà remplis) : ${loginUrl}`,
    `Identifiant : ${params.email}\nCode d'accès : ${params.code}`,
    `Dans votre espace Premium :\n${PREMIUM_FEATURES.map((f) => `- ${f}`).join("\n")}`,
    "Ce code est personnel. Perdu ? Demandez-en un nouveau depuis la page de connexion.",
  ].join("\n\n");
  return { subject, html, text };
}

/** Offre aux clients, ajoutée à l'email de livraison du plan et devis. */
export type UpsellEmail = {
  code: string;
  /** « 4 900 FCFA » */
  price: string;
  /** « 14 900 FCFA » */
  fullPrice: string;
  /** « dimanche 9 novembre à 14h32 » */
  deadline: string;
  catalogueUrl: string;
  guideUrl: string;
  guideImage: string;
  plans: (DigestPlan & { buyUrl: string })[];
};

function upsellBlock(u: UpsellEmail) {
  const cards = u.plans
    .map(
      (pl) => `<tr><td style="padding:0 0 16px">
<a href="${pl.buyUrl}" style="text-decoration:none;color:#1E2933">${
        pl.image ? `<img src="${pl.image}" alt="" width="456" style="display:block;width:100%;max-width:456px;height:auto;border-radius:12px">` : ""
      }<p style="margin:8px 0 2px;font-weight:700">${escape(pl.name)}</p><p style="margin:0;color:#6B7280;font-size:13px">${escape(pl.details)}${pl.budget ? ` · ${escape(pl.budget)}` : ""}</p>
<p style="margin:6px 0 0;font-weight:700;color:#C75B3A">${escape(u.price)} au lieu de <s>${escape(u.fullPrice)}</s> →</p></a></td></tr>`,
    )
    .join("");
  return `<div style="margin:28px 0 8px;padding:20px;border:2px solid #F08A2E;border-radius:16px;background:#FFF7EF">
<p style="margin:0;font-size:13px;font-weight:700;letter-spacing:1px;color:#C75B3A;text-transform:uppercase">Offre réservée aux clients · 24 h seulement</p>
<p style="margin:8px 0 0;font-size:20px;font-weight:800">Chaque plan et devis supplémentaire à ${escape(u.price)} au lieu de ${escape(u.fullPrice)}</p>
<p style="margin:8px 0 0">Vous hésitez encore entre plusieurs modèles ? Comparez-les avec leurs plans et devis détaillés pour seulement ${escape(u.price)} chacun. Prenez-en autant que vous voulez.</p>
<div style="margin:16px 0;padding:14px;border:2px dashed #0F5B59;border-radius:12px;text-align:center;background:#fff"><p style="margin:0;color:#6B7280;font-size:13px">Votre code</p><p style="margin:4px 0 0;font-size:28px;font-weight:800;letter-spacing:4px;color:#0F5B59">${escape(u.code)}</p><p style="margin:4px 0 0;font-size:14px;font-weight:700;color:#C75B3A">⏳ Offre valable jusqu'au ${escape(u.deadline)} (heure du Cameroun)</p></div>
<p style="margin:0 0 12px;font-weight:700">Modèles proches du vôtre :</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table>
${button(u.catalogueUrl, "Voir tous les modèles à prix réduit")}
<p style="margin:0;font-weight:700">Comment utiliser le code ?</p>
<p style="margin:4px 0 10px;font-size:14px">Ouvrez un modèle depuis ce mail : le code est déjà appliqué, il ne reste qu'à payer. Sinon, sur la fiche du modèle, touchez « Recevoir mon plan et devis », puis « Code promo », et tapez ${escape(u.code)}.</p>
<a href="${u.guideUrl}"><img src="${u.guideImage}" alt="Les étapes pour saisir le code promo" width="456" style="display:block;width:100%;max-width:456px;height:auto;border-radius:12px;border:1px solid #E5E7EB"></a>
</div>`;
}

function upsellText(u: UpsellEmail) {
  return [
    `OFFRE RÉSERVÉE AUX CLIENTS, 24 H SEULEMENT : chaque plan et devis supplémentaire à ${u.price} au lieu de ${u.fullPrice}.`,
    `Votre code : ${u.code}, valable jusqu'au ${u.deadline} (heure du Cameroun).`,
    `Modèles proches du vôtre :\n${u.plans.map((pl) => `- ${pl.name} (${pl.details}) : ${pl.buyUrl}`).join("\n")}`,
    `Tous les modèles avec votre code : ${u.catalogueUrl}`,
    `Comment utiliser le code (avec captures d'écran) : ${u.guideUrl}`,
  ].join("\n\n");
}

/**
 * Livraison du plan et devis d'un modèle : lien de téléchargement personnel, offre aux clients
 * (plans supplémentaires avec le code, 24 h) et WhatsApp des architectes.
 */
export function planDevisEmail(params: {
  name?: string | null;
  planName: string;
  planCode: string;
  downloadUrl: string;
  upsell?: UpsellEmail | null;
  /** Fiche en 2 étapes : prix réduit des plans complets (étape 2) pour cet acheteur, rappelé dans l'email. */
  etape2Price?: number | null;
  /** Bonus de l'étape 1 : 5 plans et devis de la catégorie (villas ou duplex). */
  bonus?: { url: string; label: string; count: number; codes?: string[] } | null;
}) {
  const etape2 = params.etape2Price ? `${params.etape2Price.toLocaleString("fr-FR").replace(/ | /g, " ")} FCFA` : null;
  const subject = params.upsell
    ? `Votre plan et devis ${params.planCode} + votre code ${params.upsell.code} (24 h)`
    : `Votre plan et devis du modèle ${params.planCode}`;
  const hello = params.name ? `Bonjour ${escape(params.name)},` : "Bonjour,";
  const whatsapp = `https://wa.me/${getEnv().WHATSAPP_NUMBER}?text=${encodeURIComponent(`Bonjour WOOPLANS, j'ai téléchargé le plan et devis du modèle ${params.planCode} et je souhaite parler de mon projet.`)}`;
  const html = layout(subject, `<p>${hello}</p><p>Merci pour votre achat. Le plan et devis du modèle <strong>${escape(params.planName)}</strong> (réf. ${escape(params.planCode)}) est prêt : plan de distribution avec les dimensions, surfaces des pièces, terrain minimum estimé et devis détaillé.</p>
${button(params.downloadUrl, "Télécharger mon plan et devis")}
<p style="color:#6B7280;font-size:13px;margin-top:-8px">Ce lien est personnel. Le document est marqué à votre nom.</p>
${params.bonus ? `<p style="margin-top:24px;font-weight:700">🎁 Votre bonus : ${params.bonus.count} plans et devis de ${escape(params.bonus.label)} offerts</p><p>${params.bonus.codes?.length ? `Modèles ${escape(params.bonus.codes.join(", "))} : ` : ""}plan de distribution, devis détaillé et taille de terrain, pour comparer avant de choisir.</p>${button(params.bonus.url, "Télécharger mon bonus")}` : ""}
${params.upsell ? upsellBlock(params.upsell) : ""}
${
    etape2
      ? `<p style="margin-top:24px;font-weight:700">Étape 2 : vos plans complets à ${etape2}</p>
<p>Étudiez le plan en famille et notez ce que vous voulez changer : une chambre en plus, un garage, la taille de votre terrain… Envoyez-le à nos architectes sur WhatsApp : ils adaptent ce modèle et réalisent vos plans complets. En tant qu'acheteur du plan et devis, vous les payez ${etape2}.</p>`
      : `<p style="margin-top:24px;font-weight:700">Des modifications à faire ?</p>
<p>Écrivez à nos architectes sur WhatsApp : une chambre en plus, un garage, la taille de votre terrain… Ils adaptent ce modèle à votre terrain et réalisent vos plans complets, à prix fixe. La dernière partie de votre PDF détaille tout ce qui est livré.</p>`
  }
${button(whatsapp, "Discuter sur WhatsApp")}`);
  const text = [
    hello,
    `Merci pour votre achat. Le plan et devis du modèle ${params.planName} (réf. ${params.planCode}) est prêt.`,
    `Télécharger : ${params.downloadUrl}`,
    "Ce lien est personnel. Le document est marqué à votre nom.",
    ...(params.bonus ? [`Votre bonus, ${params.bonus.count} autres ${params.bonus.label} en PDF : ${params.bonus.url}`] : []),
    ...(params.upsell ? [upsellText(params.upsell)] : []),
    `Des modifications à faire ? Écrivez à nos architectes sur WhatsApp : ${whatsapp}`,
    etape2
      ? `Étape 2 : nos architectes adaptent ce modèle à votre terrain et réalisent vos plans complets. En tant qu'acheteur du plan et devis, vous les payez ${etape2}.`
      : "Nos architectes adaptent ce modèle à votre terrain et réalisent vos plans complets, à prix fixe : tout est détaillé dans votre PDF.",
  ].join("\n\n");
  return { subject, html, text };
}

/**
 * Offre aux clients envoyée aux anciens acheteurs du plan et devis (envoi lancé depuis l'admin) :
 * code, date limite (24 h après l'envoi), modèles du même type que celui acheté, capture des étapes.
 */
export function upsellCampaignEmail(p: { name?: string | null; planCode: string; upsell: UpsellEmail; unsubscribe: string }) {
  const subject = `Votre code ${p.upsell.code} : vos prochains plans et devis à ${p.upsell.price} (24 h)`;
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const body = `<p>${hello}</p><p>Vous avez acheté le plan et devis du modèle <strong>${escape(p.planCode)}</strong> chez WOOPLANS. Merci pour votre confiance !</p>
<p>Bonne nouvelle : en tant que client, vous pouvez obtenir tous nos autres plans et devis à prix réduit avec votre code ${escape(p.upsell.code)}. Profitez-en vite pour télécharger les modèles qui vous intéressent : l'offre dure 24 h.</p>
${upsellBlock(p.upsell)}
<p style="color:#6B7280;font-size:14px">Une question ? Répondez simplement à cet email.</p>`;
  const text = [
    p.name ? `Bonjour ${p.name},` : "Bonjour,",
    `Vous avez acheté le plan et devis du modèle ${p.planCode} chez WOOPLANS. Merci pour votre confiance !`,
    upsellText(p.upsell),
    `Ne plus recevoir ces offres : ${p.unsubscribe}`,
  ].join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

export function adminSaleEmail(params: { email: string; name?: string | null; amount: number; product: string }) {
  const subject = `Nouvelle vente : ${params.product} (${params.amount.toLocaleString("fr-FR")} FCFA)`;
  const html = layout(subject, `<p>${escape(params.name || "Client")} — ${escape(params.email)}</p>${button(siteUrl("/admin/ventes"), "Voir les ventes")}`);
  return { subject, html, text: `${subject}\n${params.name || ""} ${params.email}` };
}

export function leadFollowUpEmail(params: { name: string; subject: string; message: string }) {
  const paragraphs = params.message
    .split(/\n{2,}/)
    .map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const whatsapp = `https://wa.me/${getEnv().WHATSAPP_NUMBER}`;
  const html = layout(params.subject, `<p>Bonjour ${escape(params.name)},</p>${paragraphs}${button(whatsapp, "Répondre sur WhatsApp")}`);
  return { subject: params.subject, html, text: `Bonjour ${params.name},\n\n${params.message}\n\nWhatsApp : ${whatsapp}` };
}

/** Contenu du Catalogue Premium, repris dans les relances et la séquence de bienvenue. */
function catalogueBenefits(planCount: number) {
  return [
    `${planCount > 0 ? `${planCount} modèles` : "Tous les modèles"} de villas et duplex, avec rendus 3D`,
    "Les distributions cotées de chaque niveau",
    "Le devis détaillé par lot pour estimer votre budget",
    "La fiche PDF de chaque modèle à télécharger",
    "Les nouveaux modèles ajoutés automatiquement",
  ];
}

function bulletList(items: string[]) {
  return `<ul style="padding-left:20px">${items.map((b) => `<li style="margin:0 0 6px">${escape(b)}</li>`).join("")}</ul>`;
}

/* ─────────────── Relances prospects du catalogue ─────────────── */

export type ProspectEmailParams = {
  kind: "help" | "value" | "offer" | "last";
  name?: string | null;
  lastEvent: "abandoned" | "failed" | "started";
  checkoutUrl: string;
  whatsappUrl: string;
  price: string;
  planCount: number;
  discountCode?: string;
  discountLabel?: string;
  unsubscribe: string;
};

/** Les 4 emails de la séquence. Aucune fausse urgence : pas de date d'expiration inventée. */
export function prospectEmail(p: ProspectEmailParams) {
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const helloText = p.name ? `Bonjour ${p.name},` : "Bonjour,";
  const offer = p.discountCode
    ? `<div style="margin:20px 0;padding:16px;border:2px dashed #F08A2E;border-radius:12px;text-align:center"><p style="margin:0;color:#6B7280">${escape(p.discountLabel || "Votre réduction")}</p><p style="margin:6px 0 0;font-size:26px;font-weight:800;letter-spacing:4px;color:#0F5B59">${escape(p.discountCode)}</p><p style="margin:6px 0 0;font-size:13px;color:#6B7280">À saisir dans le champ « code promo » au moment du paiement.</p></div>`
    : "";
  const offerText = p.discountCode ? `${p.discountLabel || "Réduction"} : code ${p.discountCode}, à saisir au moment du paiement.` : "";
  const help = `<p style="color:#6B7280;font-size:14px">Une question ou un souci de paiement ? <a href="${p.whatsappUrl}" style="color:#0F5B59;font-weight:600">Écrivez-nous sur WhatsApp</a>, nous répondons rapidement.</p>`;
  const benefits = catalogueBenefits(p.planCount);
  const list = bulletList(benefits);

  let subject: string;
  let body: string;
  let text: string;
  if (p.kind === "help") {
    const failed = p.lastEvent === "failed";
    subject = failed ? "Votre paiement n'a pas abouti : on vous aide" : "Votre Catalogue Premium vous attend";
    const intro = failed
      ? "Votre paiement du Catalogue Premium WOOPLANS n'a pas abouti. Cela arrive souvent avec le Mobile Money : solde insuffisant, validation non confirmée sur le téléphone ou réseau lent."
      : "Vous avez commencé à commander le Catalogue Premium WOOPLANS, mais le paiement n'a pas été finalisé.";
    const tips = failed
      ? `<p>Pour réessayer :</p><ul style="padding-left:20px"><li>vérifiez votre solde Mobile Money et gardez votre téléphone à portée pour valider ;</li><li>ou choisissez un autre moyen de paiement (autre opérateur, carte bancaire).</li></ul>`
      : "<p>Vous pouvez reprendre votre commande en un clic :</p>";
    body = `<p>${hello}</p><p>${escape(intro)}</p>${tips}${button(p.checkoutUrl, "Reprendre mon paiement")}<p>Prix : <strong>${escape(p.price)}</strong>, paiement unique, accès à vie.</p>${help}`;
    text = `${helloText}\n\n${intro}\n\nReprendre mon paiement : ${p.checkoutUrl}\n\nPrix : ${p.price}, paiement unique, accès à vie.\nWhatsApp : ${p.whatsappUrl}`;
  } else if (p.kind === "value") {
    subject = "Ce que vous débloquez avec le Catalogue Premium";
    body = `<p>${hello}</p><p>Choisir le bon plan, c'est la première étape de votre construction. Le Catalogue Premium WOOPLANS vous donne accès à :</p>${list}${button(p.checkoutUrl, "Obtenir le Catalogue Premium")}<p>Prix : <strong>${escape(p.price)}</strong>, paiement unique, accès à vie.</p>${help}`;
    text = `${helloText}\n\nLe Catalogue Premium WOOPLANS vous donne accès à :\n${benefits.map((b) => `- ${b}`).join("\n")}\n\n${p.checkoutUrl}\nPrix : ${p.price}.`;
  } else if (p.kind === "offer") {
    subject = p.discountLabel ? `Un geste pour vous : ${p.discountLabel}` : "Votre Catalogue Premium vous attend toujours";
    body = `<p>${hello}</p><p>Vous n'avez pas encore finalisé votre Catalogue Premium. Pour vous aider à faire le pas, voici un code de réduction :</p>${offer}${button(p.checkoutUrl, "Profiter de la réduction")}${list}${help}`;
    text = `${helloText}\n\nVous n'avez pas encore finalisé votre Catalogue Premium. ${offerText}\n\n${p.checkoutUrl}`;
  } else {
    subject = "Dernier rappel pour votre Catalogue Premium";
    body = `<p>${hello}</p><p>C'est notre dernier message à ce sujet. Si vous préparez la construction de votre maison, le Catalogue Premium vous fera gagner du temps pour choisir votre plan et estimer votre budget.</p>${offer}${button(p.checkoutUrl, "Obtenir le Catalogue Premium")}${help}`;
    text = `${helloText}\n\nC'est notre dernier message à ce sujet. ${offerText}\n\n${p.checkoutUrl}`;
  }
  return { subject, html: layout(subject, body, p.unsubscribe), text: `${text}\n\nNe plus recevoir ces emails : ${p.unsubscribe}` };
}

/* ─────────────── Relance des offres « plan et devis + Catalogue Premium offert » ─────────────── */

export type OffreRelanceParams = {
  kind: "help" | "value" | "faq" | "last";
  name?: string | null;
  /** Paiement échoué (sinon abandonné). */
  failed: boolean;
  plan: { code: string; name: string } | null;
  /** Prix de l'offre tentée, en FCFA. */
  price: number | null;
  /** Fiche du modèle, formulaire d'achat ouvert (et code de réduction rempli pour le dernier email). */
  checkoutUrl: string;
  whatsappUrl: string;
  planCount: number;
  /** Dernier email : réduction (code Chariow, montant, nouveau prix). */
  discount: { code: string; amount: number; newPrice: number } | null;
  unsubscribe: string;
};

/**
 * 4 emails après un paiement abandonné ou échoué d'une offre sur une fiche modèle : aide au paiement, contenu de
 * l'offre, réponses aux questions, puis dernier message avec la réduction. Jamais d'échéance inventée.
 */
export function offreRelanceEmail(p: OffreRelanceParams) {
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const helloText = p.name ? `Bonjour ${p.name},` : "Bonjour,";
  const model = p.plan ? `du modèle ${p.plan.code}` : "de votre modèle";
  const modelHtml = p.plan ? `du modèle <strong>${escape(p.plan.name)}</strong>` : "de votre modèle";
  const others = p.planCount > 1 ? `${p.planCount - 1} autres plans et devis` : "tous nos autres plans et devis";
  const price = p.price ? formatFcfa(p.price) : null;
  const priceLine = price ? `<p>Prix actuel : <strong>${escape(price)}</strong>, paiement unique par Mobile Money ou carte.</p>` : "";
  const priceText = price ? `Prix actuel : ${price}, paiement unique par Mobile Money ou carte.` : "";
  const contents = [
    "Le plan de distribution avec toutes les dimensions",
    "Le devis détaillé, de la fondation aux finitions",
    `En bonus : le Catalogue Premium offert, ${others} pour comparer`,
  ];
  const help = `<p style="color:#6B7280;font-size:14px">Une question ou un souci de paiement ? <a href="${p.whatsappUrl}" style="color:#0F5B59;font-weight:600">Écrivez-nous sur WhatsApp</a>, nous répondons rapidement.</p>`;
  const helpText = `Une question ? WhatsApp : ${p.whatsappUrl}`;

  let subject: string;
  let body: string;
  let text: string;
  if (p.kind === "help") {
    subject = p.failed ? "Votre paiement n'a pas abouti : on vous aide" : `Votre plan et devis ${model} vous attend`;
    const intro = p.failed
      ? `Votre paiement du plan et devis ${model} n'a pas abouti. Cela arrive souvent avec le Mobile Money : solde insuffisant, validation non confirmée sur le téléphone ou réseau lent.`
      : `Vous avez commencé à commander le plan et devis ${model}, mais le paiement n'a pas été finalisé.`;
    const tips = p.failed
      ? `<p>Pour réessayer :</p><ul style="padding-left:20px"><li>vérifiez votre solde et gardez votre téléphone à portée pour valider ;</li><li>ou choisissez un autre moyen de paiement (autre opérateur, carte bancaire).</li></ul>`
      : "<p>Vos informations sont gardées : reprenez en un clic.</p>";
    body = `<p>${hello}</p><p>${escape(intro)}</p>${tips}${button(p.checkoutUrl, "Reprendre mon achat")}${bulletList(contents)}${priceLine}${help}`;
    text = `${helloText}\n\n${intro}\n\nReprendre mon achat : ${p.checkoutUrl}\n\n${contents.map((c) => `- ${c}`).join("\n")}\n${priceText}\n${helpText}`;
  } else if (p.kind === "value") {
    subject = `Ce que vous recevez avec le plan et devis ${model}`;
    body = `<p>${hello}</p><p>Avant de construire, deux questions comptent : la maison vous convient-elle, et combien va-t-elle coûter ? Le plan et devis ${modelHtml} y répond :</p>${bulletList(contents)}<p>Dès le paiement, vous entrez dans votre espace Premium : votre plan y est prêt à télécharger, et vous pouvez le comparer avec tous les autres modèles avant de vous décider.</p>${button(p.checkoutUrl, "Obtenir mon plan et devis")}${priceLine}${help}`;
    text = `${helloText}\n\nLe plan et devis ${model} :\n${contents.map((c) => `- ${c}`).join("\n")}\n\nDès le paiement, votre plan vous attend dans votre espace Premium.\n\n${p.checkoutUrl}\n${priceText}`;
  } else if (p.kind === "faq") {
    subject = "Vos questions sur le plan et devis";
    const faq: [string, string][] = [
      ["Comment je reçois mon plan ?", "Tout de suite après le paiement : vous êtes connecté à votre espace Premium, votre plan et devis y est prêt à télécharger. Vous recevez aussi vos accès par email."],
      ["Le devis est-il adapté à mon pays ?", "C'est un devis estimatif poste par poste (fondation, élévation, toiture, finitions…) qui vous donne l'ordre de grandeur de votre budget avant d'aller voir un entrepreneur."],
      ["Puis-je faire modifier le plan ?", "Oui. Nos architectes adaptent le modèle à votre terrain et à vos besoins, et réalisent les plans complets pour la construction. Écrivez-nous sur WhatsApp pour en parler."],
      ["À quoi sert le Catalogue Premium offert ?", `À comparer : il réunit ${others}. Si un autre modèle vous convient mieux, vous le voyez avant de lancer votre projet.`],
    ];
    body = `<p>${hello}</p><p>Voici les réponses aux questions qu'on nous pose le plus souvent avant de commander :</p>${faq
      .map(([q, a]) => `<p style="margin:16px 0 4px;font-weight:700">${escape(q)}</p><p style="margin:0">${escape(a)}</p>`)
      .join("")}${button(p.checkoutUrl, "Obtenir mon plan et devis")}${priceLine}${help}`;
    text = `${helloText}\n\n${faq.map(([q, a]) => `${q}\n${a}`).join("\n\n")}\n\n${p.checkoutUrl}\n${priceText}\n${helpText}`;
  } else {
    const d = p.discount;
    subject = d ? `${formatFcfa(d.amount)} de réduction sur votre plan et devis` : `Dernier message au sujet de votre plan et devis`;
    const offer = d
      ? `<div style="margin:20px 0;padding:16px;border:2px dashed #F08A2E;border-radius:12px;text-align:center"><p style="margin:0;color:#6B7280">${escape(formatFcfa(d.amount))} de réduction${price ? ` : <s>${escape(price)}</s>` : ""}</p><p style="margin:6px 0 0;font-size:30px;font-weight:800;color:#0F5B59">${escape(formatFcfa(d.newPrice))}</p><p style="margin:8px 0 0;font-size:13px;color:#6B7280">Code <strong style="letter-spacing:2px">${escape(d.code)}</strong>, déjà rempli quand vous ouvrez le lien ci-dessous.</p></div>`
      : "";
    const offerText = d ? `${formatFcfa(d.amount)} de réduction : ${formatFcfa(d.newPrice)} au lieu de ${price ?? ""} avec le code ${d.code} (déjà rempli dans le lien).` : "";
    body = `<p>${hello}</p><p>C'est notre dernier message à ce sujet. Si vous préparez la construction de votre maison, le plan et devis ${modelHtml} vous aidera à valider le modèle et à estimer votre budget${d ? ". Pour vous aider à faire le pas :" : "."}</p>${offer}${button(p.checkoutUrl, d ? "Profiter de la réduction" : "Obtenir mon plan et devis")}${bulletList(contents)}${help}`;
    text = `${helloText}\n\nC'est notre dernier message à ce sujet. ${offerText}\n\n${p.checkoutUrl}\n${helpText}`;
  }
  return { subject, html: layout(subject, body, p.unsubscribe), text: `${text}\n\nNe plus recevoir ces emails : ${p.unsubscribe}` };
}

/**
 * Relance du plan et devis de l'étape 1 (fiche en 2 étapes) après un paiement abandonné ou échoué. Décision de Tao du
 * 2 déc. 2026 : 2 emails qui mettent l'accent sur le bonus (5 plans et devis offerts aujourd'hui, comme sur la fiche) :
 * 1) aide au paiement + le bonus qui attend (1 h) ; 2) dernier rappel du bonus (24 h).
 */
export function etape1RelanceEmail(p: {
  kind: "help" | "last";
  name?: string | null;
  failed: boolean;
  plan: { code: string; name: string } | null;
  price: number;
  anchorPrice?: number | null;
  bonus: { count: number; label: string; value: number; plans: { code: string; bedrooms: number; surface: number; image: string | null }[] } | null;
  checkoutUrl: string;
  whatsappUrl: string;
  unsubscribe: string;
}) {
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const helloText = p.name ? `Bonjour ${p.name},` : "Bonjour,";
  const model = p.plan ? `du modèle ${p.plan.code}` : "de votre modèle";
  const price = formatFcfa(p.price);
  const anchor = p.anchorPrice && p.anchorPrice > p.price ? formatFcfa(p.anchorPrice) : null;
  const priceHtml = `<p>Prix : <strong>${escape(price)}</strong>${anchor ? ` au lieu de <s>${escape(anchor)}</s>` : ""}, paiement unique par Mobile Money ou carte. PDF sur votre téléphone dès le paiement.</p>`;
  const help = `<p style="color:#6B7280;font-size:14px">Un souci de paiement ou une question ? <a href="${p.whatsappUrl}" style="color:#0F5B59;font-weight:600">Écrivez-nous sur WhatsApp</a>, nous répondons rapidement.</p>`;
  const helpText = `Un souci ou une question ? WhatsApp : ${p.whatsappUrl}`;
  const b = p.bonus;
  const bonusTitle = b ? `${b.count} plans et devis de ${b.label} offerts` : "";
  const bonusHtml = b
    ? `<div style="margin:20px 0;padding:16px;border:2px dashed #E7C36C;border-radius:12px;background:#FFFBEB">
<p style="margin:0;font-weight:800;font-size:17px">🎁 + ${escape(bonusTitle)} avec votre plan et devis</p>
<p style="margin:6px 0 0">Plan de distribution, devis détaillé et taille de terrain, comme votre plan : d'une valeur de <strong>${escape(formatFcfa(b.value))}</strong>. Offerts aujourd'hui jusqu'à 23h59.</p>
${
  b.plans.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;width:100%">${b.plans
        .map(
          (m) =>
            `<tr><td style="padding:4px 10px 4px 0;width:96px">${m.image ? `<img src="${m.image}" width="96" height="64" alt="${escape(m.code)}" style="display:block;border-radius:6px;object-fit:cover">` : ""}</td><td style="padding:4px 0;font-size:14px"><strong>${escape(m.code)}</strong> · ${m.bedrooms} chambres · ${m.surface} m² <span style="color:#B45309;font-weight:700">OFFERT</span></td></tr>`,
        )
        .join("")}</table>`
    : ""
}
</div>`
    : "";
  const bonusText = b ? `\n🎁 + ${bonusTitle} (valeur ${formatFcfa(b.value)}), offerts aujourd'hui jusqu'à 23h59${b.plans.length ? ` : ${b.plans.map((m) => m.code).join(", ")}` : ""}.\n` : "";
  let subject: string;
  let body: string;
  let text: string;
  if (p.kind === "help") {
    subject = b
      ? p.failed
        ? `Paiement non abouti : vos ${b.count} plans offerts vous attendent`
        : `Votre plan et devis ${p.plan ? p.plan.code : ""} + ${b.count} plans offerts vous attendent`.replace("  ", " ")
      : p.failed
        ? "Votre paiement n'a pas abouti : on vous aide"
        : `Votre plan et devis ${model} vous attend`;
    const intro = p.failed
      ? `Votre paiement du plan et devis ${model} n'a pas abouti. Cela arrive souvent avec le Mobile Money : solde insuffisant, validation non confirmée sur le téléphone ou réseau lent.`
      : `Vous avez commencé à commander le plan et devis ${model}, mais le paiement n'a pas été finalisé.`;
    const tips = p.failed
      ? `<p>Pour réessayer :</p><ul style="padding-left:20px"><li>vérifiez votre solde et gardez votre téléphone à portée pour valider ;</li><li>ou choisissez un autre moyen de paiement (autre opérateur, carte bancaire).</li></ul>`
      : "<p>Reprenez en un clic, vos informations sont gardées.</p>";
    body = `<p>${hello}</p><p>${escape(intro)}</p>${bonusHtml}${tips}${button(p.checkoutUrl, b ? "Reprendre mon achat + mes plans offerts" : "Reprendre mon achat")}${priceHtml}${help}`;
    text = `${helloText}\n\n${intro}\n${bonusText}\nReprendre mon achat : ${p.checkoutUrl}\nPrix : ${price}\n${helpText}`;
  } else {
    subject = b ? `Dernier rappel : vos ${b.count} plans offerts` : "Dernier message au sujet de votre plan et devis";
    const intro = b
      ? `Petit rappel : avec le plan et devis ${model}, nous vous offrons aujourd'hui ${b.count} autres plans et devis de ${b.label}, pour comparer avant de choisir votre maison.`
      : `C'est notre dernier message à ce sujet. Si vous préparez la construction de votre maison, le plan et devis ${model} vous aidera à valider le modèle et à connaître son coût avant de vous lancer.`;
    body = `<p>${hello}</p><p>${escape(intro)}</p>${bonusHtml}${bulletList(["Le plan avec les dimensions de chaque pièce", "Le coût de construction, poste par poste", "La taille de terrain qu'il vous faut"])}${button(p.checkoutUrl, b ? "Je prends mon plan + mes plans offerts" : "Télécharger mon plan et devis")}${priceHtml}${help}`;
    text = `${helloText}\n\n${intro}\n${bonusText}\n${p.checkoutUrl}\nPrix : ${price}\n${helpText}`;
  }
  return { subject, html: layout(subject, body, p.unsubscribe), text: `${text}\n\nNe plus recevoir ces emails : ${p.unsubscribe}` };
}

/* ─────────────── Plan et devis offert, puis séquence de bienvenue ─────────────── */

/** Cadeau : le plan et devis du modèle choisi, avec le lien de téléchargement personnel. */
export function giftPlanEmail(p: {
  name?: string | null;
  planName: string;
  planCode: string;
  downloadUrl: string;
  catalogueUrl: string;
  price: string;
  planCount: number;
  unsubscribe: string;
}) {
  const subject = `Votre plan et devis gratuit du modèle ${p.planCode}`;
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const models = p.planCount > 0 ? `nos ${p.planCount} modèles` : "tous nos modèles";
  const body = `<p>${hello}</p><p>Voici le plan et devis du modèle <strong>${escape(p.planName)}</strong> (réf. ${escape(p.planCode)}) : plan de distribution avec les dimensions, surfaces des pièces, terrain minimum estimé et devis détaillé.</p>
${button(p.downloadUrl, "Télécharger mon plan et devis")}
<p style="color:#6B7280;font-size:13px;margin-top:-8px">Ce lien est personnel. Le document est marqué à votre nom.</p>
<p>Si vous voulez comparer avec d'autres modèles, le <a href="${p.catalogueUrl}" style="color:#0F5B59">Catalogue Premium</a> réunit le plan et devis de ${escape(models)} (${escape(p.price)}, paiement unique).</p>`;
  const text = [
    p.name ? `Bonjour ${p.name},` : "Bonjour,",
    `Voici le plan et devis du modèle ${p.planName} (réf. ${p.planCode}).`,
    `Télécharger : ${p.downloadUrl}`,
    "Ce lien est personnel. Le document est marqué à votre nom.",
    `Le Catalogue Premium vous donne accès au plan et devis de ${models}, pour ${p.price} : ${p.catalogueUrl}`,
    `Ne plus recevoir ces emails : ${p.unsubscribe}`,
  ].join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/**
 * Premier email de bienvenue pour quelqu'un qui n'a pas encore ouvert son plan et devis : il prend la place de
 * « Comment lire votre plan et devis » (qui n'a aucun sens avant d'avoir le document), donc sans email en plus.
 */
export function giftReminderEmail(p: { name?: string | null; planCode: string; downloadUrl: string; unsubscribe: string }) {
  const subject = `Votre plan et devis du modèle ${p.planCode} vous attend`;
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const body = `<p>${hello}</p><p>Vous avez demandé le plan et devis du modèle <strong>${escape(p.planCode)}</strong>, mais il n'a pas encore été téléchargé. Le voici : plan de distribution avec les dimensions, terrain minimum estimé et devis poste par poste.</p>
${button(p.downloadUrl, "Télécharger mon plan et devis")}
<p style="color:#6B7280;font-size:13px">Si les emails de WOOPLANS arrivent dans « Promotions » ou dans les spams, déplacez-en un dans votre boîte principale : vous recevrez la suite sans la chercher.</p>`;
  const text = [
    p.name ? `Bonjour ${p.name},` : "Bonjour,",
    `Vous avez demandé le plan et devis du modèle ${p.planCode}, mais il n'a pas encore été téléchargé.`,
    `Télécharger : ${p.downloadUrl}`,
    "Si les emails de WOOPLANS arrivent dans « Promotions » ou dans les spams, déplacez-en un dans votre boîte principale.",
    `Ne plus recevoir ces emails : ${p.unsubscribe}`,
  ].join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/** Les 4 emails de bienvenue après le cadeau, jusqu'à la proposition du catalogue. Aucune fausse urgence. */
export function welcomeEmail(p: {
  kind: "guide" | "compare" | "faq" | "last";
  name?: string | null;
  planCode?: string | null;
  checkoutUrl: string;
  price: string;
  planCount: number;
  discountCode?: string;
  discountLabel?: string;
  unsubscribe: string;
}) {
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const helloText = p.name ? `Bonjour ${p.name},` : "Bonjour,";
  const model = p.planCode ? `du modèle ${p.planCode}` : "de votre modèle";
  const priceLine = `Prix du Catalogue Premium : ${p.price}, paiement unique, accès à vie.`;
  const benefits = catalogueBenefits(p.planCount);

  let subject: string;
  let paragraphs: string[];
  let items: string[] = [];
  let cta = "Découvrir le Catalogue Premium";
  if (p.kind === "guide") {
    subject = "Comment lire votre plan et devis";
    paragraphs = [
      `Vous avez reçu le plan et devis ${model}. Voici comment en tirer le meilleur :`,
    ];
    items = [
      "Le plan de distribution : vérifiez que les pièces et leurs dimensions correspondent à votre façon de vivre.",
      "Le tableau des surfaces : chaque pièce avec sa surface, pour imaginer votre mobilier.",
      "La page Terrain : le terrain minimum estimé pour ce modèle, avec les reculs, à comparer avec votre parcelle.",
      "Le devis poste par poste (fondation, élévation, toiture, finitions) : il vous donne une première idée du budget à prévoir.",
    ];
    paragraphs.push("Un seul modèle ne suffit pas toujours pour choisir. Le Catalogue Premium réunit le plan et devis de tous nos modèles, pour comparer à votre rythme.");
  } else if (p.kind === "compare") {
    subject = "Comparez plusieurs modèles avant de construire";
    paragraphs = ["Choisir le bon plan, c'est la première étape de votre construction. Avec le Catalogue Premium, vous avez accès à :"];
    items = benefits;
    cta = "Obtenir le Catalogue Premium";
  } else if (p.kind === "faq") {
    subject = "Vos questions sur le Catalogue Premium";
    paragraphs = ["Voici les réponses aux questions qu'on nous pose le plus souvent :"];
    items = [
      "Quand ai-je accès ? Juste après le paiement : votre code d'accès vous est envoyé par email.",
      "Comment payer ? Par Mobile Money ou carte bancaire.",
      "Les nouveaux modèles sont-ils inclus ? Oui, ils sont ajoutés à votre espace sans frais.",
      "Et pour construire ? Nos architectes adaptent le modèle choisi à votre terrain (plans complets), à prix fixe.",
    ];
    cta = "Obtenir le Catalogue Premium";
  } else {
    subject = p.discountLabel ? `Pour vous : ${p.discountLabel} sur le Catalogue Premium` : "Notre dernier message sur le Catalogue Premium";
    paragraphs = ["C'est notre dernier message à ce sujet. Si vous préparez la construction de votre maison, le Catalogue Premium vous fera gagner du temps pour choisir votre plan et estimer votre budget."];
    cta = p.discountCode ? "Profiter de la réduction" : "Obtenir le Catalogue Premium";
  }
  const offer = p.kind === "last" && p.discountCode
    ? `<div style="margin:20px 0;padding:16px;border:2px dashed #F08A2E;border-radius:12px;text-align:center"><p style="margin:0;color:#6B7280">${escape(p.discountLabel || "Votre réduction")}</p><p style="margin:6px 0 0;font-size:26px;font-weight:800;letter-spacing:4px;color:#0F5B59">${escape(p.discountCode)}</p><p style="margin:6px 0 0;font-size:13px;color:#6B7280">À saisir dans le champ « code promo » au moment du paiement.</p></div>`
    : "";
  const offerText = p.kind === "last" && p.discountCode ? `${p.discountLabel || "Réduction"} : code ${p.discountCode}, à saisir au moment du paiement.` : "";
  const body = `<p>${hello}</p>${paragraphs.map((t) => `<p>${escape(t)}</p>`).join("")}${items.length ? bulletList(items) : ""}${offer}${button(p.checkoutUrl, cta)}<p>${escape(priceLine)}</p>`;
  const text = [helloText, ...paragraphs, ...items.map((i) => `- ${i}`), offerText, `${cta} : ${p.checkoutUrl}`, priceLine, `Ne plus recevoir ces emails : ${p.unsubscribe}`]
    .filter(Boolean)
    .join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/* ─────────────── Après l'achat : demande d'avis puis rappels espacés ─────────────── */

/** Email n° `step` après l'achat : avis en priorité (page /temoignage, vocal WhatsApp), puis rappel des plans complets. */
/**
 * Emails après l'achat (J+1, J+17, J+47, J+107) : témoignage en courte vidéo ou en vocal WhatsApp en priorité,
 * puis le catalogue pour comparer et les plans complets. planCode : modèle acheté sur sa fiche (offre avec catalogue offert).
 */
export function afterSaleEmail(p: {
  step: number;
  name?: string | null;
  planCode?: string | null;
  testimonialUrl: string;
  loginUrl: string;
  customPlansUrl: string;
  unsubscribe: string;
}) {
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const helloText = p.name ? `Bonjour ${p.name},` : "Bonjour,";
  const plan = p.planCode ? `le plan et devis du modèle ${p.planCode}` : "votre accès WOOPLANS";
  const subjects = [
    p.planCode ? `Votre plan ${p.planCode} : 2 minutes pour un témoignage ?` : "2 minutes pour un témoignage ?",
    "Votre témoignage peut aider une famille à se lancer",
    "Avez-vous trouvé votre modèle ?",
    "Où en est votre projet de construction ?",
  ];
  const subject = subjects[Math.min(p.step, subjects.length - 1)];
  const intro = [
    `Merci encore pour votre confiance. Vous avez reçu ${plan}, avec le Catalogue Premium pour comparer tous nos modèles. Beaucoup de familles hésitent à payer en ligne : votre témoignage les aidera à se lancer. Une courte vidéo filmée avec votre téléphone, ou un simple vocal WhatsApp, suffit.`,
    "Il y a deux semaines, nous vous avons demandé votre témoignage. Si vous avez 2 minutes, une courte vidéo ou un vocal WhatsApp compte vraiment pour nous et pour les familles qui hésitent encore.",
    `Avez-vous comparé ${p.planCode ? `le modèle ${p.planCode}` : "vos modèles préférés"} avec les autres du Catalogue Premium ? Quand vous aurez choisi, nos architectes adaptent le modèle à votre terrain et réalisent les plans complets, à prix fixe. Et si vous avez 2 minutes, votre témoignage nous aide beaucoup.`,
    "Votre espace Premium est toujours là, avec les nouveaux modèles ajoutés. Quand vous serez prêt à construire, nos architectes réalisent les plans complets du modèle choisi, à prix fixe. Votre témoignage reste aussi le bienvenu.",
  ][Math.min(p.step, 3)];
  const how =
    p.step <= 1
      ? `<p style="color:#6B7280;font-size:14px">Dites simplement votre prénom et votre ville, le plan que vous avez choisi, ce que vous en pensez, et si vous le recommanderiez. 30 secondes à 2 minutes, c'est parfait.</p>`
      : "";
  const extra =
    p.step >= 1
      ? `<p style="font-size:14px"><a href="${p.loginUrl}" style="color:#0F5B59;font-weight:600">Ouvrir mon espace Premium</a>${p.step >= 2 ? ` · <a href="${p.customPlansUrl}" style="color:#0F5B59;font-weight:600">Les plans complets</a>` : ""}</p>`
      : "";
  const body = `<p>${hello}</p><p>${escape(intro)}</p>${button(p.testimonialUrl, "Envoyer mon témoignage")}${how}${extra}`;
  const text = [
    helloText,
    intro,
    `Envoyer mon témoignage (vidéo ou vocal WhatsApp) : ${p.testimonialUrl}`,
    p.step >= 1 ? `Mon espace : ${p.loginUrl}` : "",
    p.step >= 2 ? `Les plans complets : ${p.customPlansUrl}` : "",
    `Ne plus recevoir ces emails : ${p.unsubscribe}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/* ─────────────── Actualités mensuelles des membres ─────────────── */

export type DigestPlan = { name: string; url: string; image: string | null; details: string; budget: string | null };

export function memberDigestEmail(p: { name?: string | null; email: string; plans: DigestPlan[]; loginUrl: string; customPlansUrl: string; unsubscribe: string }) {
  const n = p.plans.length;
  const subject = n > 1 ? `${n} nouveaux modèles dans votre Catalogue Premium` : "Un nouveau modèle dans votre Catalogue Premium";
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const cards = p.plans
    .slice(0, 6)
    .map(
      (pl) => `<tr><td style="padding:0 0 18px">
<a href="${pl.url}" style="text-decoration:none;color:#1E2933">${
        pl.image ? `<img src="${pl.image}" alt="" width="504" style="display:block;width:100%;max-width:504px;height:auto;border-radius:12px">` : ""
      }<p style="margin:10px 0 2px;font-weight:700;font-size:16px">${escape(pl.name)}</p><p style="margin:0;color:#6B7280;font-size:14px">${escape(pl.details)}${pl.budget ? ` · ${escape(pl.budget)}` : ""}</p></a></td></tr>`,
    )
    .join("");
  const more = n > 6 ? `<p style="color:#6B7280">…et ${n - 6} autre(s) dans votre espace.</p>` : "";
  const body = `<p>${hello}</p><p>${n > 1 ? `${n} nouveaux modèles ont été ajoutés` : "Un nouveau modèle a été ajouté"} à votre Catalogue Premium ce mois-ci, avec leurs distributions cotées et leur devis détaillé.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table>${more}
${button(p.loginUrl, "Voir les nouveaux modèles")}
<p style="color:#6B7280;font-size:13px">Connectez-vous avec ${escape(p.email)} et votre code d'accès. Code perdu ? Demandez-en un nouveau sur la page de connexion.</p>
<div style="margin-top:24px;padding:16px;background:#F5F7F9;border-radius:12px"><p style="margin:0;font-weight:700">Un modèle vous plaît ?</p><p style="margin:6px 0 0;font-size:14px">Nos architectes l'adaptent à votre terrain et réalisent le dossier complet, à prix fixe : ${formatFcfa(CUSTOM_PLAN_OFFERS[0].price)} pour une villa, ${formatFcfa(CUSTOM_PLAN_OFFERS[1].price)} pour un duplex. <a href="${p.customPlansUrl}" style="color:#0F5B59;font-weight:600">En savoir plus</a></p></div>`;
  const text = `${p.name ? `Bonjour ${p.name},` : "Bonjour,"}\n\nNouveaux modèles dans votre Catalogue Premium :\n${p.plans
    .map((pl) => `- ${pl.name} (${pl.details}) : ${pl.url}`)
    .join("\n")}\n\nConnexion : ${p.loginUrl}\n\nNe plus recevoir ces emails : ${p.unsubscribe}`;
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/* ─────────────── Guide WooPlans des maisons (1 900 FCFA) ─────────────── */

/** Bloc « kit » des emails de livraison (guide PDF + 3 fiches démo du Catalogue Premium). */
export type KitEmail = { guideUrl: string; fiches: { code: string; label: string; url: string }[] };

function kitBlock(k: KitEmail, opts: { withGuide: boolean }) {
  const fiches = k.fiches
    .map((f) => `<li style="margin:0 0 8px"><a href="${f.url}" style="color:#0F5B59;font-weight:700">Fiche ${escape(f.code)}</a> · ${escape(f.label)}</li>`)
    .join("");
  return `<div style="margin:24px 0;padding:18px;border:1px solid #E5E7EB;border-radius:14px;background:#F9FAFB">
<p style="margin:0 0 6px;font-weight:700">🎁 3 fiches du Catalogue Premium, pour voir ce qu'il contient</p>
<p style="margin:0 0 12px;font-size:14px">Chaque fiche montre le plan de distribution coté et le devis poste par poste d'une maison. Ouvrez-les à votre rythme, sur votre téléphone ou votre ordinateur :</p>
<ul style="margin:0;padding-left:20px">${fiches}</ul>
${opts.withGuide ? `<p style="margin:12px 0 0;font-size:14px">En plus : <a href="${k.guideUrl}" style="color:#0F5B59;font-weight:700">votre Guide WooPlans des maisons (PDF)</a>.</p>` : ""}
</div>`;
}

function kitText(k: KitEmail, opts: { withGuide: boolean }) {
  return [
    "3 fiches du Catalogue Premium, pour voir ce qu'il contient (plan de distribution coté et devis poste par poste) :",
    ...k.fiches.map((f) => `- Fiche ${f.code} (${f.label}) : ${f.url}`),
    ...(opts.withGuide ? [`Votre Guide WooPlans des maisons (PDF) : ${k.guideUrl}`] : []),
  ].join("\n");
}


/** Livraison du guide, juste après le paiement : lien de téléchargement personnel. */
export function guideDeliveryEmail(p: {
  name?: string | null;
  downloadUrl: string;
  thanksUrl: string;
  announcedModels: number;
  /** Guide en page web (/mon-guide/<achat>, 9 déc. 2026) : bouton principal, le PDF en second. */
  webUrl?: string | null;
  /** Kit (src/config/kit.json) : le PDF devient le bouton principal, suivi des 3 fiches démo. */
  kit?: KitEmail | null;
}) {
  const subject = "Votre Guide WooPlans des maisons est prêt";
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const body = `<p>${hello}</p><p>Merci pour votre achat ! Voici votre <strong>Guide WooPlans des maisons</strong> : ${p.announcedModels} villas et duplex, avec la surface, le terrain conseillé et le budget de construction de chacun.</p>
${p.kit ? `${button(p.downloadUrl, "Télécharger mon guide (PDF)")}<p style="color:#6B7280;font-size:13px;margin-top:-8px">Ce lien est personnel. Vous préférez le lire en ligne ? <a href="${p.webUrl ?? p.downloadUrl}" style="color:#0F5B59">Ouvrir le guide</a>.</p>` : p.webUrl ? `${button(p.webUrl, "Ouvrir mon guide")}<p style="color:#6B7280;font-size:13px;margin-top:-8px">Ce lien est personnel. Vous préférez le PDF ? <a href="${p.downloadUrl}" style="color:#0F5B59">Télécharger le guide</a>.</p>` : `${button(p.downloadUrl, "Télécharger mon guide (PDF)")}
<p style="color:#6B7280;font-size:13px;margin-top:-8px">Ce lien est personnel. Gardez cet email : il vous permet de retélécharger le guide.</p>`}
<p><strong>Pour bien commencer :</strong></p>${bulletList([
    "Allez à la tranche de budget qui correspond à votre projet.",
    "Vérifiez la surface de terrain conseillée pour chaque modèle.",
    "Notez vos 3 favoris sur la page prévue à la fin du guide.",
  ])}
${p.kit ? kitBlock(p.kit, { withGuide: false }) : ""}
<p>Un modèle vous plaît ? Les plans de distribution et le devis poste par poste de chaque modèle sont dans le Catalogue Premium : tout est expliqué sur <a href="${p.thanksUrl}" style="color:#0F5B59;font-weight:600">votre page de confirmation</a>.</p>
<p>Tao, fondateur de WooPlans</p>`;
  const text = [
    p.name ? `Bonjour ${p.name},` : "Bonjour,",
    `Merci pour votre achat ! Voici votre Guide WooPlans des maisons : ${p.announcedModels} villas et duplex, avec la surface, le terrain conseillé et le budget de construction de chacun.`,
    p.kit ? `Télécharger mon guide (PDF) : ${p.downloadUrl}` : p.webUrl ? `Ouvrir mon guide : ${p.webUrl}` : `Télécharger : ${p.downloadUrl}`,
    p.kit ? (p.webUrl ? `Version en ligne : ${p.webUrl}` : "") : p.webUrl ? `Version PDF : ${p.downloadUrl}` : "Ce lien est personnel. Gardez cet email : il vous permet de retélécharger le guide.",
    "Pour bien commencer : allez à votre tranche de budget, vérifiez le terrain conseillé, notez vos 3 favoris.",
    ...(p.kit ? [kitText(p.kit, { withGuide: false })] : []),
    `Un modèle vous plaît ? Les plans de distribution et le devis de chaque modèle sont dans le Catalogue Premium : ${p.thanksUrl}`,
    "Tao, fondateur de WooPlans",
  ].filter(Boolean).join("\n\n");
  return { subject, html: layout(subject, body), text };
}

/**
 * Livraison de l'Extrait du Catalogue Premium (1 900 FCFA). Depuis le 23 nov. 2026 (décision de Tao), l'extrait se reçoit
 * sur WhatsApp : le bouton vert est le seul gros bouton, la page web de l'extrait reste en lien de secours (sans WhatsApp).
 */
export function extraitDeliveryEmail(p: { name?: string | null; downloadUrl: string; thanksUrl: string; models: number; whatsappUrl?: string | null; webUrl?: string | null; kit?: KitEmail | null }) {
  const subject = "Votre Extrait du Catalogue Premium vous attend sur WhatsApp";
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const fallback = p.webUrl ?? p.downloadUrl;
  const body = p.whatsappUrl
    ? `<p>${hello}</p><p>Merci pour votre achat ! Votre <strong>Extrait du Catalogue Premium</strong> (${p.models} maisons, avec le plan de distribution et le devis poste par poste de chacune) vous attend sur WhatsApp.</p>
<p>Un clic sur le bouton : WhatsApp s'ouvre avec le message déjà écrit (avec votre numéro de commande), il vous suffit de l'envoyer. C'est aussi sur WhatsApp que vous recevez votre prix réservé sur le Catalogue Premium et les conseils de nos architectes pour votre projet.</p>
${whatsappButton(p.whatsappUrl, "Recevoir mon extrait sur WhatsApp")}
<p style="color:#6B7280;font-size:13px">Pas de WhatsApp ? <a href="${fallback}" style="color:#0F5B59;font-weight:600">Voir mon extrait en ligne</a>. Ce lien est personnel.</p>
${p.kit ? kitBlock(p.kit, { withGuide: true }) : ""}
<p>Tao, fondateur de WooPlans</p>`
    : `<p>${hello}</p><p>Merci pour votre achat ! Voici votre <strong>Extrait du Catalogue Premium</strong> : ${p.models} maisons avec le plan de distribution et le devis poste par poste de chacune.</p>
${button(fallback, "Voir mon extrait")}
${p.kit ? kitBlock(p.kit, { withGuide: true }) : ""}
<p>Tao, fondateur de WooPlans</p>`;
  const text = [
    p.name ? `Bonjour ${p.name},` : "Bonjour,",
    `Merci pour votre achat ! Votre Extrait du Catalogue Premium (${p.models} maisons, plan de distribution et devis poste par poste) vous attend sur WhatsApp.`,
    p.whatsappUrl ? `Recevoir mon extrait sur WhatsApp (le message est déjà écrit, il suffit de l'envoyer) : ${p.whatsappUrl}` : "",
    `Pas de WhatsApp ? Voir mon extrait en ligne : ${fallback}`,
    p.kit ? kitText(p.kit, { withGuide: true }) : "",
    "Tao, fondateur de WooPlans",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject, html: layout(subject, body), text };
}

/**
 * Invitation à écrire sur WhatsApp (23 nov. 2026) : acheteurs de l'extrait ou du guide qui ne nous ont jamais écrit.
 * Envoyée une seule fois, 45 min après l'achat (et une fois aux acheteurs d'avant). src/lib/wa-invite.ts.
 */
export function whatsappInviteEmail(p: { name?: string | null; offer: "extrait" | "guide"; whatsappUrl: string; fallbackUrl: string }) {
  const extrait = p.offer === "extrait";
  const what = extrait ? "votre Extrait du Catalogue Premium" : "votre Guide WooPlans des maisons";
  const subject = extrait ? "Votre extrait vous attend sur WhatsApp" : "Votre guide vous attend sur WhatsApp";
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const body = `<p>${hello}</p><p>Vous avez acheté ${what}, mais nous ne vous avons pas encore vu sur WhatsApp.</p>
<p>C'est là que tout se passe : nous vous y envoyons ${extrait ? "votre extrait" : "votre guide"}, votre prix réservé sur le Catalogue Premium, et nos architectes y répondent à vos questions sur votre projet.</p>
<p>Un clic : WhatsApp s'ouvre avec le message déjà écrit (avec votre numéro de commande), il vous suffit de l'envoyer.</p>
${whatsappButton(p.whatsappUrl, extrait ? "Recevoir mon extrait sur WhatsApp" : "Recevoir mon guide sur WhatsApp")}
<p style="color:#6B7280;font-size:13px">Pas de WhatsApp ? <a href="${p.fallbackUrl}" style="color:#0F5B59;font-weight:600">${extrait ? "Voir mon extrait en ligne" : "Télécharger mon guide"}</a>.</p>
<p>À tout de suite,<br>Tao, fondateur de WooPlans</p>`;
  const text = [
    p.name ? `Bonjour ${p.name},` : "Bonjour,",
    `Vous avez acheté ${what}, mais nous ne vous avons pas encore vu sur WhatsApp.`,
    `C'est là que tout se passe : ${extrait ? "votre extrait" : "votre guide"}, votre prix réservé sur le Catalogue Premium et les conseils de nos architectes.`,
    `Écrivez-nous sur WhatsApp (le message est déjà écrit) : ${p.whatsappUrl}`,
    `Pas de WhatsApp ? ${p.fallbackUrl}`,
    "Tao, fondateur de WooPlans",
  ].join("\n\n");
  return { subject, html: layout(subject, body), text };
}

/**
 * Les 7 emails après le guide (src/lib/guide-rules.ts, GUIDE_DELAYS_HOURS) : utilité d'abord, puis le Catalogue Premium
 * au prix plein. Aucune réduction, aucune fausse urgence.
 */
export function guideSequenceEmail(p: {
  kind: "open" | "budget" | "villa_duplex" | "inside" | "faq" | "plans" | "last";
  name?: string | null;
  downloaded: boolean;
  downloadUrl: string | null;
  catalogueUrl: string;
  customPlansUrl: string;
  whatsappUrl: string;
  price: string;
  announcedModels: number;
  unsubscribe: string;
}) {
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const helloText = p.name ? `Bonjour ${p.name},` : "Bonjour,";
  const priceLine = `Catalogue Premium : ${p.price}, paiement unique, accès à vie.`;
  let subject: string;
  let paragraphs: string[];
  let items: string[] = [];
  let cta: { href: string; label: string } = { href: p.catalogueUrl, label: "Découvrir le Catalogue Premium" };
  let showPrice = true;

  switch (p.kind) {
    case "open":
      subject = p.downloaded ? "Avez-vous trouvé vos 3 favoris ?" : "Votre guide vous attend";
      paragraphs = p.downloaded
        ? [
            "Vous avez ouvert votre Guide WooPlans des maisons. Avez-vous noté vos 3 favoris ?",
            "Une astuce : commencez par votre terrain. Un modèle magnifique qui ne tient pas sur votre parcelle vous fera perdre du temps. Le tableau « Quel modèle pour mon terrain ? », à la fin du guide, vous donne la liste des modèles possibles en un coup d'œil.",
          ]
        : ["Votre Guide WooPlans des maisons n'a pas encore été téléchargé. Le voici :"];
      cta = p.downloadUrl ? { href: p.downloadUrl, label: p.downloaded ? "Rouvrir mon guide" : "Télécharger mon guide" } : cta;
      showPrice = false;
      break;
    case "budget":
      subject = "Ce que comprend (et ne comprend pas) le budget d'une maison";
      paragraphs = [
        "Dans le guide, chaque modèle a une fourchette de budget de construction. Elle couvre les grands postes, de la fondation jusqu'au carrelage.",
        "Prévoyez en plus : le terrain, le permis de construire, la clôture, les raccordements (eau, électricité) et l'équipement de la maison.",
        "Pour savoir combien coûte chaque étape, et construire par phases si besoin, il faut le devis poste par poste. Pour chaque modèle, le Catalogue Premium le détaille :",
      ];
      items = ["Fondation", "Élévations", "Charpente et toiture", "Crépissage", "Portes et fenêtres", "Plomberie et électricité", "Plafond et peinture", "Carrelage"];
      break;
    case "villa_duplex":
      subject = "Villa ou duplex : comment choisir selon votre terrain";
      paragraphs = [
        "La villa de plain-pied est simple à vivre et à construire, mais elle demande plus de terrain.",
        "Le duplex donne plus de surface sur une parcelle plus petite, avec un budget plus élevé (dalle, escalier, structure).",
        "Le bon réflexe : mettez votre villa préférée et votre duplex préféré côte à côte. Dans le Catalogue Premium, le comparateur affiche 3 modèles ensemble : distributions, surfaces des pièces et devis.",
      ];
      break;
    case "inside":
      subject = "Ce que vous trouverez dans le Catalogue Premium";
      paragraphs = ["Le guide vous montre l'extérieur et le budget. Le Catalogue Premium vous montre l'intérieur et le détail, pour chaque modèle :"];
      items = [
        "Le plan de distribution coté de chaque niveau",
        "Le tableau des pièces et de leurs surfaces",
        "Le devis estimatif poste par poste",
        "La fiche PDF du modèle à télécharger, à montrer à votre famille ou à votre maçon",
        "Le comparateur et vos favoris",
        `Les ${p.announcedModels} modèles, et les nouveaux ajoutés sans frais`,
      ];
      cta = { href: p.catalogueUrl, label: "Voir le Catalogue Premium" };
      break;
    case "faq":
      subject = "Vos questions sur le Catalogue Premium";
      paragraphs = ["Les questions qu'on nous pose le plus souvent :"];
      items = [
        "Quand ai-je accès ? Juste après le paiement : votre code d'accès arrive par email.",
        "Comment payer ? Par Mobile Money (Orange Money, MTN MoMo, Wave, Moov Money) ou carte bancaire.",
        "Est-ce que je reçois un livre ? Vous recevez la version numérique : un espace en ligne et la fiche PDF de chaque modèle à télécharger.",
        "Les nouveaux modèles sont-ils inclus ? Oui, ils s'ajoutent à votre espace sans frais.",
      ];
      cta = { href: p.catalogueUrl, label: "Obtenir le Catalogue Premium" };
      break;
    case "plans":
      subject = "Du modèle choisi à la construction";
      paragraphs = [
        "Quand votre modèle est choisi, il reste une étape avant le chantier : les plans complets, adaptés à votre terrain.",
        `Nos architectes les réalisent en 7 jours ouvrables : ${formatFcfa(CUSTOM_PLAN_OFFERS[0].price)} pour une villa, ${formatFcfa(CUSTOM_PLAN_OFFERS[1].price)} pour un duplex.`,
        "Vous avez un terrain et vous voulez démarrer dans les prochains mois ? Écrivez-moi sur WhatsApp avec la taille de votre terrain et le modèle qui vous plaît.",
      ];
      cta = { href: p.whatsappUrl, label: "Écrire à Tao sur WhatsApp" };
      showPrice = false;
      break;
    default:
      subject = "Mon dernier message sur le Catalogue Premium";
      paragraphs = [
        "C'est mon dernier message à ce sujet. Si vous préparez votre maison, le Catalogue Premium vous aidera à choisir le bon plan et à connaître le coût de chaque étape, avant de dépenser plus.",
      ];
      cta = { href: p.catalogueUrl, label: "Obtenir le Catalogue Premium" };
  }
  const body = `<p>${hello}</p>${paragraphs.map((t) => `<p>${escape(t)}</p>`).join("")}${items.length ? bulletList(items) : ""}${button(cta.href, cta.label)}${
    showPrice ? `<p>${escape(priceLine)}</p>` : ""
  }<p>Tao, fondateur de WooPlans</p>`;
  const text = [helloText, ...paragraphs, ...items.map((i) => `- ${i}`), `${cta.label} : ${cta.href}`, showPrice ? priceLine : "", "Tao, fondateur de WooPlans", `Ne plus recevoir ces emails : ${p.unsubscribe}`]
    .filter(Boolean)
    .join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/**
 * Emails de l'extrait (src/lib/guide-rules.ts, EXTRAIT_DELAYS_HOURS : J1, J2, puis J10), au rythme des messages
 * WhatsApp. Promo flash (19 000 FCFA) le seul jour J2 ; avant et après, prix public et plus de rappel d'offre.
 */
export function extraitSequenceEmail(p: {
  kind: "offre" | "rappel" | "dernier" | "projet";
  name?: string | null;
  downloaded: boolean;
  /** Lien personnel du formulaire « Mon projet » (email J10). */
  projectUrl?: string;
  downloadUrl: string | null;
  catalogueUrl: string;
  /** Prix public (« 39 000 FCFA ») et prix réservé (« 29 000 FCFA »). */
  publicPrice: string;
  reservedPrice: string;
  /** Prix barré à côté du prix réservé (le prix public, ou l'ancien prix 39 000 quand les deux sont égaux). Défaut : publicPrice. */
  strikePrice?: string;
  /** Le prix monte-t-il vraiment après la date ? false : ni « au lieu de » le même prix, ni « ensuite, ce sera ». Défaut : true. */
  priceRises?: boolean;
  /** « dimanche 29 novembre à minuit » ; null si le prix réservé est terminé (prix public seul). */
  until: string | null;
  /** « ce soir à minuit » le dernier jour, sinon « le … ». */
  ends?: string;
  models: number;
  extraitModels: number;
  unsubscribe: string;
}) {
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const helloText = p.name ? `Bonjour ${p.name},` : "Bonjour,";
  const others = Math.max(p.models - p.extraitModels, 0);
  const strike = p.strikePrice ?? p.publicPrice;
  const rises = p.priceRises ?? true;
  const priceLine = !rises
    ? `Catalogue Premium : ${p.reservedPrice} au lieu de ${strike}, paiement unique, accès à vie.`
    : p.until
      ? `Prix public : ${p.publicPrice}. Votre prix réservé : ${p.reservedPrice}, jusqu'au ${p.until}. Paiement unique, accès à vie.`
      : `Catalogue Premium : ${p.publicPrice}, paiement unique, accès à vie.`;
  const contents = [
    `Les ${p.models} villas et duplex, avec leur rendu 3D`,
    "Le plan de distribution coté de chaque niveau",
    "Le devis poste par poste, de la fondation au carrelage",
    "La fiche PDF de chaque modèle, à montrer à votre famille ou à votre maçon",
    "Les nouveaux modèles, ajoutés sans frais",
  ];
  let subject: string;
  let paragraphs: string[];
  let items: string[] = [];
  let cta = { href: p.catalogueUrl, label: `Voir les ${p.models} maisons` };
  switch (p.kind) {
    case "offre":
      subject = `Vous avez vu ${p.extraitModels} maisons. Voici les ${others} autres.`;
      paragraphs = [
        `Votre extrait vous a montré ${p.extraitModels} maisons avec leur plan de distribution et leur devis poste par poste.`,
        `Le Catalogue Premium contient nos ${p.models} villas et duplex, toutes au même format.`,
        p.until
          ? `Comme acheteur de l'extrait, votre prix est réservé : ${p.reservedPrice} au lieu de ${strike}, jusqu'au ${p.until}.`
          : `Le catalogue complet est à ${p.publicPrice}, paiement unique.`,
      ];
      if (!p.downloaded && p.downloadUrl) paragraphs.push(`Vous n'avez pas encore ouvert votre extrait ? Le voici : ${p.downloadUrl}`);
      break;
    case "rappel":
      subject = p.until ? `Votre prix réservé, jusqu'au ${p.until}` : "Ce que contient le Catalogue Premium";
      paragraphs = [
        p.until
          ? `Petit rappel : votre prix réservé pour le Catalogue Premium, ${p.reservedPrice} au lieu de ${strike}, est valable jusqu'au ${p.until}.`
          : `Le Catalogue Premium est à ${p.publicPrice}, paiement unique.`,
        "Ce que vous débloquez :",
      ];
      items = contents;
      cta = { href: p.catalogueUrl, label: "Obtenir le Catalogue Premium" };
      break;
    case "dernier":
      // Promo flash d'un jour (Tao, 8 déc. 2026).
      subject = rises ? `Promo flash : le Catalogue Premium à ${p.reservedPrice}, aujourd'hui seulement` : "Dernier rappel : le Catalogue Premium";
      paragraphs = [
        rises
          ? `Aujourd'hui seulement, le Catalogue Premium est à ${p.reservedPrice} au lieu de ${p.publicPrice} : les ${p.models} plans de maison avec leur devis. La promo se termine ${p.ends ?? `le ${p.until}`}.`
          : `Dernier rappel : le Catalogue Premium est à ${p.reservedPrice} au lieu de ${strike}. Une question avant de vous décider ? Répondez simplement à cet email.`,
        "Accès tout de suite après le paiement, par Mobile Money (Orange Money, MTN MoMo, Wave, Moov Money) ou carte bancaire.",
      ];
      cta = { href: p.catalogueUrl, label: rises ? `Profiter de la promo à ${p.reservedPrice}` : "Obtenir le Catalogue Premium" };
      break;
    default:
      subject = "Votre projet en 4 questions";
      paragraphs = [
        "Pour vous montrer les maisons qui correspondent vraiment à votre projet, j'ai 4 questions rapides : votre terrain, quand vous voulez commencer, votre budget et le type de maison.",
        "Il suffit de toucher vos réponses : 20 secondes, rien à écrire.",
      ];
      cta = { href: p.projectUrl ?? p.catalogueUrl, label: "Répondre aux 4 questions" };
  }
  const showPrice = p.kind !== "projet" && p.kind !== "dernier";
  const body = `<p>${hello}</p>${paragraphs.map((t) => `<p>${escape(t)}</p>`).join("")}${items.length ? bulletList(items) : ""}${button(cta.href, cta.label)}${showPrice ? `<p>${escape(priceLine)}</p>` : ""}<p>Tao, fondateur de WooPlans</p>`;
  const text = [helloText, ...paragraphs, ...items.map((i) => `- ${i}`), `${cta.label} : ${cta.href}`, showPrice ? priceLine : "", "Tao, fondateur de WooPlans", `Ne plus recevoir ces emails : ${p.unsubscribe}`].filter(Boolean).join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/** Alerte au propriétaire : formulaire « Mon projet » rempli avec terrain + démarrage dans les 6 mois (prospect brûlant). */
export function projectHotAdminEmail(p: { name: string | null; email: string; phone: string | null; summary: string; whatsappUrl: string | null }) {
  const subject = `Prospect brûlant : ${p.name || p.email}`;
  const lines = [`Nom : ${p.name || "—"}`, `Email : ${p.email}`, `WhatsApp : ${p.phone || "—"}`, p.summary];
  const body = `<p>${lines.map(escape).join("<br>")}</p>${p.whatsappUrl ? button(p.whatsappUrl, "Lui écrire sur WhatsApp") : ""}<p>Il a son terrain et veut construire dans les 6 mois. Il n'a pas encore le Catalogue Premium.</p>`;
  return { subject, html: layout(subject, body), text: [...lines, p.whatsappUrl ?? ""].join("\n") };
}

/** Alerte au propriétaire : acheteur du guide avec terrain et démarrage dans les 6 mois. */
export function guideHotLeadAdminEmail(p: { name: string | null; email: string; phone: string | null; summary: string; whatsappUrl: string | null }) {
  const subject = `Guide : lead chaud à contacter sur WhatsApp, ${p.name || p.email}`;
  const lines = [`Nom : ${p.name || "—"}`, `Email : ${p.email}`, `WhatsApp : ${p.phone || "—"}`, p.summary];
  const body = `<p>${lines.map(escape).join("<br>")}</p>${p.whatsappUrl ? button(p.whatsappUrl, "Lui écrire sur WhatsApp") : ""}<p>Fiche créée dans le CRM (étape « demande »).</p>`;
  return { subject, html: layout(subject, body), text: [...lines, p.whatsappUrl ?? "", "Fiche créée dans le CRM (étape « demande »)."].join("\n") };
}

/**
 * Alerte au propriétaire à chaque vente du guide : lien WhatsApp avec le message de livraison déjà rédigé
 * (Tao envoie aussi le guide à la main sur WhatsApp, puis présente le Catalogue Premium).
 */
export function guideSaleAdminEmail(p: { name: string | null; email: string; phone: string | null; country: string | null; downloadUrl: string; whatsappUrl: string | null; product?: string }) {
  const subject = `${p.product ?? "Guide"} vendu : ${p.name || p.email}${p.country ? ` (${p.country})` : ""}`;
  const lines = [`Nom : ${p.name || "—"}`, `Email : ${p.email}`, `WhatsApp : ${p.phone || "—"}`, `Lien de téléchargement : ${p.downloadUrl}`];
  const body = `<p>${lines.map(escape).join("<br>")}</p>${
    p.whatsappUrl ? button(p.whatsappUrl, "Lui écrire sur WhatsApp") : "<p>Pas de numéro WhatsApp : livraison par email seulement.</p>"
  }<p style="color:#6B7280;font-size:13px">Le message est déjà rédigé avec son lien personnel. Le PDF lui a aussi été envoyé par email.</p>`;
  return { subject, html: layout(subject, body), text: [...lines, p.whatsappUrl ?? ""].join("\n") };
}

/** Alerte au propriétaire : paiement du guide abandonné ou échoué, avec le message de relance WhatsApp prêt à envoyer. */
export function guideAbandonAdminEmail(p: { name: string | null; email: string | null; phone: string | null; failed: boolean; whatsappUrl: string | null; product?: string }) {
  const subject = `${p.product ?? "Guide"} : paiement ${p.failed ? "échoué" : "abandonné"}, ${p.name || p.email || "client"}`;
  const lines = [`Nom : ${p.name || "—"}`, `Email : ${p.email || "—"}`, `WhatsApp : ${p.phone || "—"}`];
  const body = `<p>${lines.map(escape).join("<br>")}</p>${
    p.whatsappUrl ? button(p.whatsappUrl, "Le relancer sur WhatsApp") : "<p>Pas de numéro WhatsApp.</p>"
  }<p style="color:#6B7280;font-size:13px">Souvent, c'est le solde ou la validation Mobile Money qui bloque. Le message propose de l'aider et redonne le lien de la page.</p>`;
  return { subject, html: layout(subject, body), text: [...lines, p.whatsappUrl ?? ""].join("\n") };
}

/** Relance d'un paiement du guide abandonné ou échoué (2 emails, src/lib/guide-rules.ts). Aucune fausse urgence. */
export function guideRelanceEmail(p: { kind: "help" | "last"; name?: string | null; failed: boolean; checkoutUrl: string; whatsappUrl: string; price: string; unsubscribe: string }) {
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const helloText = p.name ? `Bonjour ${p.name},` : "Bonjour,";
  const subject =
    p.kind === "help"
      ? p.failed
        ? "Votre paiement du Guide des maisons n'a pas abouti"
        : "Votre Guide des maisons vous attend"
      : "Dernier rappel : votre Guide des maisons";
  const paragraphs =
    p.kind === "help"
      ? [
          p.failed
            ? "Votre paiement du Guide WooPlans des maisons n'a pas abouti. Souvent, c'est le solde ou la validation Mobile Money qui bloque : vous pouvez réessayer en une minute."
            : "Vous avez commencé à commander le Guide WooPlans des maisons, sans aller jusqu'au paiement.",
          `Pour rappel : 100 villas et duplex classés par budget, avec la surface et le terrain de chacun. ${p.price}, reçu tout de suite par email et sur WhatsApp.`,
        ]
      : [
          "C'est mon dernier message à ce sujet. Si vous préparez la construction de votre maison, le guide vous montre en quelques minutes ce que votre budget permet de construire.",
          `${p.price}, paiement par Mobile Money ou carte.`,
        ];
  const cta = p.kind === "help" && p.failed ? "Réessayer le paiement" : "Recevoir le guide";
  const help = `Un souci pour payer ? <a href="${p.whatsappUrl}" style="color:#0F5B59;font-weight:600">Écrivez-moi sur WhatsApp</a>, je vous aide.`;
  const body = `<p>${hello}</p>${paragraphs.map((t) => `<p>${escape(t)}</p>`).join("")}${button(p.checkoutUrl, cta)}<p>${help}</p><p>Tao, fondateur de WooPlans</p>`;
  const text = [helloText, ...paragraphs, `${cta} : ${p.checkoutUrl}`, `Un souci pour payer ? WhatsApp : ${p.whatsappUrl}`, "Tao, fondateur de WooPlans", `Ne plus recevoir ces emails : ${p.unsubscribe}`].join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/**
 * Annonce de l'extrait en ligne aux acheteurs déjà livrés (23 nov. 2026), envoyée une fois depuis l'admin :
 * leur lien personnel, les 5 maisons débloquées et toutes les autres à parcourir.
 */
export function extraitWebAnnounceEmail(p: { name?: string | null; webUrl: string; models: number; total: number; unsubscribe: string }) {
  const subject = "Votre extrait est maintenant en ligne";
  const hello = p.name ? `Bonjour ${escape(p.name)},` : "Bonjour,";
  const lines = [
    `Votre Extrait du Catalogue Premium est maintenant aussi en ligne, sur votre téléphone : vos ${p.models} maisons avec leurs rendus 3D, leurs plans cotés et leurs devis poste par poste, et la fiche PDF de chacune.`,
    `Vous pouvez aussi parcourir les rendus des ${Math.max(p.total - p.models, 0)} autres maisons du catalogue.`,
  ];
  const body = `<p>${hello}</p>${lines.map((l) => `<p>${escape(l)}</p>`).join("")}${button(p.webUrl, "Ouvrir mon extrait")}<p style="color:#6B7280;font-size:13px">Ce lien est personnel.</p><p>Tao, fondateur de WooPlans</p>`;
  const text = [p.name ? `Bonjour ${p.name},` : "Bonjour,", ...lines, `Ouvrir mon extrait : ${p.webUrl}`, "Ce lien est personnel.", "Tao, fondateur de WooPlans", `Ne plus recevoir ces emails : ${p.unsubscribe}`].join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}

/**
 * Relance manuelle d'un panier abandonné ou échoué (bouton « Relancer par email » de /admin/relances, 12 déc. 2026).
 * Une seule par panier ; s'ajoute aux emails automatiques.
 */
export function cartRelanceEmail(p: {
  firstName: string;
  failed: boolean;
  productLabel: string;
  priceSentence: string;
  link: string;
  whatsappUrl: string;
  unsubscribe: string;
}) {
  const hello = p.firstName ? `Bonjour ${p.firstName},` : "Bonjour,";
  const subject = p.failed ? `Votre paiement du ${p.productLabel} n'a pas abouti` : `Votre commande du ${p.productLabel}`;
  const paragraphs = [
    p.failed
      ? `Votre paiement du ${p.productLabel} WOOPLANS n'a pas abouti. Souvent, c'est le solde ou la validation Mobile Money qui bloque : vous pouvez réessayer en une minute.`
      : `Vous avez commencé à commander le ${p.productLabel} WOOPLANS, sans aller jusqu'au paiement. Avez-vous rencontré un souci ?`,
    p.priceSentence,
  ].filter(Boolean);
  const cta = p.failed ? "Réessayer le paiement" : "Reprendre ma commande";
  const help = `Une question ou un souci pour payer ? Répondez à cet email ou <a href="${p.whatsappUrl}" style="color:#0F5B59;font-weight:600">écrivez-moi sur WhatsApp</a>.`;
  const body = `<p>${escape(hello)}</p>${paragraphs.map((t) => `<p>${escape(t)}</p>`).join("")}${button(p.link, cta)}<p>${help}</p><p>Tao, fondateur de WooPlans</p>`;
  const text = [hello, ...paragraphs, `${cta} : ${p.link}`, `Une question ? WhatsApp : ${p.whatsappUrl}`, "Tao, fondateur de WooPlans", `Ne plus recevoir ces emails : ${p.unsubscribe}`].join("\n\n");
  return { subject, html: layout(subject, body, p.unsubscribe), text };
}
