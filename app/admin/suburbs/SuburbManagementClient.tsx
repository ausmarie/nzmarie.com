'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { RefreshCw, Search, Sparkles, X } from 'lucide-react';
import { SuburbKpiStrip } from './components/SuburbKpiStrip';
import {
  CONFIDENCE_CONFIG,
  LEVEL_BADGE_CONFIG,
  getDispatchStatusPresentation,
  formatDateTime,
  formatNzd,
} from './components/suburb-ui-helpers';
import { GEO_GROUP_NAMES } from '@/lib/suburb-geo-groups';
import {
  MAX_POPULATION_GROWTH_5YR,
  MIN_POPULATION_GROWTH_5YR,
  computeGrossRentalYield,
  getRecommendedQueueReasons,
  hasSuburbEngagement,
  isReadyForNextPass,
} from '@/lib/suburb-scoring';
import type {
  HousingProfile,
  SchoolZoneTier,
  ScoredSuburbRecord,
} from '@/lib/suburb-scoring';
import { parseSuburbAiOutreachBrief, type SuburbAiOutreachBrief } from '@/lib/suburb-ai';
import {
  incomeDollarsToK,
  incomeKToDollars,
  propertyValueDollarsToM,
  propertyValueMToDollars,
} from '@/lib/suburb-money';
import type {
  SuburbDecisionLogItem,
  SuburbDetailResponse,
  SuburbMarketTrendPoint,
  SuburbOverviewResponse,
  SuburbStreetItem,
} from '@/lib/suburb-analytics';

type LevelFilter = 'all' | '1' | '2' | '3';
type WindowFilter = '30' | '90' | '365' | 'all';

const WINDOW_OPTIONS: Array<{ value: WindowFilter; label: string }> = [
  { value: '30', label: '30 Days' },
  { value: '90', label: '90 Days' },
  { value: '365', label: '365 Days' },
  { value: 'all', label: 'All Time' },
];

const LEVEL_FILTERS: Array<{ value: LevelFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: '1', label: 'Level 1 · Priority' },
  { value: '2', label: 'Level 2 · Standard' },
  { value: '3', label: 'Level 3 · First-Pass / Paused' },
];

function scoreBarClass(score: number | null): string {
  if (score === null) return 'bg-slate-200';
  if (score >= 70) return 'bg-emerald-500';
  if (score >= 45) return 'bg-amber-500';
  return 'bg-rose-500';
}

function ScoreBar({ score }: { score: number | null }) {
  return (
    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
      <div
        className={`h-full rounded-full ${scoreBarClass(score)}`}
        style={{ width: `${Math.min(100, Math.max(0, score ?? 0))}%` }}
      />
    </div>
  );
}

function ScoreFactors({ suburb }: { suburb: ScoredSuburbRecord }) {
  const scores = suburb.score.componentScores;
  const factors = [
    ['Static', (scores.staticPoints / 70) * 100],
    ['Scans', (scores.scanPoints / 8) * 100],
    ['Downloads', (scores.downloadPoints / 4) * 100],
    ['Leads', (scores.leadPoints / 9) * 100],
    ['Appraisals', (scores.appraisalPoints / 9) * 100],
  ] as const;

  return (
    <div className="mt-1 flex gap-1" aria-label="Static, Scans, Downloads, Leads, And Appraisal Scores">
      {factors.map(([label, score]) => (
        <span key={label} title={`${label}: ${score.toFixed(1)}%`} className="h-1 w-6 overflow-hidden rounded-full bg-slate-100">
          <span className={`block h-full ${scoreBarClass(score)}`} style={{ width: `${score}%` }} />
        </span>
      ))}
    </div>
  );
}

function formatMetric(value: number | null, suffix = ''): string {
  return value === null ? 'Pending' : `${value.toLocaleString()}${suffix}`;
}

function formatPercent(value: number | null): string {
  return value === null ? 'Pending' : `${value.toFixed(2)}%`;
}

function formatLastSent(iso: string | null): string {
  if (!iso) return 'Never Sent';
  const sentAt = new Date(iso);
  if (Number.isNaN(sentAt.getTime())) return 'Last Sent: N/A';
  const daysAgo = Math.max(0, Math.floor((Date.now() - sentAt.getTime()) / 86_400_000));
  return `Last Sent: ${daysAgo} Days Ago`;
}

function TrendChart({ points }: { points: SuburbMarketTrendPoint[] }) {
  const validPoints = points.filter((point) => point.medianPrice !== null);
  if (validPoints.length < 2) {
    return <p className="text-sm text-slate-500">Not Enough Market History To Chart.</p>;
  }

  const values = validPoints.map((point) => point.medianPrice as number);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = Math.max(1, max - min);
  const coordinates = values.map((value, index) => {
    const x = 8 + (index / (values.length - 1)) * 284;
    const y = 82 - ((value - min) / spread) * 64;
    return `${x},${y}`;
  });

  return (
    <div>
      <svg viewBox="0 0 300 100" role="img" aria-label="Median Sale Price Trend" className="h-28 w-full">
        <polyline
          points={coordinates.join(' ')}
          fill="none"
          stroke="#2563eb"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="flex justify-between text-xs text-slate-500">
        <span>{validPoints[0].periodMonth}</span>
        <span>{validPoints[validPoints.length - 1].periodMonth}</span>
      </div>
    </div>
  );
}

function EvaluationDrawer({
  suburb,
  detail,
  onClose,
  onSaved,
  period,
  windowDays,
}: {
  suburb: ScoredSuburbRecord;
  detail: SuburbDetailResponse | null;
  onClose: () => void;
  onSaved: (detail: SuburbDetailResponse) => void;
  period: string;
  windowDays: WindowFilter;
}) {
  const [medianHhIncome, setMedianHhIncome] = useState('');
  const [medianWeeklyRent, setMedianWeeklyRent] = useState('');
  const [estMedianValue, setEstMedianValue] = useState('');
  const [populationGrowth5yr, setPopulationGrowth5yr] = useState('');
  const [population, setPopulation] = useState('');
  const [housingProfile, setHousingProfile] = useState<HousingProfile | ''>('');
  const [schoolScore, setSchoolScore] = useState('');
  const [schoolZoneTier, setSchoolZoneTier] = useState<SchoolZoneTier | ''>('');
  const [safetyScore, setSafetyScore] = useState('');
  const [medianAge, setMedianAge] = useState('');
  const [manualLevel, setManualLevel] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideExpiresAt, setOverrideExpiresAt] = useState('');
  const [schoolNotes, setSchoolNotes] = useState('');
  const [suburbOverview, setSuburbOverview] = useState('');
  const [aiOutreachBrief, setAiOutreachBrief] = useState<SuburbAiOutreachBrief | null>(null);
  const [pauseSending, setPauseSending] = useState(false);
  const [firstPassCompleted, setFirstPassCompleted] = useState('');
  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!detail) return;
    const evaluation = detail.suburb.evaluation;
    setMedianHhIncome(
      evaluation.medianHhIncome === null ? '' : incomeDollarsToK(evaluation.medianHhIncome).toString()
    );
    setMedianWeeklyRent(evaluation.medianWeeklyRent?.toString() ?? '');
    setEstMedianValue(
      evaluation.estMedianValue === null ? '' : propertyValueDollarsToM(evaluation.estMedianValue).toString()
    );
    setPopulationGrowth5yr(evaluation.populationGrowth5yr?.toString() ?? '');
    setPopulation(evaluation.population?.toString() ?? '');
    setHousingProfile(evaluation.housingProfile ?? '');
    setSchoolScore(evaluation.schoolScore?.toString() ?? '');
    setSchoolZoneTier(evaluation.schoolZoneTier ?? '');
    setSafetyScore(evaluation.safetyScore?.toString() ?? '');
    setMedianAge(evaluation.medianAge?.toString() ?? '');
    setManualLevel(evaluation.manualLevel?.toString() ?? '');
    setOverrideReason(evaluation.overrideReason ?? '');
    setOverrideExpiresAt(evaluation.overrideExpiresAt?.slice(0, 10) ?? '');
    setSchoolNotes(evaluation.schoolNotes ?? '');
    setSuburbOverview(evaluation.suburbOverview ?? '');
    setAiOutreachBrief(evaluation.aiOutreachBrief ?? null);
    setPauseSending(evaluation.pauseSending);
    setFirstPassCompleted(
      evaluation.firstPassCompletedOverride === null
        ? ''
        : String(evaluation.firstPassCompletedOverride)
    );
    setError('');
  }, [detail]);

  const normalizedIncome = medianHhIncome === ''
    ? null
    : incomeKToDollars(Number(medianHhIncome));
  const normalizedPropertyValue = estMedianValue === ''
    ? null
    : propertyValueMToDollars(Number(estMedianValue));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch(
        `/api/admin/suburbs/${suburb.suburbId}?period=${encodeURIComponent(period)}&window=${windowDays}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            medianHhIncome: normalizedIncome,
            medianWeeklyRent: medianWeeklyRent || null,
            estMedianValue: normalizedPropertyValue,
            populationGrowth5yr: populationGrowth5yr || null,
            population: population || null,
            housingProfile: housingProfile || null,
            schoolScore: schoolScore || null,
            schoolZoneTier: schoolZoneTier || null,
            safetyScore: safetyScore || null,
            medianAge: medianAge || null,
            manualLevel: manualLevel || null,
            overrideReason,
            overrideExpiresAt: overrideExpiresAt || null,
            schoolNotes,
            suburbOverview,
            aiOutreachBrief,
            pauseSending,
            firstPassCompletedOverride:
              firstPassCompleted === '' ? null : firstPassCompleted === 'true',
          }),
        }
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Failed To Save Evaluation.');
      }
      onSaved(payload as SuburbDetailResponse);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed To Save Evaluation.');
    } finally {
      setSaving(false);
    }
  };

  const analyzeOverview = async () => {
    setAnalyzing(true);
    setError('');
    try {
      const response = await fetch('/api/admin/suburbs/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suburb: suburb.suburbName,
          suburbOverview,
          estMedianValue: normalizedPropertyValue,
          medianWeeklyRent: medianWeeklyRent === '' ? null : Number(medianWeeklyRent),
          medianHhIncome: normalizedIncome,
          schoolScore: schoolScore === '' ? null : Number(schoolScore),
          popGrowth5yr: populationGrowth5yr === '' ? null : Number(populationGrowth5yr),
        }),
      });
      const payload = await response.json();
      const analysis = parseSuburbAiOutreachBrief(payload.analysis);
      if (!response.ok || !analysis) {
        throw new Error(payload.error || 'AI Analysis Failed.');
      }

      setAiOutreachBrief(analysis);
      setSchoolNotes(analysis.schoolNotes);
      setHousingProfile(
        analysis.housingProfile === 'High Freehold / Large Sections'
          ? 'large_freehold'
          : analysis.housingProfile === 'Mixed Houses & Townhouses'
            ? 'mixed'
            : 'high_density'
      );
      setSchoolZoneTier(
        analysis.schoolZoneTier === 'Tier-1 Core (Westlake / Rangitoto / Takapuna)'
          ? 'tier1_core'
          : analysis.schoolZoneTier === 'Tier-2 Solid Local Zone'
            ? 'tier2_solid'
            : 'standard_non_priority'
      );
    } catch (analysisError) {
      setError(analysisError instanceof Error ? analysisError.message : 'AI Analysis Failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const record = detail?.suburb ?? suburb;
  const metrics = record.metrics;
  const fundamentalInputs: Array<{
    label: string;
    value: string;
    setValue: (value: string) => void;
    min: number;
    max: number;
    step: string;
    prefix?: string;
    suffix?: string;
  }> = [
    { label: 'Median Household Income', value: medianHhIncome, setValue: setMedianHhIncome, min: 0, max: 5_000, step: 'any', prefix: '$', suffix: 'K/yr' },
    { label: 'Est. Median Value', value: estMedianValue, setValue: setEstMedianValue, min: 0, max: 20, step: 'any', prefix: '$', suffix: 'M' },
    { label: 'Median Weekly Rent', value: medianWeeklyRent, setValue: setMedianWeeklyRent, min: 1, max: 10_000, step: '1', prefix: '$', suffix: '/wk' },
    { label: '5-Year Population Growth', value: populationGrowth5yr, setValue: setPopulationGrowth5yr, min: MIN_POPULATION_GROWTH_5YR, max: MAX_POPULATION_GROWTH_5YR, step: '0.1', suffix: '%' },
    { label: 'Population', value: population, setValue: setPopulation, min: 0, max: 1_000_000, step: '1' },
    { label: 'School Score', value: schoolScore, setValue: setSchoolScore, min: 0, max: 100, step: '1', suffix: '/100' },
    { label: 'Safety Score', value: safetyScore, setValue: setSafetyScore, min: 0, max: 100, step: '1', suffix: '/100' },
    { label: 'Median Age', value: medianAge, setValue: setMedianAge, min: 0, max: 120, step: '1', suffix: ' Years' },
  ];
  const calculatedYield = computeGrossRentalYield({
    ...record.evaluation,
    medianWeeklyRent: medianWeeklyRent === '' ? null : Number(medianWeeklyRent),
    estMedianValue: normalizedPropertyValue,
  });

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-slate-950/30" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <aside
        aria-label={`${suburb.suburbName} Evaluation`}
        className="h-full w-full max-w-2xl overflow-y-auto bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white px-6 py-5">
          <div>
            <p className="text-xs font-semibold tracking-wide text-blue-700">{record.geoGroup}</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">{record.suburbName}</h2>
            <p className="mt-1 text-sm text-slate-500">
              Opportunity {record.score.opportunityScore} · Send Priority {record.score.sendPriorityScore}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Evaluation" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        <div className="space-y-7 px-6 py-6">
          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Score Breakdown</h3>
            <div className="space-y-3">
              {[
                ['Static Fundamentals', record.score.componentScores.staticPoints, 70],
                ['New And Repeat Scan Interest', record.score.componentScores.scanPoints, 8],
                ['Report Downloads', record.score.componentScores.downloadPoints, 4],
                ['Value-Weighted Leads', record.score.componentScores.leadPoints, 9],
                ['Appraisals', record.score.componentScores.appraisalPoints, 9],
              ].map(([label, value, max]) => (
                <div key={String(label)}>
                  <div className="mb-1 flex justify-between text-xs text-slate-600">
                    <span>{label}</span>
                    <span>{`${value}/${max} Points`}</span>
                  </div>
                  <ScoreBar score={(Number(value) / Number(max)) * 100} />
                </div>
              ))}
            </div>
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
              {record.score.reasons.map((reason) => <li key={reason}>{reason}</li>)}
              {record.score.riskNote && <li className="text-amber-800">{record.score.riskNote}</li>}
            </ul>
          </section>

          <section className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
            <div><span className="text-slate-500">Eligible Unsent</span><strong className="mt-1 block">{metrics.eligibleUnsent.toLocaleString()}</strong></div>
            <div><span className="text-slate-500">Valid Sends</span><strong className="mt-1 block">{metrics.windowSent.toLocaleString()}</strong></div>
            <div><span className="text-slate-500">New Scans</span><strong className="mt-1 block">{metrics.scanNewDevices.toLocaleString()}</strong></div>
            <div><span className="text-slate-500">Repeat Scans</span><strong className="mt-1 block">{metrics.scanRepeatDevices.toLocaleString()}</strong></div>
            <div><span className="text-slate-500">Downloads</span><strong className="mt-1 block">{metrics.dedupedDownloads.toLocaleString()}</strong></div>
            <div><span className="text-slate-500">Leads</span><strong className="mt-1 block">{metrics.dedupedLeads.toLocaleString()}</strong></div>
            <div><span className="text-slate-500">Appraisals</span><strong className="mt-1 block">{metrics.dedupedAppraisals.toLocaleString()}</strong></div>
            <div><span className="text-slate-500">Median Price</span><strong className="mt-1 block">{formatNzd(metrics.marketMedianPrice)}</strong></div>
            <div><span className="text-slate-500">Days To Sell</span><strong className="mt-1 block">{metrics.marketDaysToSell === null ? 'N/A' : `${Math.round(metrics.marketDaysToSell)} Days`}</strong></div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold text-slate-900">REINZ Median Price Trend</h3>
            {detail ? <TrendChart points={detail.marketTrend} /> : <p className="text-sm text-slate-500">Loading Market History...</p>}
            {detail?.marketTrend.length ? (
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                {detail.marketTrend.slice(-3).map((point) => (
                  <div key={point.periodMonth} className="rounded-lg bg-slate-50 p-2">
                    <strong>{point.periodMonth}</strong>
                    <span className="mt-1 block">{formatNzd(point.medianPrice)} · {point.daysToSell ?? 'N/A'} DOM</span>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Street Progress</h3>
              <Link href={`/admin/outreach?suburb=${encodeURIComponent(record.suburbName)}`} className="text-xs font-medium text-blue-700 hover:underline">
                Open Outreach
              </Link>
            </div>
            <p className="mb-2 text-xs text-slate-500">
              {metrics.streetsCompleted} Completed · {metrics.streetsInProgress} In Progress
            </p>
            <div className="max-h-36 space-y-2 overflow-y-auto">
              {detail?.streets.length ? detail.streets.map((street: SuburbStreetItem) => (
                <div key={`${street.street}-${street.status}`} className="flex justify-between text-xs">
                  <span>{street.street}</span>
                  <span className="text-slate-500">{street.status} · {street.likedCount} Liked</span>
                </div>
                )) : <p className="text-xs text-slate-500">No Street Progress Recorded.</p>}
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Evaluation & Dispatch Controls</h3>
            <form onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {fundamentalInputs.map(({ label, value, setValue, min, max, step, prefix, suffix }) => (
                  <label key={label} className="text-xs font-medium text-slate-700">
                    {label}
                    <div className="mt-1 flex items-center rounded-lg border border-slate-300 px-3 text-sm">
                      {prefix && <span className="mr-1 text-slate-500">{prefix}</span>}
                      <input
                        type="number"
                        min={min}
                        max={max}
                        step={step}
                        value={value}
                        onChange={(event) => setValue(event.target.value)}
                        className="w-full py-2 outline-none"
                      />
                      {suffix && <span className="ml-1 whitespace-nowrap text-slate-500">{suffix}</span>}
                    </div>
                  </label>
                ))}
                <label className="text-xs font-medium text-slate-700">
                  Housing Profile
                  <select value={housingProfile} onChange={(event) => setHousingProfile(event.target.value as HousingProfile | '')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">Not Set</option>
                    <option value="large_freehold">High Freehold / Large Sections</option>
                    <option value="mixed">Mixed Houses & Townhouses</option>
                    <option value="high_density">High-Density Units / Cross-Lease</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  School Zone Tier
                  <select value={schoolZoneTier} onChange={(event) => setSchoolZoneTier(event.target.value as SchoolZoneTier | '')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">Not Set</option>
                    <option value="tier1_core">Tier-1 Core (Westlake / Rangitoto / Takapuna)</option>
                    <option value="tier2_solid">Tier-2 Solid Local Zone</option>
                    <option value="standard_non_priority">Standard / Non-Priority</option>
                  </select>
                </label>
              </div>
              <p className="text-xs text-slate-500">
                Calculated Gross Rental Yield: {formatPercent(calculatedYield)}
              </p>
              <p className="text-xs text-slate-500">
                Enter Income In Thousands (133 = $133K/yr) And Property Value In Millions (1.47 = $1.47M).
              </p>
              <label className="block text-xs font-medium text-slate-700">
                Suburb Overview (Living In...)
                <textarea
                  value={suburbOverview}
                  onChange={(event) => setSuburbOverview(event.target.value)}
                  rows={5}
                  maxLength={20_000}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Paste the Living In... suburb overview here."
                />
              </label>
              <button
                type="button"
                onClick={analyzeOverview}
                disabled={analyzing || !suburbOverview.trim()}
                className="inline-flex items-center gap-2 rounded-lg border border-violet-300 px-4 py-2 text-sm font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-60"
              >
                <Sparkles size={16} />
                {analyzing ? 'Analyzing...' : 'AI Analyze & Auto-Fill'}
              </button>
              {aiOutreachBrief && (
                <section className="space-y-2 rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-slate-700">
                  <h4 className="font-semibold text-slate-900">AI Outreach Brief</h4>
                  <ul className="list-disc space-y-1 pl-5">
                    {aiOutreachBrief.targetSellerPersonas.map((persona, index) => (
                      <li key={`${index}-${persona}`}>{persona}</li>
                    ))}
                  </ul>
                  <p><span className="font-medium">Outreach Hook:</span> {aiOutreachBrief.outreachHookEn}</p>
                  <p><span className="font-medium">Strategy:</span> {aiOutreachBrief.strategySummaryCn}</p>
                  <p className="text-xs text-slate-500">Save Evaluation To Store This Brief.</p>
                </section>
              )}
              <label className="block text-xs font-medium text-slate-700">
                School Notes
                <textarea
                  value={schoolNotes}
                  onChange={(event) => setSchoolNotes(event.target.value)}
                  rows={2}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-slate-700">
                  Level Override
                  <select value={manualLevel} onChange={(event) => setManualLevel(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">Auto</option>
                    <option value="1">Level 1 · Priority</option>
                    <option value="2">Level 2 · Standard</option>
                    <option value="3">Level 3 · First-Pass Only</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Override Expires
                  <input type="date" value={overrideExpiresAt} onChange={(event) => setOverrideExpiresAt(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
              <label className="block text-xs font-medium text-slate-700">
                Override Reason
                <textarea value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={pauseSending} onChange={(event) => setPauseSending(event.target.checked)} />
                Pause Sending
              </label>
              <label className="block text-xs font-medium text-slate-700">
                First Pass
                <select value={firstPassCompleted} onChange={(event) => setFirstPassCompleted(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="">Use Send History</option>
                  <option value="true">Mark First Pass Completed</option>
                  <option value="false">Mark First Pass Incomplete</option>
                </select>
              </label>
              {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
              <button type="submit" disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
                {saving ? 'Saving...' : 'Save Evaluation'}
              </button>
            </form>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Decision History</h3>
            <div className="space-y-3">
              {detail?.decisions.length ? detail.decisions.map((decision: SuburbDecisionLogItem) => (
                <div key={decision.id} className="border-l-2 border-slate-200 pl-3 text-xs">
                  <div className="font-medium text-slate-800">{decision.action.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())}</div>
                  <div className="mt-1 text-slate-500">{formatDateTime(decision.createdAt)} · {decision.actorEmail}</div>
                  {decision.reason && <p className="mt-1 text-slate-600">{decision.reason}</p>}
                </div>
              )) : <p className="text-sm text-slate-500">No Evaluation History Yet.</p>}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}

export default function SuburbManagementClient() {
  const [overview, setOverview] = useState<SuburbOverviewResponse | null>(null);
  const [windowDays, setWindowDays] = useState<WindowFilter>('90');
  const [period, setPeriod] = useState('all');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [geoGroup, setGeoGroup] = useState('all');
  const [search, setSearch] = useState('');
  const [hidePaused, setHidePaused] = useState(false);
  const [hideZeroUnsent, setHideZeroUnsent] = useState(false);
  const [hasUnsent, setHasUnsent] = useState(false);
  const [readyForNextPass, setReadyForNextPass] = useState(false);
  const [hasEngagement, setHasEngagement] = useState(false);
  const [sort, setSort] = useState('recommended');
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [error, setError] = useState('');
  const [selectedSuburb, setSelectedSuburb] = useState<ScoredSuburbRecord | null>(null);
  const [detail, setDetail] = useState<SuburbDetailResponse | null>(null);

  const queryString = useMemo(() => {
    const params = new URLSearchParams({
      window: windowDays,
      quarter: period,
      level,
      geoGroup,
      sort,
      hidePaused: String(hidePaused),
      hideZeroUnsent: String(hideZeroUnsent),
    });
    if (search.trim()) params.set('search', search.trim());
    return params.toString();
  }, [windowDays, period, level, geoGroup, sort, hidePaused, hideZeroUnsent, search]);

  const loadOverview = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/suburbs?${queryString}`, { signal });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Failed To Load Suburbs.');
      setOverview(payload as SuburbOverviewResponse);
    } catch (loadError) {
      if (loadError instanceof Error && loadError.name === 'AbortError') return;
      setError(loadError instanceof Error ? loadError.message : 'Failed To Load Suburbs.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadOverview(controller.signal), 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadOverview]);

  const openEvaluation = async (suburb: ScoredSuburbRecord) => {
    setSelectedSuburb(suburb);
    setDetail(null);
    try {
      const response = await fetch(
        `/api/admin/suburbs/${suburb.suburbId}?period=${encodeURIComponent(period)}&window=${windowDays}`
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Failed To Load Suburb Details.');
      setDetail(payload as SuburbDetailResponse);
    } catch (detailError) {
      setError(detailError instanceof Error ? detailError.message : 'Failed To Load Suburb Details.');
    }
  };

  const recalculate = async () => {
    setRecalculating(true);
    setError('');
    try {
      const response = await fetch('/api/admin/suburbs/recalculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period, window: windowDays }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Failed To Recalculate Scores.');
      await loadOverview();
    } catch (recalculateError) {
      setError(recalculateError instanceof Error ? recalculateError.message : 'Failed To Recalculate Scores.');
    } finally {
      setRecalculating(false);
    }
  };

  const handleSaved = (savedDetail: SuburbDetailResponse) => {
    setDetail(savedDetail);
    setSelectedSuburb(savedDetail.suburb);
    setOverview((current) => current ? {
      ...current,
      suburbs: current.suburbs.map((item) => item.suburbId === savedDetail.suburb.suburbId ? savedDetail.suburb : item),
    } : current);
    void loadOverview();
  };

  const windowLabel = WINDOW_OPTIONS.find((option) => option.value === windowDays)?.label ?? '90 Days';
  const rows = useMemo(() => {
    const now = new Date();
    return (overview?.suburbs ?? []).filter((item) =>
      (!hasUnsent || item.metrics.eligibleUnsent > 0) &&
      (!readyForNextPass || isReadyForNextPass(item, now)) &&
      (!hasEngagement || hasSuburbEngagement(item.metrics))
    );
  }, [overview, hasUnsent, readyForNextPass, hasEngagement]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold tracking-widest text-blue-700">Operations Intelligence</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">Suburb Management</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span>{overview?.stale ? 'Showing Last Successful Snapshot' : `Updated ${formatDateTime(overview?.asOf)}`}</span>
            <span>·</span>
            <span>{overview?.scoreVersion ?? 'Score V2'}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="suburb-window">Data Window</label>
          <select id="suburb-window" value={windowDays} onChange={(event) => setWindowDays(event.target.value as WindowFilter)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            {WINDOW_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <label className="sr-only" htmlFor="suburb-period">Campaign Period</label>
          <select id="suburb-period" value={period} onChange={(event) => setPeriod(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="all">All Campaign Periods</option>
            {overview?.availablePeriods.map((campaignPeriod) => <option key={campaignPeriod} value={campaignPeriod}>{campaignPeriod}</option>)}
          </select>
          <button type="button" onClick={() => void recalculate()} disabled={recalculating || loading} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
            <RefreshCw size={16} className={recalculating ? 'animate-spin' : ''} />
            {recalculating ? 'Recalculating...' : 'Recalculate'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss Error"><X size={16} /></button>
        </div>
      )}
      {overview?.stale && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Fresh Data Could Not Be Calculated. This Is The Last Successful Snapshot.</div>}

      {overview && <SuburbKpiStrip summary={overview.summary} windowLabel={windowLabel} />}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap gap-2 border-b border-slate-200 p-4">
          {LEVEL_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setLevel(filter.value)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${level === filter.value ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {filter.label} {filter.value === 'all' && overview ? `(${overview.totalUnfiltered ?? overview.summary.totalSuburbs})` : ''}
            </button>
          ))}
        </div>

        <div className="space-y-3 border-b border-slate-200 p-4">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setGeoGroup('all')} className={`rounded-full border px-3 py-1.5 text-xs ${geoGroup === 'all' ? 'border-blue-700 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600'}`}>
              All North Shore
            </button>
            {GEO_GROUP_NAMES.map((group) => (
              <button key={group} type="button" onClick={() => setGeoGroup(group)} className={`rounded-full border px-3 py-1.5 text-xs ${geoGroup === group ? 'border-blue-700 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600'}`}>
                {group}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-56 flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input aria-label="Search Suburbs" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search Suburbs Or Groups" className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm" />
            </label>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-600">
              <input type="checkbox" checked={hidePaused} onChange={(event) => setHidePaused(event.target.checked)} />
              Hide Paused
            </label>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-600">
              <input type="checkbox" checked={hideZeroUnsent} onChange={(event) => setHideZeroUnsent(event.target.checked)} />
              Hide 0 Unsent
            </label>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-600">
              <input type="checkbox" checked={hasUnsent} onChange={(event) => setHasUnsent(event.target.checked)} />
              Has Unsent
            </label>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-600">
              <input type="checkbox" checked={readyForNextPass} onChange={(event) => setReadyForNextPass(event.target.checked)} />
              Ready For Next Pass
            </label>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-600">
              <input type="checkbox" checked={hasEngagement} onChange={(event) => setHasEngagement(event.target.checked)} />
              Has Engagement
            </label>
            <label className="text-xs text-slate-500">
              Sort
              <select aria-label="Sort Suburbs" value={sort} onChange={(event) => setSort(event.target.value)} className="ml-2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-700">
                <option value="recommended">Recommended Queue</option>
                <option value="opportunity">Opportunity Score</option>
                <option value="send_priority">Send Priority</option>
                <option value="unsent_pool">Eligible Unsent</option>
                <option value="response_rate">New Device Score</option>
                <option value="days_to_sell">Days To Sell</option>
                <option value="median_price">Median Price</option>
              </select>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse text-left">
            <thead className="bg-slate-50 text-[11px] tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Suburb</th>
                <th className="px-4 py-3">Level & Status</th>
                <th className="px-4 py-3">Opportunity</th>
                <th className="px-4 py-3">Send Priority</th>
                <th className="px-4 py-3">Outreach Pool</th>
                <th className="px-4 py-3">Dashboard Funnel</th>
                <th className="px-4 py-3">Market & Fundamentals</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && rows.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">Loading Suburb Scores...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">No Suburbs Match These Filters.</td></tr>
              ) : rows.map((item, index) => {
                const levelConfig = LEVEL_BADGE_CONFIG[item.score.effectiveLevel];
                const statusConfig = getDispatchStatusPresentation(item);
                const confidence = CONFIDENCE_CONFIG[item.score.confidence];
                const medianValue = item.evaluation.estMedianValue ?? item.metrics.marketMedianPrice;
                const grossRentalYield = computeGrossRentalYield(item.evaluation);
                const housingProfileLabel = item.evaluation.housingProfile === null
                  ? 'Housing Pending'
                  : {
                  large_freehold: 'High Freehold',
                  mixed: 'Mixed Housing',
                  high_density: 'High Density',
                }[item.evaluation.housingProfile];
                const schoolZoneLabel = item.evaluation.schoolZoneTier === null
                  ? 'Zone Pending'
                  : {
                  tier1_core: 'Tier-1',
                  tier2_solid: 'Tier-2',
                  standard_non_priority: 'Standard',
                }[item.evaluation.schoolZoneTier];
                return (
                  <tr key={item.suburbId} className="align-top hover:bg-slate-50/80">
                    <td className="px-4 py-4 text-sm font-semibold text-slate-500">{index + 1}</td>
                    <td className="px-4 py-4">
                      <button type="button" onClick={() => void openEvaluation(item)} className="text-left font-semibold text-slate-900 hover:text-blue-700">{item.suburbName}</button>
                      <div className="mt-1 text-xs text-slate-500">{item.geoGroup}</div>
                    </td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-semibold ${levelConfig.className}`}>{levelConfig.shortLabel}</span>
                      <div className="mt-1.5"><span className={`inline-flex rounded px-2 py-1 text-[10px] font-medium ${statusConfig.className}`}>{statusConfig.label}</span></div>
                      {item.score.isManualOverride && <div className="mt-1 text-[10px] text-purple-700">Manual Override</div>}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2"><strong className="text-sm">{item.score.opportunityScore}</strong><ScoreBar score={item.score.opportunityScore} /></div>
                      <ScoreFactors suburb={item} />
                    </td>
                    <td className="px-4 py-4">
                      <strong className="text-sm">{item.score.sendPriorityScore}</strong>
                      <div className="mt-1 text-[10px] text-slate-500" title="Send Priority = Opportunity Score × pool factor; cooldown does not change this score.">
                        Pool × {item.score.componentScores.stockFactor.toFixed(1)}
                      </div>
                      <div className={`mt-1 text-[10px] ${confidence.textClassName}`}><span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${confidence.dotClassName}`} />{confidence.label}</div>
                      {sort === 'recommended' && (
                        <div className="mt-1 text-[10px] leading-4 text-slate-500">
                          {getRecommendedQueueReasons(item).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4 text-xs">
                      <div><strong>{item.metrics.eligibleUnsent.toLocaleString()}</strong> Unsent</div>
                      <div className="mt-1 text-slate-500">Pass {item.metrics.passCount} · {formatLastSent(item.metrics.lastSentAt)}</div>
                      <div className="mt-1 text-slate-500">{item.metrics.totalSentAllTime.toLocaleString()} Sent · {item.metrics.windowJunk.toLocaleString()} Junk</div>
                    </td>
                    <td className="px-4 py-4 text-xs">
                      <div>New Scans: {item.metrics.scanNewDevices.toLocaleString()} (Repeat: {item.metrics.scanRepeatDevices.toLocaleString()})</div>
                      <div className="mt-1 text-slate-500">Downloads: {item.metrics.dedupedDownloads.toLocaleString()}</div>
                      <div className="mt-1 text-slate-500">Leads: {item.metrics.dedupedLeads.toLocaleString()} · Appraisals: {item.metrics.dedupedAppraisals.toLocaleString()}</div>
                    </td>
                    <td className="px-4 py-4 text-xs">
                      <div>{formatNzd(medianValue)} · {item.metrics.marketDaysToSell === null ? 'N/A' : `${Math.round(item.metrics.marketDaysToSell)} DOM`} · {housingProfileLabel}</div>
                      <div className="mt-1">Income {formatNzd(item.evaluation.medianHhIncome)} · Yield {formatPercent(grossRentalYield)}</div>
                      <div className="mt-1">Growth {formatMetric(item.evaluation.populationGrowth5yr, '%')} · Pop {formatMetric(item.evaluation.population)}</div>
                      <div className="mt-1">School {formatMetric(item.evaluation.schoolScore)} ({schoolZoneLabel}) · Safety {formatMetric(item.evaluation.safetyScore)}</div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col items-start gap-2">
                        <button type="button" onClick={() => void openEvaluation(item)} className="text-xs font-semibold text-blue-700 hover:underline">Evaluate</button>
                        <Link href={`/admin/outreach?suburb=${encodeURIComponent(item.suburbName)}`} className="text-xs font-semibold text-slate-600 hover:text-blue-700">Outreach</Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
          <span>Showing {rows.length} Of {overview?.totalUnfiltered ?? overview?.summary.totalSuburbs ?? 0} Suburbs</span>
          {overview && <span>Snapshot: {formatDateTime(overview.asOf)}</span>}
        </div>
      </section>

      {selectedSuburb && (
        <EvaluationDrawer
          suburb={selectedSuburb}
          detail={detail}
          onClose={() => {
            setSelectedSuburb(null);
            setDetail(null);
          }}
          onSaved={handleSaved}
          period={period}
          windowDays={windowDays}
        />
      )}
    </div>
  );
}
