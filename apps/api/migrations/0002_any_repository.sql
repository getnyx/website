-- Demo scans of any public GitHub repository, opened in Nyx's own UI.
-- `target` now holds the repository ("owner/name"); `preset` stays 'default'.
ALTER TABLE jobs ADD COLUMN ref TEXT;
-- R2 key of the Nyx state bundle the demo container opens.
ALTER TABLE jobs ADD COLUMN bundle_key TEXT;
-- The scan summary (packages/schemas demoSummary) as JSON.
ALTER TABLE jobs ADD COLUMN summary TEXT;
-- Recently finished scans for the demo's front page.
CREATE INDEX jobs_recent ON jobs (status, completed_at);
