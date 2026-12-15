import React from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/MainPageContent', () => ({
  default: (props: unknown) => props,
}));
vi.mock('@/lib/market-report-public', () => ({
  getLatestMarketReportUrl: vi.fn(),
}));

import Home from '@/app/page';
import HomeCN from '@/app/cn/page';
import { getLatestMarketReportUrl } from '@/lib/market-report-public';

function getHomeChildren(page: unknown) {
  const element = page as React.ReactElement<{ children: React.ReactNode }>;
  return React.Children.toArray(element.props.children) as React.ReactElement<Record<string, unknown>>[];
}

describe('homepage Market Reports destinations', () => {
  it('passes the latest English report URL to the navbar', async () => {
    vi.mocked(getLatestMarketReportUrl).mockResolvedValueOnce('/market-reports/november-2026');

    const page = await Home();
    const [tracker, content] = getHomeChildren(page);

    expect(tracker.props).toMatchObject({ pageType: 'home', language: 'en' });
    expect(content.props.marketReportsHref).toBe('/market-reports/november-2026');
  });

  it('passes the latest Chinese report URL to the navbar', async () => {
    vi.mocked(getLatestMarketReportUrl).mockResolvedValueOnce('/market-reports/november-2026/cn');

    const page = await HomeCN();
    const [tracker, content] = getHomeChildren(page);

    expect(tracker.props).toMatchObject({ pageType: 'home', language: 'zh' });
    expect(content.props.marketReportsHref).toBe('/market-reports/november-2026/cn');
  });

  it('uses the language-specific latest-report landing URL when no report is published', async () => {
    vi.mocked(getLatestMarketReportUrl).mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    const page = await Home();
    const cnPage = await HomeCN();
    const [, content] = getHomeChildren(page);
    const [, cnContent] = getHomeChildren(cnPage);

    expect(content.props.marketReportsHref).toBe('/market-reports?lang=en');
    expect(cnContent.props.marketReportsHref).toBe('/market-reports?lang=zh');
  });
});
