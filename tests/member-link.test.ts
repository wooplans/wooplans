import assert from "node:assert/strict";
import { test } from "node:test";
import { memberLinkMessage, memberLinkPath, whatsappUrl } from "../src/lib/member-link-message.ts";

test("lien d'accès : email dans l'adresse, jeton dans le fragment (jamais envoyé au serveur)", () => {
  const path = memberLinkPath("awa+test@gmail.com", "abc.def");
  assert.equal(path, "/connexion?email=awa%2Btest%40gmail.com#lien=abc.def");
});

test("message d'accès : prénom, lien et durée", () => {
  const text = memberLinkMessage({ name: "Awa KONE", url: "https://wooplans.com/connexion?email=a#lien=x", days: 60 });
  assert.match(text, /^Bonjour Awa,/);
  assert.ok(text.includes("https://wooplans.com/connexion?email=a#lien=x"));
  assert.ok(text.includes("60 jours"));
  assert.match(memberLinkMessage({ name: null, url: "u", days: 60 }), /^Bonjour, merci/);
});

test("lien WhatsApp : numéro nettoyé, texte encodé (le # du lien reste dans le message)", () => {
  const url = whatsappUrl("+237 6 53 76 99 98", "a #lien=x");
  assert.equal(url, "https://wa.me/237653769998?text=a%20%23lien%3Dx");
});
