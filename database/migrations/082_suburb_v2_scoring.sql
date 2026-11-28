ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS median_hh_income NUMERIC(12, 2);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS gross_rental_yield NUMERIC(5, 2);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS tier1_freehold_ratio NUMERIC(5, 2);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS school_score_100 NUMERIC(5, 2);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS is_tier1_zone BOOLEAN;

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS safety_score NUMERIC(5, 2);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS median_age SMALLINT;

UPDATE suburb_evaluations
SET school_score_100 = school_score * 10
WHERE school_score_100 IS NULL
  AND school_score IS NOT NULL;

ALTER TABLE campaign_visit_logs
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE report_downloads
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE appraisal_leads
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE;
