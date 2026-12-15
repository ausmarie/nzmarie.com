import React from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/MainPageContent', () => ({
  default: (props: unknown) => props,
}));

import Home from '@/app/page';
import HomeCN from '@/app/cn/page';

function getHomeChildren(page: unknown) {
  const element = page as React.ReactElement<{ children: React.ReactNode }>;
  return React.Children.toArray(element.props.children) as React.ReactElement<Record<string, unknown>>[];
}

describe('homepage Market Reports destinations', () => {
  it('passes the stable English report URL to the navbar', async () => {
    const page = await Home();
    const [tracker, content] = getHomeChildren(page);

    expect(tracker.props).toMatchObject({ pageType: 'home', language: 'en' });
    expect(content.props.marketReportsHref).toBe('/market-reports?lang=en');
  });

  it('passes the stable Chinese report URL to the navbar', async () => {
    const page = await HomeCN();
    const [tracker, content] = getHomeChildren(page);

    expect(tracker.props).toMatchObject({ pageType: 'home', language: 'zh' });
    expect(content.props.marketReportsHref).toBe('/market-reports?lang=zh');
  });
});
