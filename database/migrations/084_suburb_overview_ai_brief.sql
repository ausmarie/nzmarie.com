ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS suburb_overview TEXT;

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS ai_outreach_brief JSONB;

UPDATE suburb_evaluations
SET median_hh_income = median_hh_income * 1000
WHERE median_hh_income > 0
  AND median_hh_income < 1000;

UPDATE suburb_evaluations
SET est_median_value = est_median_value * 1000000
WHERE est_median_value > 0
  AND est_median_value < 100;
