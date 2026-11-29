'use client';

import React from 'react';
import type { SuburbOverviewSummary } from '@/lib/suburb-analytics';
import { calculateEngagementRates } from './suburb-ui-helpers';

interface SuburbKpiStripProps {
  summary: SuburbOverviewSummary;
  windowLabel: string;
}

export function SuburbKpiStrip({ summary, windowLabel }: SuburbKpiStripProps) {
  const rates = calculateEngagementRates(summary);
  const formatRate = (rate: number | null) => rate === null ? 'N/A' : `${rate.toFixed(1)}%`;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
      <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
        <div className="text-xs font-medium tracking-wide text-slate-500">
          Suburb Levels
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-2xl font-bold text-slate-900">{summary.totalSuburbs}</span>
          <span className="text-xs text-slate-500">North Shore</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
            L1: {summary.level1Count}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
            L2: {summary.level2Count}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
            L3: {summary.level3Count} ({summary.pausedCount} Paused)
          </span>
        </div>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
        <div className="text-xs font-medium tracking-wide text-slate-500">
          Eligible Unsent Pool
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">
          {summary.totalEligibleUnsent.toLocaleString()}
        </div>
        <div className="mt-2 text-xs text-slate-500">
          {summary.firstPassPendingCount} L3 Suburb{summary.firstPassPendingCount === 1 ? '' : 's'} Pending First Pass
        </div>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
        <div className="text-xs font-medium tracking-wide text-slate-500">
          Sent & Junk ({windowLabel})
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">
          {summary.totalSent.toLocaleString()}
        </div>
        <div className="mt-2 text-xs text-slate-500">
          {summary.totalJunk.toLocaleString()} Junk / Excluded Addresses
        </div>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
        <div className="text-xs font-medium tracking-wide text-slate-500">
          Est. Device Scans ({windowLabel})
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">
          {summary.totalUniqueScans.toLocaleString()}
        </div>
        <div className="mt-2 text-xs text-slate-500">
          {summary.totalDownloads.toLocaleString()} Deduped Report Downloads
          <div className="mt-1">
            Scan Rate: {formatRate(rates.scanRate)} ({rates.netSent.toLocaleString()} Net Sent)
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
        <div className="text-xs font-medium tracking-wide text-slate-500">
          Deduped Property Leads
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">
          {summary.totalDedupedLeads.toLocaleString()}
        </div>
        <div className="mt-2 text-xs text-slate-500">
          From {summary.totalRawLeads.toLocaleString()} Raw Submissions ({windowLabel})
          <div className="mt-1">Appraisals: {summary.totalAppraisals.toLocaleString()}</div>
          <div className="mt-1">
            Lead Conversion: {formatRate(rates.leadConversionRate)} ({rates.netSent.toLocaleString()} Net Sent)
          </div>
        </div>
      </div>
    </div>
  );
}
