CREATE TABLE IF NOT EXISTS suburb_evaluations (
  suburb_id UUID PRIMARY KEY REFERENCES report_suburbs(id) ON DELETE CASCADE,
  suburb_name VARCHAR(200) NOT NULL UNIQUE,
  geo_group VARCHAR(100) NOT NULL,
  school_score NUMERIC(4,2),
  transport_score NUMERIC(4,2),
  sellability_score NUMERIC(4,2),
  manual_level SMALLINT,
  first_pass_completed_override BOOLEAN,
  pause_sending BOOLEAN NOT NULL DEFAULT FALSE,
  school_notes TEXT,
  transport_notes TEXT,
  sellability_notes TEXT,
  override_reason TEXT,
  override_expires_at TIMESTAMPTZ,
  updated_by VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_suburb_eval_school CHECK (school_score IS NULL OR (school_score >= 1 AND school_score <= 10)),
  CONSTRAINT chk_suburb_eval_transport CHECK (transport_score IS NULL OR (transport_score >= 1 AND transport_score <= 10)),
  CONSTRAINT chk_suburb_eval_sellability CHECK (sellability_score IS NULL OR (sellability_score >= 1 AND sellability_score <= 10)),
  CONSTRAINT chk_suburb_eval_manual_level CHECK (manual_level IS NULL OR manual_level IN (1, 2, 3))
);

CREATE INDEX IF NOT EXISTS idx_suburb_evaluations_geo_group
  ON suburb_evaluations(geo_group, suburb_name);

CREATE TABLE IF NOT EXISTS suburb_score_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  suburb_id UUID NOT NULL REFERENCES report_suburbs(id) ON DELETE CASCADE,
  suburb_name VARCHAR(200) NOT NULL,
  period_key VARCHAR(32) NOT NULL,
  window_days INT NOT NULL,
  score_version VARCHAR(20) NOT NULL DEFAULT 'v1',
  computed_level SMALLINT NOT NULL,
  effective_level SMALLINT NOT NULL,
  dispatch_status VARCHAR(40) NOT NULL,
  opportunity_score NUMERIC(5,2) NOT NULL,
  send_priority_score NUMERIC(5,2) NOT NULL,
  confidence VARCHAR(16) NOT NULL,
  metrics JSONB NOT NULL,
  component_scores JSONB NOT NULL,
  reasons JSONB NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_suburb_score_snapshot UNIQUE (suburb_id, period_key, window_days, score_version)
);

CREATE INDEX IF NOT EXISTS idx_suburb_snapshots_lookup
  ON suburb_score_snapshots(period_key, window_days, score_version, effective_level ASC, send_priority_score DESC, suburb_name ASC);

CREATE TABLE IF NOT EXISTS suburb_decision_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  suburb_id UUID NOT NULL REFERENCES report_suburbs(id) ON DELETE CASCADE,
  suburb_name VARCHAR(200) NOT NULL,
  action VARCHAR(50) NOT NULL,
  previous_level SMALLINT,
  new_level SMALLINT,
  reason TEXT,
  actor_email VARCHAR(255) NOT NULL,
  expires_at TIMESTAMPTZ,
  snapshot_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_suburb_decision_logs_suburb
  ON suburb_decision_logs(suburb_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_properties_suburb_covering_eval
  ON properties(suburb) STORING (no_junk_mail, sale_status);

CREATE INDEX IF NOT EXISTS idx_outreach_properties_suburb_covering_eval
  ON outreach_properties(suburb) STORING (status, last_sent_at);

INSERT INTO suburb_evaluations (suburb_id, suburb_name, geo_group)
SELECT
  rs.id,
  rs.name,
  CASE rs.name
    WHEN 'Torbay' THEN 'East Coast Bays'
    WHEN 'Waiake' THEN 'East Coast Bays'
    WHEN 'Browns Bay' THEN 'East Coast Bays'
    WHEN 'Rothesay Bay' THEN 'East Coast Bays'
    WHEN 'Murrays Bay' THEN 'East Coast Bays'
    WHEN 'Mairangi Bay' THEN 'East Coast Bays'
    WHEN 'Campbells Bay' THEN 'East Coast Bays'
    WHEN 'Castor Bay' THEN 'East Coast Bays'
    WHEN 'Northcross' THEN 'Albany & North'
    WHEN 'Oteha' THEN 'Albany & North'
    WHEN 'Albany' THEN 'Albany & North'
    WHEN 'Pinehill' THEN 'Albany & North'
    WHEN 'Rosedale' THEN 'Albany & North'
    WHEN 'Schnapper Rock' THEN 'Albany & North'
    WHEN 'Long Bay' THEN 'Albany & North'
    WHEN 'Fairview Heights' THEN 'Albany & North'
    WHEN 'Greenhithe' THEN 'Albany & North'
    WHEN 'Unsworth Heights' THEN 'Albany & North'
    WHEN 'Sunnynook' THEN 'Central North Shore'
    WHEN 'Totara Vale' THEN 'Central North Shore'
    WHEN 'Forrest Hill' THEN 'Central North Shore'
    WHEN 'Wairau Valley' THEN 'Central North Shore'
    WHEN 'Milford' THEN 'Central North Shore'
    WHEN 'Hillcrest' THEN 'Central North Shore'
    WHEN 'Takapuna' THEN 'Central North Shore'
    WHEN 'Glenfield' THEN 'Western North Shore'
    WHEN 'Bayview' THEN 'Western North Shore'
    WHEN 'Birkdale' THEN 'Western North Shore'
    WHEN 'Beach Haven' THEN 'Western North Shore'
    WHEN 'Birkenhead' THEN 'Western North Shore'
    WHEN 'Northcote' THEN 'Western North Shore'
    WHEN 'Chatswood' THEN 'Western North Shore'
    WHEN 'Northcote Point' THEN 'Western North Shore'
    WHEN 'Hauraki' THEN 'Devonport Peninsula'
    WHEN 'Belmont' THEN 'Devonport Peninsula'
    WHEN 'Bayswater' THEN 'Devonport Peninsula'
    WHEN 'Narrow Neck' THEN 'Devonport Peninsula'
    WHEN 'Devonport' THEN 'Devonport Peninsula'
    WHEN 'Stanley Point' THEN 'Devonport Peninsula'
    ELSE COALESCE(NULLIF(rs.region, ''), 'North Shore')
  END
FROM report_suburbs rs
WHERE rs.is_active = TRUE
  AND rs.name <> 'North Shore'
  AND rs.name IN (
    'Northcross', 'Oteha', 'Torbay', 'Fairview Heights', 'Waiake',
    'Browns Bay', 'Long Bay', 'Pinehill', 'Rothesay Bay', 'Murrays Bay',
    'Albany', 'Rosedale', 'Mairangi Bay', 'Campbells Bay', 'Sunnynook',
    'Unsworth Heights', 'Schnapper Rock', 'Greenhithe', 'Totara Vale',
    'Castor Bay', 'Forrest Hill', 'Bayview', 'Wairau Valley', 'Glenfield',
    'Milford', 'Hillcrest', 'Birkdale', 'Beach Haven', 'Takapuna',
    'Northcote', 'Birkenhead', 'Hauraki', 'Chatswood', 'Northcote Point',
    'Belmont', 'Bayswater', 'Narrow Neck', 'Devonport', 'Stanley Point'
  )
ON CONFLICT (suburb_id) DO NOTHING;
