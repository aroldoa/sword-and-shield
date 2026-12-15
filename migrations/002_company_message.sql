-- Adds optional company and message columns (sent by the Platinum page's forms).
-- Safe to run more than once. Until it's run, those leads are still saved without
-- the two extras, and the extras are written to the server log.

ALTER TABLE sword_shield_leads ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE sword_shield_leads ADD COLUMN IF NOT EXISTS message TEXT;
