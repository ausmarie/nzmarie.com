ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS median_weekly_rent NUMERIC(10, 2);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS est_median_value NUMERIC(14, 2);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS population_growth_5yr NUMERIC(6, 2);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS population INTEGER;

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS housing_profile VARCHAR(32);

ALTER TABLE suburb_evaluations
  ADD COLUMN IF NOT EXISTS school_zone_tier VARCHAR(32);
