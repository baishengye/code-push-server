-- Runs inside db.ts's schema transaction. Keep the app identity even when
-- the device switches deployment or reports the binary (package_id = 0).
ALTER TABLE log_report_deploy ADD COLUMN appid integer;
ALTER TABLE log_report_deploy ALTER COLUMN previous_label TYPE varchar(100);
UPDATE log_report_deploy AS l
SET appid = d.appid
FROM packages p JOIN deployments d ON d.id = p.deployment_id
WHERE p.id = l.package_id;

CREATE INDEX log_report_deploy_device
  ON log_report_deploy (appid, client_unique_id, id DESC) WHERE deleted_at IS NULL;

-- A failed launch leaves the last successful package in use. Select the
-- latest state before excluding deleted packages to avoid reviving older ones.
WITH latest AS (
  SELECT DISTINCT ON (appid, client_unique_id) package_id
  FROM log_report_deploy
  WHERE deleted_at IS NULL AND appid IS NOT NULL AND client_unique_id <> ''
    AND status IN (0, 1)
  ORDER BY appid, client_unique_id, id DESC
), counts AS (
  SELECT l.package_id, count(*)::integer AS active
  FROM latest l
  JOIN packages p ON p.id = l.package_id AND p.deleted_at IS NULL
  JOIN deployments d ON d.id = p.deployment_id AND d.deleted_at IS NULL
  GROUP BY l.package_id
), corrected AS (
  SELECT m.id, COALESCE(c.active, 0) AS active
  FROM packages_metrics m LEFT JOIN counts c ON c.package_id = m.package_id
  WHERE m.deleted_at IS NULL
)
UPDATE packages_metrics m
SET active = c.active
FROM corrected c
WHERE m.id = c.id AND m.active <> c.active;
