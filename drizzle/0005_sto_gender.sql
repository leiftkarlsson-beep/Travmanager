-- Normalize only the horse gender label; preserve timestamps, notes and unrelated data.
UPDATE records
SET payload = json_set(payload, '$.gender', 'Sto')
WHERE module = 'horses' AND json_valid(payload)
  AND lower(replace(trim(json_extract(payload, '$.gender')), 'Ä', 'ä')) = 'märr';
--> statement-breakpoint
-- Keep import baselines consistent so re-sync cannot report false local conflicts.
UPDATE rd_links
SET snapshot = json_set(snapshot, '$.gender', 'Sto')
WHERE category = 'basic' AND json_valid(snapshot)
  AND lower(replace(trim(json_extract(snapshot, '$.gender')), 'Ä', 'ä')) = 'märr';
