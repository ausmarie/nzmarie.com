import { describe, expect, it } from 'vitest';
import {
  computeGrossRentalYield,
  computeStaticScoreBreakdown,
  computeSuburbScore,
  getRecommendedQueueReasons,
  hasSuburbEngagement,
  isReadyForNextPass,
  sortScoredSuburbs,
  type ScoredSuburbRecord,
  type SuburbEvaluationConfig,
  type SuburbMetrics,
} from '@/lib/suburb-scoring';
import {
  calculateEngagementRates,
  getDispatchStatusPresentation,
} from '@/app/admin/suburbs/components/suburb-ui-helpers';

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

  it('Uses A Fixed Pool-Adjusted Send Priority Independent Of Cooldown', () => {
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
    const neverSent = computeSuburbScore(
      makeMetrics({ eligibleUnsent: 100, marketDaysToSell: 48 }),
      highFundamentals(),
      now
    );
    const manuallyPaused = computeSuburbScore(
      makeMetrics({ eligibleUnsent: 100, marketDaysToSell: 48, lastSentAt: daysAgo(44) }),
      makeEvaluation({ ...highFundamentals(), pauseSending: true }),
      now
    );

    expect(recent.sendPriorityScore).toBe(100);
    expect(mature.sendPriorityScore).toBe(100);
    expect(cooldownExpired.sendPriorityScore).toBe(100);
    expect(smallPool.componentScores.stockFactor).toBe(0.7);
    expect(smallPool.sendPriorityScore).toBe(70);
    expect(noStock.sendPriorityScore).toBe(0);
    expect(noStock.dispatchStatus).toBe('exhausted');
    expect(recent.sendPriorityScore).toBe(mature.sendPriorityScore);
    expect(mature.sendPriorityScore).toBe(cooldownExpired.sendPriorityScore);
    expect(manuallyPaused.dispatchStatus).toBe('paused_manually');
    expect(manuallyPaused.sendPriorityScore).toBe(recent.sendPriorityScore);
  });

  it('lets completed L3 first passes continue in the queue unless manually paused', () => {
    const now = new Date('2026-11-28T00:00:00.000Z');
    const lastSentAt = new Date(now.getTime() - 75 * 86_400_000).toISOString();
    const metrics = makeMetrics({
      eligibleUnsent: 100,
      totalSentAllTime: 50,
      lastSentAt,
    });
    const completedFirstPass = scoreRecord(
      'Forrest Hill',
      metrics,
      makeEvaluation({ ...highFundamentals(), manualLevel: 3 })
    );
    const manuallyPaused = scoreRecord(
      'Manual Pause',
      metrics,
      makeEvaluation({ ...highFundamentals(), pauseSending: true })
    );

    expect(completedFirstPass.score.firstPassCompleted).toBe(true);
    expect(completedFirstPass.score.dispatchStatus).toBe('continue_send');
    expect(isReadyForNextPass(completedFirstPass, now)).toBe(true);
    expect(manuallyPaused.score.dispatchStatus).toBe('paused_manually');
    expect(getDispatchStatusPresentation(manuallyPaused).label).toBe('Paused Manually');
  });

  it('Sorts Recommended Rows By Eligibility Then Their Displayed Priority Score', () => {
    const highOpportunity = scoreRecord(
      'High Opportunity',
      makeMetrics({ eligibleUnsent: 100, totalSentAllTime: 50 }),
      makeEvaluation({ ...highFundamentals(), manualLevel: 2 })
    );
    const lowerOpportunity = scoreRecord(
      'Lower Opportunity',
      makeMetrics({ eligibleUnsent: 100, totalSentAllTime: 50 }),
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
        manualLevel: 2,
      })
    );

    expect(highOpportunity.score.sendPriorityScore)
      .toBeGreaterThan(lowerOpportunity.score.sendPriorityScore);
    expect(sortScoredSuburbs([lowerOpportunity, highOpportunity], 'recommended')[0].suburbName)
      .toBe('High Opportunity');
  });

  it('Keeps Empty Pools Below In-Stock Areas In Opportunity And Priority Sorts', () => {
    const highOpportunityNoStock = scoreRecord(
      'High Opportunity No Stock',
      makeMetrics({ eligibleUnsent: 0 })
    );
    const lowerOpportunityWithStock = scoreRecord(
      'Lower Opportunity With Stock',
      makeMetrics({ eligibleUnsent: 100 }),
      makeEvaluation()
    );

    expect(highOpportunityNoStock.score.opportunityScore)
      .toBeGreaterThan(lowerOpportunityWithStock.score.opportunityScore);
    expect(sortScoredSuburbs(
      [highOpportunityNoStock, lowerOpportunityWithStock],
      'opportunity'
    )[0].suburbName).toBe('Lower Opportunity With Stock');
    expect(sortScoredSuburbs(
      [highOpportunityNoStock, lowerOpportunityWithStock],
      'send_priority'
    )[0].suburbName).toBe('Lower Opportunity With Stock');
  });

  it('Uses The Displayed Send Priority For Recommended Ordering After Eligibility', () => {
    const now = new Date('2026-11-28T00:00:00.000Z');
    const readyArea = scoreRecord(
      'Ready Area',
      makeMetrics({
        eligibleUnsent: 100,
        totalSentAllTime: 50,
        lastSentAt: new Date(now.getTime() - 90 * 86_400_000).toISOString(),
      }),
      makeEvaluation({ ...highFundamentals(), manualLevel: 2 })
    );
    const higherPriorityArea = scoreRecord(
      'Higher Priority Area',
      makeMetrics({ eligibleUnsent: 100, totalSentAllTime: 50, dedupedLeads: 3 }),
      makeEvaluation({ ...highFundamentals(), manualLevel: 2 })
    );

    expect(readyArea.score.sendPriorityScore)
      .toBeLessThan(higherPriorityArea.score.sendPriorityScore);
    expect(sortScoredSuburbs(
      [higherPriorityArea, readyArea],
      'recommended',
      now
    )[0].suburbName).toBe('Ready Area');
  });

  it('Keeps Recently Sent Areas Behind Non-Cooling Areas Without Changing Their Scores', () => {
    const now = new Date('2026-11-28T00:00:00.000Z');
    const coolingArea = scoreRecord(
      'Cooling Area',
      makeMetrics({
        eligibleUnsent: 100,
        totalSentAllTime: 50,
        lastSentAt: new Date(now.getTime() - 30 * 86_400_000).toISOString(),
      })
    );
    const neutralArea = scoreRecord(
      'Neutral Area',
      makeMetrics({
        eligibleUnsent: 100,
        totalSentAllTime: 50,
        lastSentAt: new Date(now.getTime() - 60 * 86_400_000).toISOString(),
      })
    );

    expect(coolingArea.score.sendPriorityScore).toBe(neutralArea.score.sendPriorityScore);
    expect(sortScoredSuburbs([coolingArea, neutralArea], 'recommended', now)[0].suburbName)
      .toBe('Neutral Area');
  });

  it('Prioritizes engagement, respects pauses, and identifies re-send readiness', () => {
    const now = new Date('2026-11-28T00:00:00.000Z');
    const lastSentAt = new Date(now.getTime() - 90 * 86_400_000).toISOString();
    const baseMetrics = {
      eligibleUnsent: 100,
      totalSentAllTime: 50,
      lastSentAt,
    };
    const highValueArea = scoreRecord('High Value', makeMetrics(baseMetrics));
    const engagedArea = scoreRecord(
      'Engaged',
      makeMetrics({ ...baseMetrics, dedupedLeads: 2 })
    );
    const pausedArea = scoreRecord(
      'Paused',
      makeMetrics(baseMetrics),
      makeEvaluation({ ...highFundamentals(), pauseSending: true })
    );

    expect(hasSuburbEngagement(engagedArea.metrics)).toBe(true);
    expect(isReadyForNextPass(engagedArea, now)).toBe(true);
    expect(getRecommendedQueueReasons(engagedArea, now)).toEqual([
      'Re-send Ready',
      '2 Leads',
    ]);
    expect(sortScoredSuburbs([highValueArea, pausedArea, engagedArea])[0].suburbName)
      .toBe('Engaged');
    expect(sortScoredSuburbs([pausedArea, highValueArea])[0].suburbName)
      .toBe('High Value');
  });

  it('Sorts unimported pools before exhausted pools and labels them distinctly', () => {
    const needsPool = scoreRecord(
      'Needs Pool',
      makeMetrics({ eligibleUnsent: 0, totalSentAllTime: 0 }),
      makeEvaluation()
    );
    const exhausted = scoreRecord(
      'Exhausted',
      makeMetrics({ eligibleUnsent: 0, totalSentAllTime: 100 }),
      highFundamentals()
    );

    expect(needsPool.score.opportunityScore).toBeLessThan(exhausted.score.opportunityScore);
    expect(sortScoredSuburbs([exhausted, needsPool])[0].suburbName).toBe('Needs Pool');
    expect(getDispatchStatusPresentation(needsPool).label).toBe('Needs Pool');
    expect(getRecommendedQueueReasons(needsPool)).toEqual(['0 Sent · Needs Import']);
    expect(getDispatchStatusPresentation(exhausted).label).toBe('Pool Exhausted');
  });

  it('Calculates scan and lead conversion rates from net sent', () => {
    expect(calculateEngagementRates({
      totalSent: 100,
      totalJunk: 10,
      totalUniqueScans: 18,
      totalDedupedLeads: 9,
    })).toEqual({
      netSent: 90,
      scanRate: 20,
      leadConversionRate: 10,
    });
    expect(calculateEngagementRates({
      totalSent: 0,
      totalJunk: 0,
      totalUniqueScans: 0,
      totalDedupedLeads: 0,
    }).scanRate).toBeNull();
  });
});
