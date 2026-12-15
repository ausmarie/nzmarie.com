import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import PreviousMarketReports from '@/components/market/PreviousMarketReports';

describe('market report archive cards', () => {
  afterEach(cleanup);

  it('renders only the Chinese published archive cards', () => {
    render(
      <PreviousMarketReports
        language="zh"
        currentPeriodKey="2026-11"
        reports={[
          {
            period_type: 'monthly',
            period_key: '2026-11',
            language: 'zh',
            published_article_header: null,
            published_data_snapshot: null,
            published_at: null,
          },
          {
            period_type: 'monthly',
            period_key: '2026-10',
            language: 'zh',
            published_article_header: null,
            published_data_snapshot: {
              periodType: 'monthly',
              periodKey: '2026-10',
              periodLabel: '2026年10月',
              metrics: { medianPrice: 1130000, salesCount: 260, daysToSell: 31 },
            } as never,
            published_at: null,
          },
        ]}
      />,
    );

    expect(screen.getByRole('heading', { name: '往期市场报告' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /奥克兰北岸市场报告/ }).getAttribute('href'))
      .toBe('/market-reports/october-2026/cn');
  });
});
