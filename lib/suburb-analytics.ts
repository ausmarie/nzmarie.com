import { query } from './db';
import { logAdminAction } from './audit-log';
import {
  getSuburbsOverviewCached,
  invalidateSuburbsOverviewCache,
  setSuburbsOverviewCached,
} from './redis';
import {
  getSuburbGeoGroup,
  normalizeLeadAddressKey,
  resolveCanonicalSuburbName,
  suburbToCampaignSlug,
} from './suburb-geo-groups';
import {
  ComponentScores,
  ScoredSuburbRecord,
  SuburbEvaluationConfig,
  SuburbLevel,
  SuburbMetrics,
  SuburbScoreResult,
  SuburbSortOption,
  HousingProfile,
  SchoolZoneTier,
  computeSuburbScore,
  sortScoredSuburbs,
} from './suburb-scoring';
import { parseSuburbAiOutreachBrief, type SuburbAiOutreachBrief } from './suburb-ai';
import { normalizeIncome, normalizePropertyValue } from './suburb-money';

export const SUBURB_SCORE_VERSION = 'v2.1';

export interface SuburbOverviewSummary {
  totalSuburbs: number;
  level1Count: number;
  level2Count: number;
  level3Count: number;
  pausedCount: number;
  firstPassPendingCount: number;
  totalEligibleUnsent: number;
  totalSent: number;
  totalJunk: number;
  totalUniqueScans: number;
  totalDownloads: number;
  totalDedupedLeads: number;
  totalRawLeads: number;
  totalAppraisals: number;
  totalRawAppraisals: number;
}

export interface SuburbOverviewResponse {
  suburbs: ScoredSuburbRecord[];
  summary: SuburbOverviewSummary;
  availablePeriods: string[];
  totalUnfiltered?: number;
  filters: {
    periodKey: string;
    windowDays: number;
  };
  asOf: string;
  scoreVersion: string;
  stale: boolean;
}

export interface SuburbMarketTrendPoint {
  periodMonth: string;
  medianPrice: number | null;
  salesCount: number;
  daysToSell: number | null;
  priceDiff1yrPct: number | null;
  saleToValPct: number | null;
}

export interface SuburbDecisionLogItem {
  id: string;
  action: string;
  previousLevel: number | null;
  newLevel: number | null;
  reason: string | null;
  actorEmail: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface SuburbStreetItem {
  street: string;
  status: string;
  likedCount: number;
  completedAt: string | null;
}

export interface SuburbDetailResponse {
  suburb: ScoredSuburbRecord;
  marketTrend: SuburbMarketTrendPoint[];
  decisions: SuburbDecisionLogItem[];
  streets: SuburbStreetItem[];
  asOf: string;
  scoreVersion: string;
}

export interface SuburbEvaluationUpdateInput {
  medianHhIncome: number | null;
  medianWeeklyRent: number | null;
  estMedianValue: number | null;
  populationGrowth5yr: number | null;
  population: number | null;
  housingProfile: HousingProfile | null;
  schoolScore: number | null;
  schoolZoneTier: SchoolZoneTier | null;
  safetyScore: number | null;
  medianAge: number | null;
  manualLevel: SuburbLevel | null;
  firstPassCompletedOverride: boolean | null;
  pauseSending: boolean;
  schoolNotes: string | null;
  suburbOverview: string | null;
  aiOutreachBrief: SuburbAiOutreachBrief | null;
  overrideReason: string | null;
  overrideExpiresAt: string | null;
}

interface ReportSuburbRow {
  id: string;
  name: string;
  sort_order: number | string;
}

interface SuburbEvalRow {
  suburb_id: string;
  suburb_name: string;
  geo_group: string;
  median_hh_income: string | number | null;
  median_weekly_rent: string | number | null;
  est_median_value: string | number | null;
  population_growth_5yr: string | number | null;
  population: string | number | null;
  housing_profile: string | null;
  school_score_100: string | number | null;
  school_zone_tier: string | null;
  safety_score: string | number | null;
  median_age: string | number | null;
  manual_level: number | null;
  first_pass_completed_override: boolean | null;
  pause_sending: boolean;
  school_notes: string | null;
  suburb_overview: string | null;
  ai_outreach_brief: unknown;
  override_reason: string | null;
  override_expires_at: string | Date | null;
  updated_by: string | null;
  updated_at: string | Date | null;
}

interface SnapshotRow {
  suburb_id: string;
  suburb_name: string;
  computed_level: number;
  effective_level: number;
  dispatch_status: string;
  opportunity_score: string | number;
  send_priority_score: string | number;
  confidence: string;
  metrics: SuburbMetrics;
  component_scores: ComponentScores;
  reasons: string[];
  computed_at: string | Date;
}

export function normalizeWindowDays(value: string | null | undefined): number {
  if (value === '30') return 30;
  if (value === '365') return 365;
  if (value === '0' || value === 'all') return 0;
  return 90;
}

export function normalizePeriodKey(value: string | null | undefined): string {
  const trimmed = (value || '').trim().toUpperCase();
  if (/^\d{4}-(?:Q[1-4]|0[1-9]|1[0-2])$/.test(trimmed)) return trimmed;
  return 'all';
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toIsoOrNull(value: unknown): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function mapEvalRow(row: SuburbEvalRow | undefined): SuburbEvaluationConfig {
  if (!row) {
    return {
      schoolScore: null,
      medianHhIncome: null,
      medianWeeklyRent: null,
      estMedianValue: null,
      populationGrowth5yr: null,
      population: null,
      housingProfile: null,
      schoolZoneTier: null,
      safetyScore: null,
      medianAge: null,
      manualLevel: null,
      firstPassCompletedOverride: null,
      pauseSending: false,
      overrideReason: null,
      overrideExpiresAt: null,
      schoolNotes: null,
      suburbOverview: null,
      aiOutreachBrief: null,
      updatedBy: null,
      updatedAt: null,
    };
  }
  const ml = row.manual_level === 1 || row.manual_level === 2 || row.manual_level === 3
    ? (row.manual_level as SuburbLevel)
    : null;
  const medianHhIncome = toNumberOrNull(row.median_hh_income);
  const estMedianValue = toNumberOrNull(row.est_median_value);

  return {
    medianHhIncome: medianHhIncome === null ? null : normalizeIncome(medianHhIncome),
    medianWeeklyRent: toNumberOrNull(row.median_weekly_rent),
    estMedianValue: estMedianValue === null ? null : normalizePropertyValue(estMedianValue),
    populationGrowth5yr: toNumberOrNull(row.population_growth_5yr),
    population: toNumberOrNull(row.population),
    housingProfile:
      row.housing_profile === 'large_freehold' ||
      row.housing_profile === 'mixed' ||
      row.housing_profile === 'high_density'
        ? row.housing_profile
        : null,
    schoolScore: toNumberOrNull(row.school_score_100),
    schoolZoneTier:
      row.school_zone_tier === 'tier1_core' ||
      row.school_zone_tier === 'tier2_solid' ||
      row.school_zone_tier === 'standard_non_priority'
        ? row.school_zone_tier
        : null,
    safetyScore: toNumberOrNull(row.safety_score),
    medianAge: toNumberOrNull(row.median_age),
    manualLevel: ml,
    firstPassCompletedOverride:
      typeof row.first_pass_completed_override === 'boolean'
        ? row.first_pass_completed_override
        : null,
    pauseSending: Boolean(row.pause_sending),
    overrideReason: row.override_reason ?? null,
    overrideExpiresAt: toIsoOrNull(row.override_expires_at),
    schoolNotes: row.school_notes ?? null,
    suburbOverview: row.suburb_overview ?? null,
    aiOutreachBrief: parseSuburbAiOutreachBrief(row.ai_outreach_brief),
    updatedBy: row.updated_by ?? null,
    updatedAt: toIsoOrNull(row.updated_at),
  };
}

function createEmptyMetrics(): SuburbMetrics {
  return {
    totalProperties: 0,
    noJunkProperties: 0,
    onMarketSaleCount: 0,
    outreachTotal: 0,
    eligibleUnsent: 0,
    windowSent: 0,
    totalSentAllTime: 0,
    passCount: 0,
    windowJunk: 0,
    lastSentAt: null,
    scanPv: 0,
    scanUniqueDevices: 0,
    scanNewDevices: 0,
    scanRepeatDevices: 0,
    rawDownloads: 0,
    dedupedDownloads: 0,
    rawLeads: 0,
    dedupedLeads: 0,
    rawAppraisals: 0,
    dedupedAppraisals: 0,
    activeOrConvertedLeads: 0,
    marketMedianPrice: null,
    marketDaysToSell: null,
    marketMonthlySales: null,
    marketPriceDiff1yrPct: null,
    marketSaleToValPct: null,
    marketLatestMonth: null,
    streetsCompleted: 0,
    streetsInProgress: 0,
  };
}

export function buildOverviewSummary(items: ScoredSuburbRecord[]): SuburbOverviewSummary {
  const summary: SuburbOverviewSummary = {
    totalSuburbs: items.length,
    level1Count: 0,
    level2Count: 0,
    level3Count: 0,
    pausedCount: 0,
    firstPassPendingCount: 0,
    totalEligibleUnsent: 0,
    totalSent: 0,
    totalJunk: 0,
    totalUniqueScans: 0,
    totalDownloads: 0,
    totalDedupedLeads: 0,
    totalRawLeads: 0,
    totalAppraisals: 0,
    totalRawAppraisals: 0,
  };

  for (const item of items) {
    if (item.score.effectiveLevel === 1) summary.level1Count += 1;
    else if (item.score.effectiveLevel === 2) summary.level2Count += 1;
    else summary.level3Count += 1;

    if (item.score.dispatchStatus === 'paused_after_first_pass') summary.pausedCount += 1;
    if (item.score.dispatchStatus === 'first_pass_pending') summary.firstPassPendingCount += 1;

    summary.totalEligibleUnsent += item.metrics.eligibleUnsent;
    summary.totalSent += item.metrics.windowSent;
    summary.totalJunk += item.metrics.windowJunk;
    summary.totalUniqueScans += item.metrics.scanUniqueDevices;
    summary.totalDownloads += item.metrics.dedupedDownloads;
    summary.totalDedupedLeads += item.metrics.dedupedLeads;
    summary.totalRawLeads += item.metrics.rawLeads;
    summary.totalAppraisals += item.metrics.dedupedAppraisals;
    summary.totalRawAppraisals += item.metrics.rawAppraisals;
  }

  return summary;
}

function getCacheKey(periodKey: string, windowDays: number): string {
  return `suburbs:overview:${windowDays}:${periodKey}:${SUBURB_SCORE_VERSION}`;
}

async function ensureEvaluationsSeeded(suburbs: ReportSuburbRow[]): Promise<void> {
  if (suburbs.length === 0) return;
  const valuesSql: string[] = [];
  const params: unknown[] = [];
  for (const s of suburbs) {
    const idx = params.length + 1;
    params.push(s.id, s.name, getSuburbGeoGroup(s.name));
    valuesSql.push(`($${idx}, $${idx + 1}, $${idx + 2})`);
  }
  await query(
    `INSERT INTO suburb_evaluations (suburb_id, suburb_name, geo_group)
     VALUES ${valuesSql.join(', ')}
     ON CONFLICT (suburb_id) DO NOTHING`,
    params
  );
}

async function fetchActiveSuburbs(): Promise<ReportSuburbRow[]> {
  const res = await query<ReportSuburbRow>(
    `SELECT id, name, sort_order
     FROM report_suburbs
     WHERE is_active = TRUE
       AND name <> 'North Shore'
     ORDER BY sort_order ASC, name ASC`
  );
  return res.rows;
}

async function fetchAvailablePeriods(): Promise<string[]> {
  const res = await query<{ quarter_key: string }>(
    `SELECT DISTINCT quarter_key
     FROM outreach_property_quarter_status
     WHERE quarter_key ~ '^[0-9]{4}-(Q[1-4]|0[1-9]|1[0-2])$'
     ORDER BY quarter_key DESC`
  );
  return res.rows.map((r) => r.quarter_key);
}

async function aggregateFreshMetrics(
  suburbs: ReportSuburbRow[],
  periodKey: string,
  windowDays: number
): Promise<Map<string, SuburbMetrics>> {
  const knownNames = suburbs.map((s) => s.name);
  const metricsMap = new Map<string, SuburbMetrics>();
  const slugToName = new Map<string, string>();
  for (const name of knownNames) {
    metricsMap.set(name, createEmptyMetrics());
    slugToName.set(suburbToCampaignSlug(name), name);
  }

  const windowStart = windowDays > 0
    ? new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000)
    : null;

  const isPeriodFiltered = periodKey !== 'all';

  const [
    propRes,
    passRes,
    outreachRes,
    windowSendRes,
    quarterRes,
    visitRes,
    downloadRes,
    leadsRes,
    appraisalsRes,
    marketRes,
    streetRes,
  ] = await Promise.all([
    query<{
      suburb: string;
      total_props: string | number;
      junk_props: string | number;
      on_market_cnt: string | number;
    }>(
      `SELECT
         suburb,
         COUNT(*)::int AS total_props,
         COUNT(*) FILTER (WHERE no_junk_mail = TRUE)::int AS junk_props,
         COUNT(*) FILTER (WHERE sale_status IS NOT NULL AND sale_status <> '')::int AS on_market_cnt
       FROM properties
       WHERE suburb = ANY($1)
       GROUP BY suburb`,
      [knownNames]
    ),
    query<{
      suburb: string;
      pass_count: string | number;
    }>(
      `SELECT
         suburb,
         COUNT(DISTINCT quarter_key)::int AS pass_count
       FROM outreach_property_quarter_status
       WHERE suburb = ANY($1)
         AND (status IN ('sent', 'partial') OR COALESCE(sent_count, 0) > 0)
       GROUP BY suburb`,
      [knownNames]
    ),
    query<{
      suburb: string;
      outreach_total: string | number;
      sent_all_time: string | number;
      base_unsent: string | number;
      last_sent_at: string | Date | null;
    }>(
      `SELECT
         op.suburb,
         COUNT(*) FILTER (WHERE op.status IN ('pending', 'sent'))::int AS outreach_total,
         SUM(
           CASE
             WHEN op.status = 'sent'
               OR COALESCE(op.total_send_count, 0) > 0
               OR op.last_sent_at IS NOT NULL
               OR op.sent_at IS NOT NULL
             THEN GREATEST(COALESCE(op.total_send_count, 0), 1)
             ELSE 0
           END
         )::int AS sent_all_time,
         COUNT(*) FILTER (
           WHERE (
             (
               op.status = 'pending'
               AND (
                 (
                   COALESCE(op.total_send_count, 0) = 0
                   AND op.last_sent_at IS NULL
                   AND op.sent_at IS NULL
                 )
                 OR COALESCE(op.last_sent_at, op.sent_at::timestamptz) <= NOW() - INTERVAL '75 days'
               )
             )
             OR (
               op.status = 'sent'
               AND COALESCE(op.last_sent_at, op.sent_at::timestamptz) <= NOW() - INTERVAL '75 days'
             )
           )
             AND p.no_junk_mail IS NOT TRUE
         )::int AS base_unsent,
         MAX(COALESCE(op.last_sent_at, op.sent_at::timestamptz)) AS last_sent_at
       FROM outreach_properties op
       LEFT JOIN properties p ON REPLACE(op.property_id::text, '-', '') = p.id
       WHERE op.suburb = ANY($1)
       GROUP BY op.suburb`,
      [knownNames]
    ),
    query<{
      suburb: string;
      window_sent: string | number;
    }>(
      `SELECT
         suburb,
         COUNT(DISTINCT outreach_property_id)::int AS window_sent
       FROM outreach_send_logs
       WHERE suburb = ANY($1)
         AND ($2::timestamptz IS NULL OR sent_at >= $2)
       GROUP BY suburb`,
      [knownNames, windowStart]
    ),
    isPeriodFiltered
      ? query<{
          suburb: string;
        q_unsent: string | number;
          q_sent: string | number;
          q_junk: string | number;
        }>(
          `SELECT
             suburb,
           COUNT(DISTINCT outreach_property_id) FILTER (
             WHERE status NOT IN ('sent', 'partial')
               AND is_junk IS NOT TRUE
           )::int AS q_unsent,
           COUNT(DISTINCT outreach_property_id) FILTER (
             WHERE status IN ('sent', 'partial')
           )::int AS q_sent,
           COUNT(DISTINCT outreach_property_id) FILTER (WHERE is_junk = TRUE)::int AS q_junk
           FROM outreach_property_quarter_status
           WHERE quarter_key = $1
             AND suburb = ANY($2)
           GROUP BY suburb`,
          [periodKey, knownNames]
        )
      : query<{
          suburb: string;
        q_unsent: string | number;
          q_sent: string | number;
          q_junk: string | number;
        }>(
          `SELECT
             suburb,
           0::int AS q_unsent,
             0::int AS q_sent,
             COUNT(DISTINCT outreach_property_id) FILTER (
               WHERE is_junk = TRUE
                 AND ($2::timestamptz IS NULL OR COALESCE(junk_at, updated_at) >= $2)
             )::int AS q_junk
           FROM outreach_property_quarter_status
           WHERE suburb = ANY($1)
           GROUP BY suburb`,
          [knownNames, windowStart]
        ),
    query<{
      campaign_key: string;
      pv: string | number;
      uv: string | number;
      new_devices: string | number;
      repeat_devices: string | number;
    }>(
      `WITH campaign_views AS (
         SELECT
           campaign_key,
           COALESCE(SUM(visit_count)::int, COUNT(*)::int) AS pv
         FROM campaign_visit_logs
         WHERE is_test = FALSE
           AND ($1::timestamptz IS NULL OR created_at >= $1)
         GROUP BY campaign_key
       ),
       device_scans AS (
         SELECT
           campaign_key,
           COUNT(*)::int AS uv,
           COUNT(*) FILTER (WHERE is_new_device)::int AS new_devices,
           COUNT(*) FILTER (WHERE scan_count > 1)::int AS repeat_devices
         FROM (
           SELECT
             campaign_key,
             visitor_hash,
             BOOL_OR(is_new_device = TRUE) AS is_new_device,
             SUM(COALESCE(visit_count, 1))::int AS scan_count
           FROM campaign_visit_logs
           WHERE is_test = FALSE
             AND visitor_hash IS NOT NULL
             AND ($1::timestamptz IS NULL OR created_at >= $1)
           GROUP BY campaign_key, visitor_hash
         ) per_device
         GROUP BY campaign_key
       )
       SELECT
         campaign_views.campaign_key,
         campaign_views.pv,
         COALESCE(device_scans.uv, 0)::int AS uv,
         COALESCE(device_scans.new_devices, 0)::int AS new_devices,
         COALESCE(device_scans.repeat_devices, 0)::int AS repeat_devices
       FROM campaign_views
       LEFT JOIN device_scans USING (campaign_key)`,
      [windowStart]
    ),
    query<{
      suburb: string | null;
      email: string | null;
    }>(
      `SELECT suburb, email
       FROM report_downloads
       WHERE is_test = FALSE
         AND ($1::timestamptz IS NULL OR downloaded_at >= $1)`,
      [windowStart]
    ),
    query<{
      id: string;
      suburb: string | null;
      property_address: string | null;
      status: string | null;
    }>(
      `SELECT id, suburb, property_address, status
       FROM leads
       WHERE is_test = FALSE
         AND ($1::timestamptz IS NULL OR created_at >= $1)`,
      [windowStart]
    ),
    query<{
      id: string;
      suburb: string | null;
      property_address: string | null;
      contact_status: string | null;
      status: string | null;
      lead_id: string | null;
    }>(
      `SELECT id, suburb, property_address, contact_status, status, lead_id
       FROM appraisal_leads
       WHERE is_test = FALSE
         AND ($1::timestamptz IS NULL OR created_at >= $1)`,
      [windowStart]
    ),
    query<{
      region_name: string;
      period_month: string | Date;
      median_price: string | number | null;
      sales_count: string | number | null;
      days_to_sell: string | number | null;
      price_diff_1yr_pct: string | number | null;
      sale_to_valuation_pct: string | number | null;
    }>(
      `SELECT
         region_name,
         period_month,
         median_price,
         sales_count,
         days_to_sell,
         price_diff_1yr_pct,
         sale_to_valuation_pct
       FROM market_monthly_snapshots
       WHERE region_type = 'suburb'
         AND region_name = ANY($1)
         AND period_month >= (
           SELECT COALESCE(MAX(period_month), CURRENT_DATE) - INTERVAL '11 months'
           FROM market_monthly_snapshots
           WHERE region_type = 'suburb'
         )
       ORDER BY region_name ASC, period_month DESC`,
      [knownNames]
    ),
    query<{
      suburb: string;
      completed_cnt: string | number;
      in_progress_cnt: string | number;
    }>(
      `SELECT
         suburb,
         COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_cnt,
         COUNT(*) FILTER (WHERE status <> 'completed')::int AS in_progress_cnt
       FROM admin_street_progress
       WHERE suburb = ANY($1)
       GROUP BY suburb`,
      [knownNames]
    ),
  ]);

  for (const row of propRes.rows) {
    const m = metricsMap.get(row.suburb);
    if (!m) continue;
    m.totalProperties = Number(row.total_props) || 0;
    m.noJunkProperties = Number(row.junk_props) || 0;
    m.onMarketSaleCount = Number(row.on_market_cnt) || 0;
  }

  for (const row of outreachRes.rows) {
    const m = metricsMap.get(row.suburb);
    if (!m) continue;
    m.outreachTotal = Number(row.outreach_total) || 0;
    m.totalSentAllTime = Number(row.sent_all_time) || 0;
    m.eligibleUnsent = Number(row.base_unsent) || 0;
    m.lastSentAt = toIsoOrNull(row.last_sent_at);
  }

  for (const row of passRes.rows) {
    const m = metricsMap.get(row.suburb);
    if (m) m.passCount = Number(row.pass_count) || 0;
  }

  for (const row of windowSendRes.rows) {
    const m = metricsMap.get(row.suburb);
    if (!m) continue;
    m.windowSent = Number(row.window_sent) || 0;
  }

  if (isPeriodFiltered) {
    for (const metrics of metricsMap.values()) {
      metrics.windowSent = 0;
      metrics.windowJunk = 0;
      metrics.eligibleUnsent = 0;
    }
  }

  for (const row of quarterRes.rows) {
    const m = metricsMap.get(row.suburb);
    if (!m) continue;
    const qSent = Number(row.q_sent) || 0;
    const qJunk = Number(row.q_junk) || 0;
    m.windowJunk = qJunk;
    if (isPeriodFiltered) {
      m.windowSent = qSent;
      m.eligibleUnsent = Number(row.q_unsent) || 0;
    }
  }

  for (const row of visitRes.rows) {
    const canonical = slugToName.get(suburbToCampaignSlug(row.campaign_key || ''));
    if (!canonical) continue;
    const m = metricsMap.get(canonical);
    if (!m) continue;
    m.scanPv += Number(row.pv) || 0;
    m.scanUniqueDevices += Number(row.uv) || 0;
    m.scanNewDevices += Number(row.new_devices) || 0;
    m.scanRepeatDevices += Number(row.repeat_devices) || 0;
  }

  const downloadEmailsBySuburb = new Map<string, Set<string>>();
  for (const row of downloadRes.rows) {
    const canonical = resolveCanonicalSuburbName(row.suburb, null, knownNames);
    if (!canonical) continue;
    const m = metricsMap.get(canonical);
    if (!m) continue;
    m.rawDownloads += 1;
    const email = (row.email || '').trim().toLowerCase();
    const key = email || `anon-${m.rawDownloads}`;
    let set = downloadEmailsBySuburb.get(canonical);
    if (!set) {
      set = new Set<string>();
      downloadEmailsBySuburb.set(canonical, set);
    }
    set.add(key);
  }
  for (const [suburb, set] of downloadEmailsBySuburb.entries()) {
    const m = metricsMap.get(suburb);
    if (m) m.dedupedDownloads = set.size;
  }

  const leadAddressKeysBySuburb = new Map<string, Map<string, boolean>>();
  const appraisalAddressKeysBySuburb = new Map<string, Set<string>>();

  for (const row of leadsRes.rows) {
    const canonical = resolveCanonicalSuburbName(row.suburb, row.property_address, knownNames);
    if (!canonical) continue;
    const m = metricsMap.get(canonical);
    if (!m) continue;
    m.rawLeads += 1;
    const key = normalizeLeadAddressKey(row.property_address, canonical) || `lead:${row.id}`;
    const isActive = (row.status || '').toLowerCase() !== 'lost';
    let addressMap = leadAddressKeysBySuburb.get(canonical);
    if (!addressMap) {
      addressMap = new Map<string, boolean>();
      leadAddressKeysBySuburb.set(canonical, addressMap);
    }
    addressMap.set(key, Boolean(addressMap.get(key) || isActive));
  }

  for (const row of appraisalsRes.rows) {
    const canonical = resolveCanonicalSuburbName(row.suburb, row.property_address, knownNames);
    if (!canonical) continue;
    const m = metricsMap.get(canonical);
    if (!m) continue;
    m.rawAppraisals += 1;
    const key = normalizeLeadAddressKey(row.property_address, canonical) || `appraisal:${row.id}`;
    let addressKeys = appraisalAddressKeysBySuburb.get(canonical);
    if (!addressKeys) {
      addressKeys = new Set<string>();
      appraisalAddressKeysBySuburb.set(canonical, addressKeys);
    }
    addressKeys.add(key);
  }

  for (const [suburb, keyMap] of leadAddressKeysBySuburb.entries()) {
    const m = metricsMap.get(suburb);
    if (!m) continue;
    m.dedupedLeads = keyMap.size;
    m.activeOrConvertedLeads = Array.from(keyMap.values()).filter(Boolean).length;
  }
  for (const [suburb, addressKeys] of appraisalAddressKeysBySuburb.entries()) {
    const m = metricsMap.get(suburb);
    if (m) m.dedupedAppraisals = addressKeys.size;
  }

  const marketRowsBySuburb = new Map<string, typeof marketRes.rows>();
  for (const row of marketRes.rows) {
    const arr = marketRowsBySuburb.get(row.region_name) ?? [];
    arr.push(row);
    marketRowsBySuburb.set(row.region_name, arr);
  }

  for (const [suburb, rows] of marketRowsBySuburb.entries()) {
    const m = metricsMap.get(suburb);
    if (!m || rows.length === 0) continue;
    const latest = rows[0];
    const avg = (vals: Array<number | null>): number | null => {
      if (vals.length === 0) return null;
      const valid = vals.filter((v): v is number => v !== null);
      if (valid.length === 0) return null;
      return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100;
    };

    const validPrices = rows
      .map((r) => toNumberOrNull(r.median_price))
      .filter((v): v is number => v !== null && v > 0);
    const validDom = rows
      .map((r) => toNumberOrNull(r.days_to_sell))
      .filter((v): v is number => v !== null && v > 0);
    const validSales = rows
      .map((r) => toNumberOrNull(r.sales_count))
      .filter((v): v is number => v !== null && v > 0);
    const validSaleToVal = rows
      .map((r) => toNumberOrNull(r.sale_to_valuation_pct))
      .filter((v): v is number => v !== null && v > 0);
    const validPriceDiff = rows
      .map((r) => toNumberOrNull(r.price_diff_1yr_pct))
      .filter((v): v is number => v !== null);

    const latestMonthIso = toIsoOrNull(latest.period_month);
    m.marketLatestMonth = latestMonthIso ? latestMonthIso.slice(0, 7) : null;
    m.marketMedianPrice = validPrices[0] ?? null;
    m.marketDaysToSell = avg(validDom.slice(0, 3));
    m.marketMonthlySales = avg(
      rows.slice(0, 3).map((r) => toNumberOrNull(r.sales_count)).filter((v): v is number => v !== null)
    ) ?? avg(validSales.slice(0, 3));
    m.marketPriceDiff1yrPct = validPriceDiff[0] ?? null;
    m.marketSaleToValPct = avg(validSaleToVal.slice(0, 3));
  }

  for (const row of streetRes.rows) {
    const m = metricsMap.get(row.suburb);
    if (!m) continue;
    m.streetsCompleted = Number(row.completed_cnt) || 0;
    m.streetsInProgress = Number(row.in_progress_cnt) || 0;
  }

  return metricsMap;
}

async function fetchEvaluationsMap(suburbs: ReportSuburbRow[]): Promise<Map<string, SuburbEvalRow>> {
  const res = await query<SuburbEvalRow>(
    `SELECT
       suburb_id,
       suburb_name,
       geo_group,
       median_hh_income,
       median_weekly_rent,
       est_median_value,
       population_growth_5yr,
       population,
       housing_profile,
       school_score_100,
       school_zone_tier,
       safety_score,
       median_age,
       manual_level,
       first_pass_completed_override,
       pause_sending,
       school_notes,
       suburb_overview,
       ai_outreach_brief,
       override_reason,
       override_expires_at,
       updated_by,
       updated_at
     FROM suburb_evaluations`
  );
  const map = new Map<string, SuburbEvalRow>();
  for (const row of res.rows) {
    map.set(row.suburb_id, row);
  }
  if (map.size < suburbs.length) {
    await ensureEvaluationsSeeded(suburbs);
    const refreshed = await query<SuburbEvalRow>(
      `SELECT
         suburb_id,
         suburb_name,
         geo_group,
         median_hh_income,
         median_weekly_rent,
         est_median_value,
         population_growth_5yr,
         population,
         housing_profile,
         school_score_100,
         school_zone_tier,
         safety_score,
         median_age,
         manual_level,
         first_pass_completed_override,
         pause_sending,
         school_notes,
         suburb_overview,
         ai_outreach_brief,
         override_reason,
         override_expires_at,
         updated_by,
         updated_at
       FROM suburb_evaluations`
    );
    map.clear();
    for (const row of refreshed.rows) {
      map.set(row.suburb_id, row);
    }
  }
  return map;
}

async function persistSnapshots(
  records: ScoredSuburbRecord[],
  periodKey: string,
  windowDays: number
): Promise<string> {
  const computedAt = new Date().toISOString();
  if (records.length === 0) return computedAt;

  const valueClauses: string[] = [];
  const params: unknown[] = [];

  for (const item of records) {
    const idx = params.length + 1;
    params.push(
      item.suburbId,
      item.suburbName,
      periodKey,
      windowDays,
      SUBURB_SCORE_VERSION,
      item.score.computedLevel,
      item.score.effectiveLevel,
      item.score.dispatchStatus,
      item.score.opportunityScore,
      item.score.sendPriorityScore,
      item.score.confidence,
      JSON.stringify(item.metrics),
      JSON.stringify(item.score.componentScores),
      JSON.stringify({ reasons: item.score.reasons, riskNote: item.score.riskNote }),
      computedAt
    );
    valueClauses.push(
      `($${idx}, $${idx + 1}, $${idx + 2}, $${idx + 3}, $${idx + 4}, $${idx + 5}, $${idx + 6}, $${idx + 7}, $${idx + 8}, $${idx + 9}, $${idx + 10}, $${idx + 11}::jsonb, $${idx + 12}::jsonb, $${idx + 13}::jsonb, $${idx + 14}::timestamptz)`
    );
  }

  await query(
    `INSERT INTO suburb_score_snapshots (
       suburb_id,
       suburb_name,
       period_key,
       window_days,
       score_version,
       computed_level,
       effective_level,
       dispatch_status,
       opportunity_score,
       send_priority_score,
       confidence,
       metrics,
       component_scores,
       reasons,
       computed_at
     )
     VALUES ${valueClauses.join(', ')}
     ON CONFLICT (suburb_id, period_key, window_days, score_version)
     DO UPDATE SET
       suburb_name = EXCLUDED.suburb_name,
       computed_level = EXCLUDED.computed_level,
       effective_level = EXCLUDED.effective_level,
       dispatch_status = EXCLUDED.dispatch_status,
       opportunity_score = EXCLUDED.opportunity_score,
       send_priority_score = EXCLUDED.send_priority_score,
       confidence = EXCLUDED.confidence,
       metrics = EXCLUDED.metrics,
       component_scores = EXCLUDED.component_scores,
       reasons = EXCLUDED.reasons,
       computed_at = EXCLUDED.computed_at`,
    params
  );

  return computedAt;
}

function scoreSuburbCollection(
  suburbs: ReportSuburbRow[],
  evalMap: Map<string, SuburbEvalRow>,
  metricsMap: Map<string, SuburbMetrics>,
  now: Date = new Date()
): ScoredSuburbRecord[] {
  return suburbs.map((s) => {
    const evalRow = evalMap.get(s.id);
    const evaluation = mapEvalRow(evalRow);
    const metrics = metricsMap.get(s.name) ?? createEmptyMetrics();
    const score = computeSuburbScore(metrics, evaluation, now);
    return {
      suburbId: s.id,
      suburbName: s.name,
      geoGroup: evalRow?.geo_group || getSuburbGeoGroup(s.name),
      defaultOrder: Number(s.sort_order) || 0,
      metrics,
      evaluation,
      score,
    };
  });
}

async function resolveAdminUserId(email: string): Promise<string | null> {
  try {
    const res = await query<{ id: string }>(
      `SELECT id FROM admin_users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email]
    );
    return res.rows[0]?.id ?? null;
  } catch {
    return null;
  }
}

export async function recalculateAndPersistSuburbs(
  periodKeyInput?: string | null,
  windowDaysInput?: string | null,
  actorEmail?: string
): Promise<SuburbOverviewResponse> {
  const periodKey = normalizePeriodKey(periodKeyInput);
  const windowDays = normalizeWindowDays(windowDaysInput);
  const [suburbs, availablePeriods] = await Promise.all([
    fetchActiveSuburbs(),
    fetchAvailablePeriods(),
  ]);
  const [evalMap, metricsMap] = await Promise.all([
    fetchEvaluationsMap(suburbs),
    aggregateFreshMetrics(suburbs, periodKey, windowDays),
  ]);

  const scored = scoreSuburbCollection(suburbs, evalMap, metricsMap);
  const sorted = sortScoredSuburbs(scored, 'recommended');
  const computedAt = await persistSnapshots(sorted, periodKey, windowDays);

  const response: SuburbOverviewResponse = {
    suburbs: sorted,
    summary: buildOverviewSummary(sorted),
    availablePeriods,
    filters: { periodKey, windowDays },
    asOf: computedAt,
    scoreVersion: SUBURB_SCORE_VERSION,
    stale: false,
  };

  await invalidateSuburbsOverviewCache();
  await setSuburbsOverviewCached(getCacheKey(periodKey, windowDays), response, 300);

  if (actorEmail) {
    const adminUserId = await resolveAdminUserId(actorEmail);
    if (adminUserId) {
      await logAdminAction({
        adminId: adminUserId,
        action: 'recalculate_suburb_scores',
        resourceType: 'suburb_score_snapshots',
        details: { periodKey, windowDays, count: sorted.length, actorEmail },
      });
    }
  }

  return response;
}

export async function getSuburbOverview(options: {
  periodKey?: string | null;
  windowDays?: string | null;
  sortBy?: SuburbSortOption;
  forceRefresh?: boolean;
} = {}): Promise<SuburbOverviewResponse> {
  const periodKey = normalizePeriodKey(options.periodKey);
  const windowDays = normalizeWindowDays(options.windowDays);
  const sortBy = options.sortBy ?? 'recommended';
  const cacheKey = getCacheKey(periodKey, windowDays);

  if (!options.forceRefresh) {
    const cached = await getSuburbsOverviewCached<SuburbOverviewResponse>(cacheKey);
    if (cached && Array.isArray(cached.suburbs) && cached.suburbs.length > 0) {
      return {
        ...cached,
        suburbs: sortScoredSuburbs(cached.suburbs, sortBy),
      };
    }
  }

  const [suburbs, availablePeriods] = await Promise.all([
    fetchActiveSuburbs(),
    fetchAvailablePeriods(),
  ]);
  const evalMap = await fetchEvaluationsMap(suburbs);

  const snapshotRes = await query<SnapshotRow>(
    `SELECT
       suburb_id,
       suburb_name,
       computed_level,
       effective_level,
       dispatch_status,
       opportunity_score,
       send_priority_score,
       confidence,
       metrics,
       component_scores,
       reasons,
       computed_at
     FROM suburb_score_snapshots
     WHERE period_key = $1
       AND window_days = $2
       AND score_version = $3`,
    [periodKey, windowDays, SUBURB_SCORE_VERSION]
  );

  if (!options.forceRefresh && snapshotRes.rows.length === suburbs.length) {
    const metricsMap = new Map<string, SuburbMetrics>();
    let latestComputedAt: string | null = null;
    for (const snap of snapshotRes.rows) {
      metricsMap.set(snap.suburb_name, snap.metrics);
      const iso = toIsoOrNull(snap.computed_at);
      if (iso && (!latestComputedAt || iso > latestComputedAt)) {
        latestComputedAt = iso;
      }
    }

    const rescored = scoreSuburbCollection(suburbs, evalMap, metricsMap);
    const sorted = sortScoredSuburbs(rescored, sortBy);
    const response: SuburbOverviewResponse = {
      suburbs: sorted,
      summary: buildOverviewSummary(sorted),
      availablePeriods,
      filters: { periodKey, windowDays },
      asOf: latestComputedAt ?? new Date().toISOString(),
      scoreVersion: SUBURB_SCORE_VERSION,
      stale: false,
    };

    await setSuburbsOverviewCached(cacheKey, response, 300);
    return response;
  }

  try {
    const fresh = await recalculateAndPersistSuburbs(periodKey, String(windowDays));
    return {
      ...fresh,
      suburbs: sortScoredSuburbs(fresh.suburbs, sortBy),
    };
  } catch (err) {
    if (snapshotRes.rows.length > 0) {
      const metricsMap = new Map<string, SuburbMetrics>();
      let latestComputedAt: string | null = null;
      for (const snap of snapshotRes.rows) {
        metricsMap.set(snap.suburb_name, snap.metrics);
        const iso = toIsoOrNull(snap.computed_at);
        if (iso && (!latestComputedAt || iso > latestComputedAt)) {
          latestComputedAt = iso;
        }
      }
      const rescored = scoreSuburbCollection(suburbs, evalMap, metricsMap);
      const sorted = sortScoredSuburbs(rescored, sortBy);
      return {
        suburbs: sorted,
        summary: buildOverviewSummary(sorted),
        availablePeriods,
        filters: { periodKey, windowDays },
        asOf: latestComputedAt ?? new Date().toISOString(),
        scoreVersion: SUBURB_SCORE_VERSION,
        stale: true,
      };
    }
    throw err;
  }
}

export async function getSuburbDetail(
  suburbId: string,
  options: { periodKey?: string | null; windowDays?: string | null } = {}
): Promise<SuburbDetailResponse | null> {
  const overview = await getSuburbOverview(options);
  const found = overview.suburbs.find((s) => s.suburbId === suburbId);
  if (!found) return null;

  const [marketTrendRes, decisionsRes, streetsRes] = await Promise.all([
    query<{
      period_month: string | Date;
      median_price: string | number | null;
      sales_count: string | number | null;
      days_to_sell: string | number | null;
      price_diff_1yr_pct: string | number | null;
      sale_to_valuation_pct: string | number | null;
    }>(
      `SELECT
         period_month,
         median_price,
         sales_count,
         days_to_sell,
         price_diff_1yr_pct,
         sale_to_valuation_pct
       FROM market_monthly_snapshots
       WHERE region_type = 'suburb'
         AND region_name = $1
       ORDER BY period_month DESC
       LIMIT 12`,
      [found.suburbName]
    ),
    query<{
      id: string;
      action: string;
      previous_level: number | null;
      new_level: number | null;
      reason: string | null;
      actor_email: string;
      expires_at: string | Date | null;
      created_at: string | Date;
    }>(
      `SELECT
         id,
         action,
         previous_level,
         new_level,
         reason,
         actor_email,
         expires_at,
         created_at
       FROM suburb_decision_logs
       WHERE suburb_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [suburbId]
    ),
    query<{
      street: string;
      status: string;
      liked_count: string | number;
      completed_at: string | Date | null;
    }>(
      `SELECT street, status, liked_count, completed_at
       FROM admin_street_progress
       WHERE suburb = $1
       ORDER BY updated_at DESC
       LIMIT 15`,
      [found.suburbName]
    ),
  ]);

  const marketTrend: SuburbMarketTrendPoint[] = marketTrendRes.rows
    .map((r) => ({
      periodMonth: toIsoOrNull(r.period_month)?.slice(0, 7) || '',
      medianPrice: toNumberOrNull(r.median_price),
      salesCount: Number(r.sales_count) || 0,
      daysToSell: toNumberOrNull(r.days_to_sell),
      priceDiff1yrPct: toNumberOrNull(r.price_diff_1yr_pct),
      saleToValPct: toNumberOrNull(r.sale_to_valuation_pct),
    }))
    .reverse();

  const decisions: SuburbDecisionLogItem[] = decisionsRes.rows.map((r) => ({
    id: r.id,
    action: r.action,
    previousLevel: r.previous_level ?? null,
    newLevel: r.new_level ?? null,
    reason: r.reason ?? null,
    actorEmail: r.actor_email,
    expiresAt: toIsoOrNull(r.expires_at),
    createdAt: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
  }));

  const streets: SuburbStreetItem[] = streetsRes.rows.map((r) => ({
    street: r.street,
    status: r.status,
    likedCount: Number(r.liked_count) || 0,
    completedAt: toIsoOrNull(r.completed_at),
  }));

  return {
    suburb: found,
    marketTrend,
    decisions,
    streets,
    asOf: overview.asOf,
    scoreVersion: overview.scoreVersion,
  };
}

export async function updateSuburbEvaluation(
  suburbId: string,
  input: SuburbEvaluationUpdateInput,
  actorEmail: string,
  options: { periodKey?: string | null; windowDays?: string | null } = {}
): Promise<SuburbDetailResponse | null> {
  const existingOverview = await getSuburbOverview(options);
  const current = existingOverview.suburbs.find((s) => s.suburbId === suburbId);
  if (!current) return null;
  const medianHhIncome = input.medianHhIncome === null
    ? null
    : normalizeIncome(input.medianHhIncome);
  const estMedianValue = input.estMedianValue === null
    ? null
    : normalizePropertyValue(input.estMedianValue);

  await query(
    `INSERT INTO suburb_evaluations (
       suburb_id,
       suburb_name,
       geo_group,
       median_hh_income,
       median_weekly_rent,
       est_median_value,
       population_growth_5yr,
       population,
       housing_profile,
       school_score_100,
       school_zone_tier,
       safety_score,
       median_age,
       manual_level,
       first_pass_completed_override,
       pause_sending,
       school_notes,
       suburb_overview,
       ai_outreach_brief,
       override_reason,
       override_expires_at,
       updated_by,
       updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19::jsonb, $20, $21, $22, NOW())
     ON CONFLICT (suburb_id) DO UPDATE SET
       median_hh_income = EXCLUDED.median_hh_income,
       median_weekly_rent = EXCLUDED.median_weekly_rent,
       est_median_value = EXCLUDED.est_median_value,
       population_growth_5yr = EXCLUDED.population_growth_5yr,
       population = EXCLUDED.population,
       housing_profile = EXCLUDED.housing_profile,
       school_score_100 = EXCLUDED.school_score_100,
       school_zone_tier = EXCLUDED.school_zone_tier,
       safety_score = EXCLUDED.safety_score,
       median_age = EXCLUDED.median_age,
       manual_level = EXCLUDED.manual_level,
       first_pass_completed_override = EXCLUDED.first_pass_completed_override,
       pause_sending = EXCLUDED.pause_sending,
       school_notes = EXCLUDED.school_notes,
       suburb_overview = EXCLUDED.suburb_overview,
       ai_outreach_brief = EXCLUDED.ai_outreach_brief,
       override_reason = EXCLUDED.override_reason,
       override_expires_at = EXCLUDED.override_expires_at,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()`,
    [
      suburbId,
      current.suburbName,
      current.geoGroup,
      medianHhIncome,
      input.medianWeeklyRent,
      estMedianValue,
      input.populationGrowth5yr,
      input.population,
      input.housingProfile,
      input.schoolScore,
      input.schoolZoneTier,
      input.safetyScore,
      input.medianAge,
      input.manualLevel,
      input.firstPassCompletedOverride,
      input.pauseSending,
      input.schoolNotes,
      input.suburbOverview,
      input.aiOutreachBrief ? JSON.stringify(input.aiOutreachBrief) : null,
      input.overrideReason,
      input.overrideExpiresAt,
      actorEmail,
    ]
  );

  const nextEval: SuburbEvaluationConfig = {
    medianHhIncome,
    medianWeeklyRent: input.medianWeeklyRent,
    estMedianValue,
    populationGrowth5yr: input.populationGrowth5yr,
    population: input.population,
    housingProfile: input.housingProfile,
    schoolScore: input.schoolScore,
    schoolZoneTier: input.schoolZoneTier,
    safetyScore: input.safetyScore,
    medianAge: input.medianAge,
    manualLevel: input.manualLevel,
    firstPassCompletedOverride: input.firstPassCompletedOverride,
    pauseSending: input.pauseSending,
    overrideReason: input.overrideReason,
    overrideExpiresAt: input.overrideExpiresAt,
    schoolNotes: input.schoolNotes,
    suburbOverview: input.suburbOverview,
    aiOutreachBrief: input.aiOutreachBrief,
    updatedBy: actorEmail,
    updatedAt: new Date().toISOString(),
  };

  const nextScore: SuburbScoreResult = computeSuburbScore(current.metrics, nextEval);
  const periodKey = normalizePeriodKey(options.periodKey);
  const windowDays = normalizeWindowDays(options.windowDays);

  await query(
    `UPDATE suburb_score_snapshots
     SET computed_level = $1,
         effective_level = $2,
         dispatch_status = $3,
         opportunity_score = $4,
         send_priority_score = $5,
         confidence = $6,
         component_scores = $7::jsonb,
         reasons = $8::jsonb,
         computed_at = NOW()
     WHERE suburb_id = $9
       AND score_version = $10
       AND period_key = $11
       AND window_days = $12`,
    [
      nextScore.computedLevel,
      nextScore.effectiveLevel,
      nextScore.dispatchStatus,
      nextScore.opportunityScore,
      nextScore.sendPriorityScore,
      nextScore.confidence,
      JSON.stringify(nextScore.componentScores),
      JSON.stringify({ reasons: nextScore.reasons, riskNote: nextScore.riskNote }),
      suburbId,
      SUBURB_SCORE_VERSION,
      periodKey,
      windowDays,
    ]
  );

  const action =
    input.manualLevel !== current.evaluation.manualLevel
      ? 'level_override'
      : input.pauseSending !== current.evaluation.pauseSending
        ? (input.pauseSending ? 'pause_sending' : 'resume_sending')
        : 'update_evaluation';

  await query(
    `INSERT INTO suburb_decision_logs (
       suburb_id,
       suburb_name,
       action,
       previous_level,
       new_level,
       reason,
       actor_email,
       expires_at,
       snapshot_payload
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      suburbId,
      current.suburbName,
      action,
      current.score.effectiveLevel,
      nextScore.effectiveLevel,
      input.overrideReason,
      actorEmail,
      input.overrideExpiresAt,
      JSON.stringify({
        medianHhIncome: input.medianHhIncome,
        medianWeeklyRent: input.medianWeeklyRent,
        estMedianValue: input.estMedianValue,
        populationGrowth5yr: input.populationGrowth5yr,
        population: input.population,
        housingProfile: input.housingProfile,
        schoolScore: input.schoolScore,
        schoolZoneTier: input.schoolZoneTier,
        safetyScore: input.safetyScore,
        medianAge: input.medianAge,
        pauseSending: input.pauseSending,
        firstPassCompletedOverride: input.firstPassCompletedOverride,
        opportunityScore: nextScore.opportunityScore,
        sendPriorityScore: nextScore.sendPriorityScore,
        periodKey,
        windowDays,
      }),
    ]
  );

  const adminUserId = await resolveAdminUserId(actorEmail);
  if (adminUserId) {
    await logAdminAction({
      adminId: adminUserId,
      action: `suburb_${action}`,
      resourceType: 'suburb_evaluations',
      resourceId: suburbId,
      details: {
        suburbName: current.suburbName,
        previousLevel: current.score.effectiveLevel,
        newLevel: nextScore.effectiveLevel,
        reason: input.overrideReason,
        actorEmail,
      },
    });
  }

  await invalidateSuburbsOverviewCache();
  return getSuburbDetail(suburbId, options);
}
