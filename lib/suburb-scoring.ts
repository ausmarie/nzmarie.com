import { normalizeIncome, normalizePropertyValue } from './suburb-money';
import type { SuburbAiOutreachBrief } from './suburb-ai';

export const MIN_POPULATION_GROWTH_5YR = -100;
export const MAX_POPULATION_GROWTH_5YR = 9_999.99;
export const RESEND_READY_COOLDOWN_DAYS = 75;
export const RECENT_SEND_COOLDOWN_DAYS = 45;
const HIGH_VALUE_SUBURB_THRESHOLD = 1_450_000;

export type SuburbLevel = 1 | 2 | 3;

export type DispatchStatus =
  | 'send_first'
  | 'continue_send'
  | 'first_pass_pending'
  | 'paused_after_first_pass'
  | 'exhausted';

export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type HousingProfile = 'large_freehold' | 'mixed' | 'high_density';
export type SchoolZoneTier = 'tier1_core' | 'tier2_solid' | 'standard_non_priority';

export type SuburbSortOption =
  | 'recommended'
  | 'opportunity'
  | 'send_priority'
  | 'unsent_pool'
  | 'response_rate'
  | 'days_to_sell'
  | 'median_price';

export interface SuburbMetrics {
  totalProperties: number;
  noJunkProperties: number;
  onMarketSaleCount: number;
  outreachTotal: number;
  eligibleUnsent: number;
  windowSent: number;
  totalSentAllTime: number;
  passCount: number;
  windowJunk: number;
  lastSentAt: string | null;
  scanPv: number;
  scanUniqueDevices: number;
  scanNewDevices: number;
  scanRepeatDevices: number;
  rawDownloads: number;
  dedupedDownloads: number;
  rawLeads: number;
  dedupedLeads: number;
  rawAppraisals: number;
  dedupedAppraisals: number;
  activeOrConvertedLeads: number;
  marketMedianPrice: number | null;
  marketDaysToSell: number | null;
  marketMonthlySales: number | null;
  marketPriceDiff1yrPct: number | null;
  marketSaleToValPct: number | null;
  marketLatestMonth: string | null;
  streetsCompleted: number;
  streetsInProgress: number;
}

export interface SuburbEvaluationConfig {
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
  overrideReason: string | null;
  overrideExpiresAt: string | null;
  schoolNotes: string | null;
  suburbOverview: string | null;
  aiOutreachBrief: SuburbAiOutreachBrief | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface ComponentScores {
  staticPoints: number;
  staticAvailablePoints: number;
  scanPoints: number;
  newDevicePoints: number;
  repeatScanPoints: number;
  downloadPoints: number;
  leadPoints: number;
  appraisalPoints: number;
  stockFactor: number;
}

export interface StaticScoreBreakdown {
  householdIncome: number | null;
  rentalYield: number | null;
  housingProfile: number | null;
  schoolScore: number | null;
  schoolZoneTier: number | null;
  price: number | null;
  daysToSell: number | null;
  populationGrowth: number | null;
  age: number | null;
  safety: number | null;
  points: number;
  availablePoints: number;
}

export interface SuburbScoreResult {
  opportunityScore: number;
  sendPriorityScore: number;
  computedLevel: SuburbLevel;
  effectiveLevel: SuburbLevel;
  isManualOverride: boolean;
  firstPassCompleted: boolean;
  dispatchStatus: DispatchStatus;
  confidence: ConfidenceLevel;
  componentScores: ComponentScores;
  staticBreakdown: StaticScoreBreakdown;
  reasons: string[];
  riskNote: string | null;
}

export interface ScoredSuburbRecord {
  suburbId: string;
  suburbName: string;
  geoGroup: string;
  defaultOrder: number;
  metrics: SuburbMetrics;
  evaluation: SuburbEvaluationConfig;
  score: SuburbScoreResult;
}

export function clampScore(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function hasSuburbEngagement(metrics: SuburbMetrics): boolean {
  return metrics.scanUniqueDevices > 0 ||
    metrics.dedupedLeads > 0 ||
    metrics.dedupedAppraisals > 0;
}

export function isReadyForNextPass(
  suburb: ScoredSuburbRecord,
  now: Date = new Date()
): boolean {
  if (
    suburb.metrics.totalSentAllTime <= 0 ||
    suburb.metrics.eligibleUnsent <= 0 ||
    suburb.evaluation.pauseSending ||
    (suburb.score.dispatchStatus !== 'send_first' &&
      suburb.score.dispatchStatus !== 'continue_send')
  ) {
    return false;
  }
  if (!suburb.metrics.lastSentAt) return false;
  const lastSentAt = new Date(suburb.metrics.lastSentAt).getTime();
  return Number.isFinite(lastSentAt) &&
    now.getTime() - lastSentAt >= RESEND_READY_COOLDOWN_DAYS * 86_400_000;
}

export function getRecommendedQueueReasons(
  suburb: ScoredSuburbRecord,
  now: Date = new Date()
): string[] {
  const { metrics, evaluation, score } = suburb;
  if (metrics.eligibleUnsent <= 0 && metrics.totalSentAllTime <= 0) {
    return ['0 Sent · Needs Import'];
  }
  if (metrics.eligibleUnsent <= 0) return ['Pool Exhausted'];

  const medianValue = evaluation.estMedianValue ?? metrics.marketMedianPrice;
  const isHighValue = medianValue !== null && medianValue >= HIGH_VALUE_SUBURB_THRESHOLD;
  const reasons: string[] = [];
  if (metrics.lastSentAt) {
    const daysSinceSent = (now.getTime() - new Date(metrics.lastSentAt).getTime()) / 86_400_000;
    if (Number.isFinite(daysSinceSent) && daysSinceSent < RECENT_SEND_COOLDOWN_DAYS) {
      reasons.push('Cooldown');
    }
  }
  if (isReadyForNextPass(suburb, now)) reasons.push('Re-send Ready');
  if (metrics.dedupedAppraisals > 0) {
    reasons.push(`${metrics.dedupedAppraisals} Appraisal${metrics.dedupedAppraisals === 1 ? '' : 's'}`);
  } else if (metrics.dedupedLeads > 0) {
    reasons.push(`${metrics.dedupedLeads} Lead${metrics.dedupedLeads === 1 ? '' : 's'}`);
  } else if (metrics.scanUniqueDevices > 0) {
    reasons.push(`${metrics.scanUniqueDevices} Scans`);
  }
  reasons.push(isHighValue ? `L${score.effectiveLevel} High Value` : `L${score.effectiveLevel} Opportunity`);
  if (metrics.eligibleUnsent >= 50) reasons.push('Fresh Pool');
  return reasons.slice(0, 2);
}

export function computeGrossRentalYield(evaluation: SuburbEvaluationConfig): number | null {
  const estMedianValue = evaluation.estMedianValue === null
    ? null
    : normalizePropertyValue(evaluation.estMedianValue);
  if (
    evaluation.medianWeeklyRent === null ||
    estMedianValue === null ||
    !Number.isFinite(evaluation.medianWeeklyRent) ||
    !Number.isFinite(estMedianValue) ||
    evaluation.medianWeeklyRent <= 0 ||
    estMedianValue <= 0
  ) {
    return null;
  }
  return round2((evaluation.medianWeeklyRent * 52 / estMedianValue) * 100);
}

export function computeStaticScoreBreakdown(
  metrics: SuburbMetrics,
  evaluation: SuburbEvaluationConfig
): StaticScoreBreakdown {
  const medianHhIncome = evaluation.medianHhIncome === null
    ? null
    : normalizeIncome(evaluation.medianHhIncome);
  const householdIncome = medianHhIncome === null
    ? null
    : medianHhIncome >= 150_000
      ? 20
      : medianHhIncome >= 135_000
        ? 15
        : medianHhIncome >= 120_000
          ? 8
          : 0;

  const grossRentalYield = computeGrossRentalYield(evaluation);
  const rentalYield = grossRentalYield === null
    ? null
    : grossRentalYield <= 2.8
      ? 14
      : grossRentalYield <= 3.4
        ? 9
        : grossRentalYield <= 4
          ? 4
          : 0;

  const housingProfile = evaluation.housingProfile === null
    ? null
    : evaluation.housingProfile === 'large_freehold'
      ? 10
      : evaluation.housingProfile === 'mixed'
        ? 5
        : 0;

  const schoolScore = evaluation.schoolScore === null
    ? null
    : (clampScore(evaluation.schoolScore) / 100) * 5;
  const schoolZoneTier = evaluation.schoolZoneTier === null
    ? null
    : evaluation.schoolZoneTier === 'tier1_core'
      ? 7
      : evaluation.schoolZoneTier === 'tier2_solid'
        ? 3.5
        : 0;

  const normalizedValue = evaluation.estMedianValue === null
    ? null
    : normalizePropertyValue(evaluation.estMedianValue);
  const medianValue = normalizedValue !== null && normalizedValue > 0
    ? normalizedValue
    : metrics.marketMedianPrice;
  const price = medianValue === null
    ? null
    : medianValue >= 1_450_000 && medianValue <= 2_300_000
      ? 3.5
      : 2;
  const daysToSell = metrics.marketDaysToSell === null
    ? null
    : metrics.marketDaysToSell <= 48
      ? 2.5
      : metrics.marketDaysToSell <= 60
        ? 1
        : 0;
  const populationGrowth = evaluation.populationGrowth5yr === null
    ? null
    : evaluation.populationGrowth5yr >= 8
      ? 5
      : evaluation.populationGrowth5yr >= 4
        ? 3
        : evaluation.populationGrowth5yr >= 1
          ? 1.5
          : 0;
  const age = evaluation.medianAge === null
    ? null
    : evaluation.medianAge >= 40 && evaluation.medianAge <= 55
      ? 2
      : 0;
  const safety = evaluation.safetyScore === null
    ? null
    : evaluation.safetyScore >= 65
      ? 1
      : 0;

  const components: Array<{ value: number | null; available: number }> = [
    { value: householdIncome, available: 20 },
    { value: rentalYield, available: 14 },
    { value: housingProfile, available: 10 },
    { value: schoolScore, available: 5 },
    { value: schoolZoneTier, available: 7 },
    { value: price, available: 3.5 },
    { value: daysToSell, available: 2.5 },
    { value: populationGrowth, available: 5 },
    { value: age, available: 2 },
    { value: safety, available: 1 },
  ];

  return {
    householdIncome,
    rentalYield,
    housingProfile,
    schoolScore,
    schoolZoneTier,
    price,
    daysToSell,
    populationGrowth,
    age,
    safety,
    points: round2(components.reduce((sum, item) => sum + (item.value ?? 0), 0)),
    availablePoints: components.reduce(
      (sum, item) => sum + (item.value === null ? 0 : item.available),
      0
    ),
  };
}

export function computeSuburbScore(
  metrics: SuburbMetrics,
  evaluation: SuburbEvaluationConfig,
  now: Date = new Date()
): SuburbScoreResult {
  const staticBreakdown = computeStaticScoreBreakdown(metrics, evaluation);
  const staticPoints = staticBreakdown.points;

  const validSent = Math.max(0, metrics.totalSentAllTime);
  const newDevicePoints = validSent >= 50 && metrics.scanNewDevices > 2
    ? Math.min(5, (metrics.scanNewDevices - 2) * 1.5)
    : 0;
  const repeatScanPoints = validSent >= 50
    ? Math.min(3, Math.max(0, metrics.scanRepeatDevices) * 1.5)
    : 0;
  const scanPoints = newDevicePoints + repeatScanPoints;
  const downloadPoints = validSent >= 50
    ? Math.min(4, Math.max(0, metrics.dedupedDownloads) * 2)
    : 0;
  const medianValue = evaluation.estMedianValue === null
    ? metrics.marketMedianPrice
    : normalizePropertyValue(evaluation.estMedianValue);
  const medianValueFactor = medianValue === null
    ? 1
    : clampScore(medianValue / 1_500_000, 0.6, 1.5);
  const leadPoints = validSent >= 50
    ? Math.min(9, Math.max(0, metrics.dedupedLeads) * 4.5 * medianValueFactor)
    : 0;
  const appraisalPoints = validSent >= 50
    ? Math.min(9, Math.max(0, metrics.dedupedAppraisals) * 4.5)
    : 0;

  const dynamicPoints = scanPoints + downloadPoints + leadPoints + appraisalPoints;
  const opportunityScore = round2(clampScore(
    validSent >= 50 ? staticPoints + dynamicPoints : staticPoints / 0.7
  ));

  const stockFactor = metrics.eligibleUnsent <= 0
    ? 0
    : metrics.eligibleUnsent >= 50
      ? 1
      : 0.7;
  const sendPriorityScore = round2(clampScore(opportunityScore * stockFactor));

  const computedLevel: SuburbLevel = opportunityScore >= 75
    ? 1
    : opportunityScore >= 60
      ? 2
      : 3;
  const overrideActive =
    evaluation.manualLevel !== null &&
    (!evaluation.overrideExpiresAt || new Date(evaluation.overrideExpiresAt).getTime() > now.getTime());
  const effectiveLevel = overrideActive ? evaluation.manualLevel as SuburbLevel : computedLevel;
  const firstPassCompleted =
    evaluation.firstPassCompletedOverride !== null
      ? evaluation.firstPassCompletedOverride
      : metrics.totalSentAllTime > 0;

  let dispatchStatus: DispatchStatus;
  if (metrics.eligibleUnsent <= 0) {
    dispatchStatus = 'exhausted';
  } else if (evaluation.pauseSending || (effectiveLevel === 3 && firstPassCompleted)) {
    dispatchStatus = 'paused_after_first_pass';
  } else if (effectiveLevel === 3) {
    dispatchStatus = 'first_pass_pending';
  } else if (effectiveLevel === 1) {
    dispatchStatus = 'send_first';
  } else {
    dispatchStatus = 'continue_send';
  }

  const confidence: ConfidenceLevel =
    validSent >= 50 && staticBreakdown.availablePoints >= 60
      ? 'high'
      : validSent >= 50 || metrics.dedupedLeads > 0 || metrics.dedupedAppraisals > 0
        ? 'medium'
        : 'low';

  const reasons = [
    `Static Fundamentals: ${round2(staticBreakdown.points)} / ${staticBreakdown.availablePoints} Available Points`,
    `New Devices: ${metrics.scanNewDevices} (+${round2(newDevicePoints)} Points)`,
    `Repeat Devices: ${metrics.scanRepeatDevices} (+${round2(repeatScanPoints)} Points)`,
    `Report Downloads: ${metrics.dedupedDownloads} (+${round2(downloadPoints)} Points)`,
    `Valid Leads: ${metrics.dedupedLeads} (+${round2(leadPoints)} Points)`,
    `Appraisals: ${metrics.dedupedAppraisals} (+${round2(appraisalPoints)} Points)`,
    `Valid Sends: ${validSent}`,
  ];

  let riskNote: string | null = null;
  if (metrics.eligibleUnsent <= 0) {
    riskNote = 'No Eligible Unsent Addresses';
  } else if (dispatchStatus === 'paused_after_first_pass') {
    riskNote = evaluation.pauseSending ? 'Sending Manually Paused' : 'Paused After First Pass';
  } else if (dispatchStatus === 'first_pass_pending') {
    riskNote = 'Complete The First Pass Before Further Sends';
  } else if (validSent < 50) {
    riskNote = 'Behavior Scores Activate After 50 Valid Sends';
  } else if (staticBreakdown.availablePoints < 60) {
    riskNote = 'Several Manual Fundamentals Are Pending';
  }

  return {
    opportunityScore,
    sendPriorityScore,
    computedLevel,
    effectiveLevel,
    isManualOverride: overrideActive,
    firstPassCompleted,
    dispatchStatus,
    confidence,
    componentScores: {
      staticPoints: round2(staticBreakdown.points),
      staticAvailablePoints: staticBreakdown.availablePoints,
      scanPoints: round2(scanPoints),
      newDevicePoints: round2(newDevicePoints),
      repeatScanPoints: round2(repeatScanPoints),
      downloadPoints: round2(downloadPoints),
      leadPoints: round2(leadPoints),
      appraisalPoints: round2(appraisalPoints),
      stockFactor,
    },
    staticBreakdown,
    reasons,
    riskNote,
  };
}

const STATUS_QUEUE_ORDER: Record<DispatchStatus, number> = {
  send_first: 1,
  continue_send: 2,
  first_pass_pending: 3,
  paused_after_first_pass: 4,
  exhausted: 5,
};

function getRecommendedQueueOrder(suburb: ScoredSuburbRecord): number {
  if (
    suburb.score.dispatchStatus === 'exhausted' &&
    suburb.metrics.totalSentAllTime <= 0
  ) {
    return 5;
  }
  return STATUS_QUEUE_ORDER[suburb.score.dispatchStatus] +
    (suburb.score.dispatchStatus === 'exhausted' ? 1 : 0);
}

function getRecommendedCooldownOrder(
  suburb: ScoredSuburbRecord,
  now: Date
): number {
  if (isReadyForNextPass(suburb, now)) return 0;
  if (!suburb.metrics.lastSentAt) return 1;
  const daysSinceSent =
    (now.getTime() - new Date(suburb.metrics.lastSentAt).getTime()) / 86_400_000;
  return Number.isFinite(daysSinceSent) && daysSinceSent < RECENT_SEND_COOLDOWN_DAYS
    ? 2
    : 1;
}

export function sortScoredSuburbs(
  items: ScoredSuburbRecord[],
  sortBy: SuburbSortOption = 'recommended',
  now: Date = new Date()
): ScoredSuburbRecord[] {
  return [...items].sort((a, b) => {
    if (sortBy === 'opportunity') {
      const stockDifference =
        Number(b.metrics.eligibleUnsent > 0) - Number(a.metrics.eligibleUnsent > 0);
      if (stockDifference !== 0) return stockDifference;
      if (b.score.opportunityScore !== a.score.opportunityScore) {
        return b.score.opportunityScore - a.score.opportunityScore;
      }
    } else if (sortBy === 'send_priority') {
      const stockDifference =
        Number(b.metrics.eligibleUnsent > 0) - Number(a.metrics.eligibleUnsent > 0);
      if (stockDifference !== 0) return stockDifference;
      if (b.score.sendPriorityScore !== a.score.sendPriorityScore) {
        return b.score.sendPriorityScore - a.score.sendPriorityScore;
      }
    } else if (sortBy === 'unsent_pool') {
      if (b.metrics.eligibleUnsent !== a.metrics.eligibleUnsent) {
        return b.metrics.eligibleUnsent - a.metrics.eligibleUnsent;
      }
    } else if (sortBy === 'response_rate') {
      if (b.score.componentScores.scanPoints !== a.score.componentScores.scanPoints) {
        return b.score.componentScores.scanPoints - a.score.componentScores.scanPoints;
      }
    } else if (sortBy === 'days_to_sell') {
      const da = a.metrics.marketDaysToSell ?? Number.POSITIVE_INFINITY;
      const db = b.metrics.marketDaysToSell ?? Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
    } else if (sortBy === 'median_price') {
      const pa = a.evaluation.estMedianValue ?? a.metrics.marketMedianPrice ?? -1;
      const pb = b.evaluation.estMedianValue ?? b.metrics.marketMedianPrice ?? -1;
      if (pb !== pa) return pb - pa;
    } else {
      const qa = getRecommendedQueueOrder(a);
      const qb = getRecommendedQueueOrder(b);
      if (qa !== qb) return qa - qb;
      const cooldownDifference =
        getRecommendedCooldownOrder(a, now) - getRecommendedCooldownOrder(b, now);
      if (cooldownDifference !== 0) return cooldownDifference;
      const priorityDifference = b.score.sendPriorityScore - a.score.sendPriorityScore;
      if (priorityDifference !== 0) {
        return priorityDifference;
      }
    }

    if (b.score.opportunityScore !== a.score.opportunityScore) {
      return b.score.opportunityScore - a.score.opportunityScore;
    }
    if (b.metrics.eligibleUnsent !== a.metrics.eligibleUnsent) {
      return b.metrics.eligibleUnsent - a.metrics.eligibleUnsent;
    }
    if (a.defaultOrder !== b.defaultOrder) {
      return a.defaultOrder - b.defaultOrder;
    }
    return a.suburbName.localeCompare(b.suburbName);
  });
}
