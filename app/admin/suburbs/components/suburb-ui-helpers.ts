import type { SuburbOverviewSummary } from '@/lib/suburb-analytics';
import type { ConfidenceLevel, DispatchStatus, ScoredSuburbRecord, SuburbLevel } from '@/lib/suburb-scoring';

export const LEVEL_BADGE_CONFIG: Record<
  SuburbLevel,
  { label: string; shortLabel: string; className: string }
> = {
  1: {
    label: 'Level 1 · Priority',
    shortLabel: 'L1 · Priority',
    className: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  },
  2: {
    label: 'Level 2 · Standard',
    shortLabel: 'L2 · Standard',
    className: 'bg-blue-50 text-blue-700 border border-blue-200',
  },
  3: {
    label: 'Level 3 · First-Pass Only',
    shortLabel: 'L3 · First-Pass',
    className: 'bg-slate-100 text-slate-700 border border-slate-300',
  },
};

export const DISPATCH_STATUS_CONFIG: Record<
  DispatchStatus,
  { label: string; className: string }
> = {
  send_first: {
    label: 'Send First',
    className: 'bg-emerald-600 text-white',
  },
  continue_send: {
    label: 'Continue Sending',
    className: 'bg-blue-600 text-white',
  },
  first_pass_pending: {
    label: 'Finish First Pass',
    className: 'bg-amber-100 text-amber-800 border border-amber-200',
  },
  paused_after_first_pass: {
    label: 'Paused (Post-First-Pass)',
    className: 'bg-slate-200 text-slate-700 border border-slate-300',
  },
  exhausted: {
    label: 'Pool Exhausted',
    className: 'bg-purple-100 text-purple-800 border border-purple-200',
  },
};

export function getDispatchStatusPresentation(suburb: ScoredSuburbRecord) {
  if (
    suburb.score.dispatchStatus === 'exhausted' &&
    suburb.metrics.totalSentAllTime <= 0
  ) {
    return {
      label: 'Needs Pool',
      className: 'bg-amber-100 text-amber-800 border border-amber-200',
    };
  }
  return DISPATCH_STATUS_CONFIG[suburb.score.dispatchStatus];
}

export function calculateEngagementRates(
  summary: Pick<SuburbOverviewSummary, 'totalSent' | 'totalJunk' | 'totalUniqueScans' | 'totalDedupedLeads'>
) {
  const netSent = Math.max(0, summary.totalSent - summary.totalJunk);
  return {
    netSent,
    scanRate: netSent > 0 ? (summary.totalUniqueScans / netSent) * 100 : null,
    leadConversionRate: netSent > 0 ? (summary.totalDedupedLeads / netSent) * 100 : null,
  };
}

export const CONFIDENCE_CONFIG: Record<
  ConfidenceLevel,
  { label: string; dotClassName: string; textClassName: string }
> = {
  high: {
    label: 'High Confidence',
    dotClassName: 'bg-emerald-500',
    textClassName: 'text-emerald-700',
  },
  medium: {
    label: 'Medium Confidence',
    dotClassName: 'bg-amber-500',
    textClassName: 'text-amber-700',
  },
  low: {
    label: 'Cold Start',
    dotClassName: 'bg-slate-400',
    textClassName: 'text-slate-600',
  },
};

export function formatNzd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  if (value >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`;
  }
  return `$${Math.round(value / 1000).toLocaleString()}K`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleDateString('en-NZ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleString('en-NZ', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
