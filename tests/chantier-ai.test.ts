import { test } from "node:test";
import assert from "node:assert/strict";
import { applyProtocol, chantierAiUserPrompt, leadStageFor, parseChantierAi } from "../src/lib/chantier-ai-rules.ts";

const now = new Date("2026-11-25T10:00:00Z");
const ids = ["accueil", "proforma", "pas-de-dossier"];

test("réponse valide : étape, terrain, relance, message", () => {
  const r = parseChantierAi(
    '{"step":"attente","land":"Dimensions","land_details":"20 × 15 m","relief":"plat","summary":"En voyage.","next_action":"Relancer vendredi.","message_id":"pas-de-dossier","follow_up":"2026-11-28","lost_reason":"x"}',
    ids,
    now,
  );
  assert.deepEqual(r, { step: "attente", land: "dimensions", landDetails: "20 × 15 m", relief: "plat", summary: "En voyage.", nextAction: "Relancer vendredi.", messageId: "pas-de-dossier", followUp: "2026-11-28", lostReason: "", awaitingReply: true, heat: "tiede", priority: 0, priorityReason: "" });
});

test("bornes et valeurs inconnues", () => {
  const r = parseChantierAi('texte {"step":"proforma","land":"?","message_id":"inexistant","follow_up":"2020-01-01"} fin', ids, now)!;
  assert.equal(r.land, "aucun");
  assert.equal(r.messageId, null);
  assert.equal(r.followUp, "2026-11-25");
  assert.equal(parseChantierAi('{"step":"proforma","follow_up":"2030-01-01"}', ids, now)!.followUp, "2027-03-25");
  assert.equal(parseChantierAi('{"step":"perdu","follow_up":"2026-11-30","lost_reason":"pas de terrain"}', ids, now)!.followUp, null);
  assert.equal(parseChantierAi('{"step":"inconnu"}', ids, now), null);
  assert.equal(parseChantierAi("pas de json", ids, now), null);
  assert.equal(parseChantierAi('{"step":"accueil","awaiting_reply":false}', ids, now)!.awaitingReply, false);
});

test("colonne CRM : engagement avant le devis, jamais de recul après commande", () => {
  assert.equal(leadStageFor("proforma", "chaud"), "devis");
  assert.equal(leadStageFor("engage", "devis"), "commande");
  assert.equal(leadStageFor("perdu", "production"), "production");
  assert.equal(leadStageFor("attente", "devis", "tiede"), "tiede");
  assert.equal(leadStageFor("terrain", "tiede", "chaud"), "brulant");
  assert.equal(leadStageFor("accueil", "perdu", "chaud"), "chaud");
  assert.equal(leadStageFor("accueil", "tiede", "froid"), "froid");
});

test("IA : niveau d'engagement et priorité lus, bornés, par défaut selon l'étape", () => {
  const r = parseChantierAi('{"step":"accueil","heat":"brûlant","priority":140,"priority_reason":"attend depuis 2 jours"}', ids, now)!;
  assert.equal(r.heat, "brulant");
  assert.equal(r.priority, 100);
  assert.equal(r.priorityReason, "attend depuis 2 jours");
  assert.equal(parseChantierAi('{"step":"terrain"}', ids, now)!.heat, "brulant");
  assert.equal(parseChantierAi('{"step":"attente"}', ids, now)!.heat, "tiede");
  assert.equal(parseChantierAi('{"step":"perdu","priority":80}', ids, now)!.priority, 0);
});

test("tiède/froid selon le profil, sauf s'il écrit : la colonne suit son engagement (au plus chaud)", () => {
  const base = parseChantierAi('{"step":"accueil","heat":"brulant","priority":90,"awaiting_reply":false}', ids, now)!;
  const silent = applyProtocol(base, "bientot", now);
  assert.equal(silent.heat, "tiede");
  assert.equal(silent.priority, 15);
  assert.equal(applyProtocol(base, "projet", now).heat, "froid");
  const talking = applyProtocol({ ...base, awaitingReply: true }, "bientot", now);
  assert.equal(talking.heat, "chaud");
  assert.equal(talking.priority, 90);
});

test("prompt : date du jour avec le jour de la semaine, conversation lisible", () => {
  const p = chantierAiUserPrompt("C-D4-AP-4821", [{ direction: "in", type: "audio", body: null, transcript: "Je suis au village", sentAt: now }], [{ id: "accueil", title: "Premier message" }], now);
  assert.match(p, /2026-11-25 \(mercredi\)/);
  assert.match(p, /Client : \[note vocale\] Je suis au village/);
  assert.match(p, /accueil \(Premier message\)/);
});

test("tièdes et froids : en attente 60 jours, un seul message, sauf si la conversation a changé la donne", () => {
  const base = parseChantierAi('{"step":"accueil","message_id":"accueil","follow_up":"2026-11-26"}', ["accueil", "tiede", "froid"], now)!;
  const t = applyProtocol(base, "bientot", now);
  assert.equal(t.step, "attente");
  assert.equal(t.messageId, "tiede");
  assert.equal(t.followUp, "2027-01-24");
  assert.equal(t.nurture, true);
  assert.equal(applyProtocol(base, "projet", now).messageId, "froid");
  assert.equal(applyProtocol(base, "pret", now).step, "accueil");
  assert.equal(applyProtocol({ ...base, step: "terrain" }, "bientot", now).step, "terrain");
});

test("audio envoyé par Tao (non transcrit) : l'IA sait qu'il attend une réponse", () => {
  const p = chantierAiUserPrompt("C-V3-AP-0001", [{ direction: "out", type: "audio", body: null, transcript: null, sentAt: now }], [], now);
  assert.match(p, /WooPlans : \[note vocale de Tao, non transcrite : .*attend la réponse du client\]/);
});

test("question du prospect : attend une réponse, jamais perdu", () => {
  const lost = parseChantierAi('{"step":"perdu","lost_reason":"a déjà ses plans","awaiting_reply":false}', [], now)!;
  const r = applyProtocol(lost, "projet", now, "Mais rendre la maison comme sur l'autre photo c'est un petit problème nor?");
  assert.equal(r.awaitingReply, true);
  assert.equal(r.step, "attente");
  assert.equal(r.lostReason, "");
  assert.equal(applyProtocol(lost, "pret", now, "Vous êtes où ?").step, "accueil");
  assert.equal(applyProtocol(lost, "projet", now, "Ok").step, "perdu");
});
