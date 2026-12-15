import Link from 'next/link';
import { getMarketReportPeriodLabel } from '@/lib/market-report-data';
import type { MarketReportLanguage } from '@/lib/market-report-data';
import type { PublishedMarketReportSummary } from '@/lib/market-report-public-cache';
import { marketReportUrl } from '@/lib/market-report-url';

function formatMedian(value: number | null | undefined): string {
  if (!value) return '—';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(value).toLocaleString('en-NZ')}`;
}

export default function PreviousMarketReports({
  language,
  currentPeriodKey,
  reports,
}: {
  language: MarketReportLanguage;
  currentPeriodKey: string;
  reports: PublishedMarketReportSummary[];
}) {
  const previous = reports
    .filter((report) => report.period_key !== currentPeriodKey)
    .slice(0, 3);

  if (!previous.length) return null;

  const isChinese = language === 'zh';

  return (
    <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 lg:px-8" aria-labelledby="previous-market-reports">
      <div className="px-4 sm:px-8">
        <h2 id="previous-market-reports" className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          {isChinese ? '往期市场报告' : 'Previous Market Reports'}
        </h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {previous.map((report) => {
            const snapshot = report.published_data_snapshot;
            const periodLabel = getMarketReportPeriodLabel(report.period_type, report.period_key, language);
            const href = marketReportUrl({
              period_type: report.period_type,
              period_key: report.period_key,
              status: 'published',
              language,
            });
            return (
              <Link
                key={report.period_key}
                href={href}
                className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
              >
                <p className="text-xs font-bold tracking-[0.08em] text-blue-700">
                  {periodLabel}
                </p>
                <p className="mt-2 text-base font-semibold text-slate-900">
                  {isChinese ? '奥克兰北岸市场报告' : 'North Shore Market Report'}
                </p>
                <p className="mt-3 text-sm text-slate-600">
                  {isChinese ? '中位价' : 'Median'}: {formatMedian(snapshot?.metrics.medianPrice)}
                  <span aria-hidden="true"> · </span>
                  {isChinese ? '成交量' : 'Sales'}: {snapshot?.metrics.salesCount ?? '—'}
                </p>
                <span className="mt-4 inline-flex text-sm font-bold text-blue-700 group-hover:text-blue-800">
                  {isChinese ? '阅读往期报告' : 'Read report'} →
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
