import { describe, expect, it } from 'vitest';
import {
  computeGrossRentalYield,
  computeStaticScoreBreakdown,
  computeSuburbScore,
  sortScoredSuburbs,
  type ScoredSuburbRecord,
  type SuburbEvaluationConfig,
  type SuburbMetrics,
} from '@/lib/suburb-scoring';

function makeMetrics(overrides: Partial<SuburbMetrics> = {}): SuburbMetrics {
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
    ...overrides,
  };
}

function makeEvaluation(
  overrides: Partial<SuburbEvaluationConfig> = {}
): SuburbEvaluationConfig {
  return {
    medianHhIncome: null,
    medianWeeklyRent: null,
    estMedianValue: null,
    populationGrowth5yr: null,
    population: null,
    housingProfile: null,
    schoolScore: null,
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
    ...overrides,
  };
}

function highFundamentals(): SuburbEvaluationConfig {
  return makeEvaluation({
    medianHhIncome: 150_000,
    medianWeeklyRent: 800,
    estMedianValue: 1_500_000,
    populationGrowth5yr: 8,
    population: 10_344,
    housingProfile: 'large_freehold',
    schoolScore: 100,
    schoolZoneTier: 'tier1_core',
    safetyScore: 65,
    medianAge: 40,
  });
}

function scoreRecord(
  name: string,
  metrics: SuburbMetrics,
  evaluation = highFundamentals(),
  defaultOrder = 0
): ScoredSuburbRecord {
  return {
    suburbId: name,
    suburbName: name,
    geoGroup: 'Central North Shore',
    defaultOrder,
    metrics,
    evaluation,
    score: computeSuburbScore(metrics, evaluation, new Date('2026-11-28T00:00:00.000Z')),
  };
}

describe('Suburb V2 Scoring', () => {
  it('Calculates Gross Rental Yield From Weekly Rent And Estimated Value', () => {
    expect(computeGrossRentalYield(makeEvaluation({
      medianWeeklyRent: 650,
      estMedianValue: 1_320_000,
    }))).toBe(2.56);
    expect(computeGrossRentalYield(makeEvaluation({
      medianWeeklyRent: 650,
      estMedianValue: null,
    }))).toBeNull();
  });

  it('Normalizes shorthand income and property values when calculating yield and scores', () => {
    const evaluation = makeEvaluation({
      medianHhIncome: 133,
      medianWeeklyRent: 650,
      estMedianValue: 1.47,
    });

    expect(computeGrossRentalYield(evaluation)).toBe(2.3);
    expect(computeStaticScoreBreakdown(makeMetrics(), evaluation)).toMatchObject({
      householdIncome: 8,
      rentalYield: 14,
      price: 3.5,
    });
  });

  it('Scores Static Fundamentals To The Full 70-Point Maximum', () => {
    const breakdown = computeStaticScoreBreakdown(
      makeMetrics({ marketDaysToSell: 48 }),
      highFundamentals()
    );

    expect(breakdown).toMatchObject({
      householdIncome: 20,
      rentalYield: 14,
      housingProfile: 10,
      schoolScore: 5,
      schoolZoneTier: 7,
      price: 3.5,
      daysToSell: 2.5,
      populationGrowth: 5,
      age: 2,
      safety: 1,
      points: 70,
      availablePoints: 70,
    });
  });

  it('Scores Static Inputs At Their Defined Boundaries', () => {
    const breakdown = computeStaticScoreBreakdown(
      makeMetrics({ marketDaysToSell: 48 }),
      makeEvaluation({
        medianHhIncome: 135_000,
        medianWeeklyRent: 3.4 * 1_450_000 / 5_200,
        estMedianValue: 1_450_000,
        populationGrowth5yr: 4,
        housingProfile: 'mixed',
        schoolScore: 75,
        schoolZoneTier: 'tier2_solid',
        safetyScore: 65,
        medianAge: 40,
      })
    );

    expect(breakdown.householdIncome).toBe(15);
    expect(breakdown.rentalYield).toBe(9);
    expect(breakdown.housingProfile).toBe(5);
    expect(breakdown.schoolScore).toBe(3.75);
    expect(breakdown.schoolZoneTier).toBe(3.5);
    expect(breakdown.price).toBe(3.5);
    expect(breakdown.daysToSell).toBe(2.5);
    expect(breakdown.populationGrowth).toBe(3);
    expect(breakdown.age).toBe(2);
    expect(breakdown.safety).toBe(1);
    expect(breakdown.availablePoints).toBe(70);
  });

  it('Applies Rental Yield Score Bands', () => {
    const scoreForYield = (yieldPct: number) => computeStaticScoreBreakdown(
      makeMetrics(),
      makeEvaluation({
        medianWeeklyRent: yieldPct * 1_000_000 / 5_200,
        estMedianValue: 1_000_000,
      })
    ).rentalYield;

    expect(scoreForYield(2.8)).toBe(14);
    expect(scoreForYield(2.81)).toBe(9);
    expect(scoreForYield(3.4)).toBe(9);
    expect(scoreForYield(3.41)).toBe(4);
    expect(scoreForYield(4)).toBe(4);
    expect(scoreForYield(4.01)).toBe(0);
  });

  it('Keeps All Dynamic Scores Disabled Below 50 Valid Sends', () => {
    const result = computeSuburbScore(
      makeMetrics({
        marketDaysToSell: 48,
        totalSentAllTime: 49,
        scanNewDevices: 8,
        scanRepeatDevices: 4,
        dedupedDownloads: 5,
        dedupedLeads: 2,
        dedupedAppraisals: 2,
        eligibleUnsent: 100,
      }),
      highFundamentals()
    );

    expect(result.componentScores.scanPoints).toBe(0);
    expect(result.componentScores.downloadPoints).toBe(0);
    expect(result.componentScores.leadPoints).toBe(0);
    expect(result.componentScores.appraisalPoints).toBe(0);
    expect(result.opportunityScore).toBe(100);
  });

  it('Requires More Than Two New Devices And Adds Repeat, Download, Lead, And Appraisal Points', () => {
    const twoNewDevices = computeSuburbScore(
      makeMetrics({ totalSentAllTime: 50, scanNewDevices: 2 }),
      makeEvaluation()
    );
    const threeNewDevices = computeSuburbScore(
      makeMetrics({
        marketDaysToSell: 48,
        totalSentAllTime: 50,
        scanNewDevices: 3,
        scanRepeatDevices: 2,
        dedupedDownloads: 3,
        dedupedLeads: 2,
        dedupedAppraisals: 2,
      }),
      makeEvaluation({ estMedianValue: 1_500_000 })
    );

    expect(twoNewDevices.componentScores.scanPoints).toBe(0);
    expect(threeNewDevices.componentScores).toMatchObject({
      newDevicePoints: 1.5,
      repeatScanPoints: 3,
      scanPoints: 4.5,
      downloadPoints: 4,
      leadPoints: 9,
      appraisalPoints: 9,
    });
  });

  it('Caps Dynamic Feedback At 30 Points And Opportunity At 100', () => {
    const result = computeSuburbScore(
      makeMetrics({
        marketDaysToSell: 48,
        totalSentAllTime: 50,
        scanNewDevices: 8,
        scanRepeatDevices: 5,
        dedupedDownloads: 10,
        dedupedLeads: 10,
        dedupedAppraisals: 10,
      }),
      highFundamentals()
    );

    expect(result.componentScores.scanPoints).toBe(8);
    expect(result.componentScores.downloadPoints).toBe(4);
    expect(result.componentScores.leadPoints).toBe(9);
    expect(result.componentScores.appraisalPoints).toBe(9);
    expect(result.opportunityScore).toBe(100);
    expect(result.computedLevel).toBe(1);
  });

  it('Does Not Score Population Count As A Fundamental', () => {
    const withoutPopulation = computeStaticScoreBreakdown(
      makeMetrics(),
      makeEvaluation({ population: null })
    );
    const withPopulation = computeStaticScoreBreakdown(
      makeMetrics(),
      makeEvaluation({ population: 1_000_000 })
    );

    expect(withPopulation.points).toBe(withoutPopulation.points);
    expect(withPopulation.availablePoints).toBe(withoutPopulation.availablePoints);
  });

  it('Applies Stock And Cooldown Factors To Send Priority', () => {
    const now = new Date('2026-11-28T00:00:00.000Z');
    const daysAgo = (days: number) =>
      new Date(now.getTime() - days * 86_400_000).toISOString();
    const recent = computeSuburbScore(
      makeMetrics({ eligibleUnsent: 100, marketDaysToSell: 48, lastSentAt: daysAgo(44) }),
      highFundamentals(),
      now
    );
    const mature = computeSuburbScore(
      makeMetrics({ eligibleUnsent: 100, marketDaysToSell: 48, lastSentAt: daysAgo(45) }),
      highFundamentals(),
      now
    );
    const cooldownExpired = computeSuburbScore(
      makeMetrics({ eligibleUnsent: 100, marketDaysToSell: 48, lastSentAt: daysAgo(75) }),
      highFundamentals(),
      now
    );
    const smallPool = computeSuburbScore(
      makeMetrics({ eligibleUnsent: 49, marketDaysToSell: 48, lastSentAt: daysAgo(45) }),
      highFundamentals(),
      now
    );
    const noStock = computeSuburbScore(
      makeMetrics({ eligibleUnsent: 0 }),
      highFundamentals(),
      now
    );

    expect(recent.componentScores.cooldownFactor).toBe(0.3);
    expect(recent.sendPriorityScore).toBe(30);
    expect(mature.componentScores.cooldownFactor).toBe(1);
    expect(mature.sendPriorityScore).toBe(100);
    expect(cooldownExpired.componentScores.cooldownFactor).toBe(1.15);
    expect(cooldownExpired.sendPriorityScore).toBe(100);
    expect(smallPool.componentScores.stockFactor).toBe(0.7);
    expect(smallPool.sendPriorityScore).toBe(70);
    expect(noStock.sendPriorityScore).toBe(0);
    expect(noStock.dispatchStatus).toBe('exhausted');
  });

  it('Sorts Active Areas By Send Priority Before Opportunity', () => {
    const highOpportunity = scoreRecord(
      'High Opportunity',
      makeMetrics({ eligibleUnsent: 10, lastSentAt: '2026-11-20T00:00:00.000Z' })
    );
    const urgentArea = scoreRecord(
      'Urgent Area',
      makeMetrics({ eligibleUnsent: 100, lastSentAt: null }),
      makeEvaluation({
        medianHhIncome: 135_000,
        medianWeeklyRent: 653.846153846,
        estMedianValue: 1_450_000,
        populationGrowth5yr: 4,
        housingProfile: 'mixed',
        schoolScore: 75,
        schoolZoneTier: 'tier2_solid',
        safetyScore: 65,
        medianAge: 40,
      }),
      1
    );

    expect(sortScoredSuburbs([highOpportunity, urgentArea], 'recommended')[0].suburbName)
      .toBe('Urgent Area');
  });
});
