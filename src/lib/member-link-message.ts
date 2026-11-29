/**
 * Message WhatsApp d'accès à l'espace Premium (admin → ventes), pour les acheteurs qui ne trouvent pas l'email.
 * Le lien ouvre /connexion avec l'email et le lien personnel pré-remplis : le client appuie seulement sur « Se connecter ».
 * Le jeton est dans le fragment (#lien=…), jamais envoyé au serveur ni lu par l'aperçu de lien de WhatsApp.
 */
export function memberLinkPath(email: string, token: string) {
  return `/connexion?email=${encodeURIComponent(email)}#lien=${encodeURIComponent(token)}`;
}

export function memberLinkMessage(params: { name: string | null; url: string; days: number }) {
  const first = (params.name || "").trim().split(/\s+/)[0];
  return [
    `Bonjour${first ? ` ${first}` : ""}, merci pour votre achat chez WOOPLANS.`,
    "Voici votre accès direct à l'espace Premium : votre email et votre accès sont déjà remplis, appuyez simplement sur « Se connecter ».",
    `👉 ${params.url}`,
    `Gardez ce message : le lien vous reconnecte pendant ${params.days} jours. Ne le partagez pas, il est personnel.`,
    "Une question ? Répondez simplement à ce message.",
  ].join("\n\n");
}

export function whatsappUrl(phone: string, text: string) {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}
