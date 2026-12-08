-- CRM plans complets (8 déc. 2026) : les colonnes « Demande » et « Qualification » deviennent des niveaux d'engagement
-- (froid, tiède, chaud, brûlant), et l'IA note la priorité de chaque relance.
ALTER TABLE `chantier_requests` ADD `ai_heat` text;
--> statement-breakpoint
ALTER TABLE `chantier_requests` ADD `ai_priority` integer;
--> statement-breakpoint
ALTER TABLE `chantier_requests` ADD `ai_priority_reason` text;
--> statement-breakpoint
-- Fiches existantes : niveau déduit du dossier (étape de l'IA, sinon profil du formulaire), « tiède » si inconnu.
UPDATE `leads` SET `stage` = CASE
  WHEN EXISTS (SELECT 1 FROM `chantier_requests` c WHERE c.lead_id = leads.id AND c.ai_step = 'terrain') THEN 'brulant'
  WHEN EXISTS (SELECT 1 FROM `chantier_requests` c WHERE c.lead_id = leads.id AND c.profile = 'pret') THEN 'chaud'
  WHEN EXISTS (SELECT 1 FROM `chantier_requests` c WHERE c.lead_id = leads.id AND c.profile IN ('projet', 'a_ses_plans')) THEN 'froid'
  ELSE 'tiede'
END
WHERE `stage` IN ('demande', 'qualification');
