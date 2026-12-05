import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let chartDataCalls = 0;
let chartDataResponse: any = { success: true, data: { monthlyData: [], quarterlyData: [] } };
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SUBURB_PRIORITY_ORDER } from '@/lib/suburb-order';

const createQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockSession = { user: { email: 'nzmarie.com@gmail.com' } };
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: mockSession, status: 'authenticated' }),
}));

vi.mock('@/components/admin/Skeleton', () => ({
  SkeletonAnalytics: () => <div>Loading Analytics</div>,
}));

vi.mock('@/components/admin/MarketTrendsChart', () => ({
  default: ({ data, districts }: any) => (
    <div data-testid="market-trends-chart" data-districts={districts.join(',')}>
      {data.map((point: { period: string }) => point.period).join(',')}
    </div>
  ),
}));

vi.mock('@/components/admin/ExcelUploadForm', () => ({
  default: () => <div>ExcelUploadForm Mock</div>,
}));

vi.mock('@/components/admin/MonthlyDataTable', async () => {
  const React = await import('react');
  const { AnalyticsSuburbFilterChips } = await import('@/components/admin/AnalyticsSuburbFilterChips');
  const { ANALYTICS_DISTRICTS } = await import('@/lib/analytics-districts');

  return {
    default: ({
      onFocusChange,
      availableSuburbs,
      activeFocusSuburb,
      suburbLevels,
    }: {
      onFocusChange: (suburb: string) => void;
      availableSuburbs: string[];
      activeFocusSuburb: string;
      suburbLevels: ReadonlyMap<string, { label: 'L1' | 'L2' | 'L3' | 'Paused'; color: string; borderColor: string }>;
    }) => (
      <div data-testid="monthly-data-table">
        <AnalyticsSuburbFilterChips
          suburbs={availableSuburbs}
          selectedSuburbs={[activeFocusSuburb]}
          suburbLevels={suburbLevels}
          onSelect={onFocusChange}
          testId="analysis-suburb-filters"
          buttonTestIdPrefix="ad-btn"
        >
          {ANALYTICS_DISTRICTS.map((district) => (
            <button
              key={district.name}
              type="button"
              data-testid={`ad-btn-${district.name === 'North Shore City' ? 'north-shore' : 'auckland-region'}`}
              onClick={() => onFocusChange(district.name)}
            >
              {district.label}
            </button>
          ))}
        </AnalyticsSuburbFilterChips>
      </div>
    ),
  };
});

vi.mock('@/hooks/useSuburbLevels', () => ({
  useSuburbLevels: () => ({
    suburbLevels: new Map([
      ['takapuna', { label: 'Paused', color: '#b91c1c', borderColor: '#ef4444' }],
    ]),
    error: null,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  chartDataResponse = { success: true, data: { monthlyData: [], quarterlyData: [] } };
  global.fetch = vi.fn().mockImplementation((url: string) => {
    if (typeof url === 'string' && url.includes('/api/admin/analytics/scans')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, total_scans: 0, total_unique: 0, campaigns: [], logs: [] }),
      });
    }
    if (typeof url === 'string' && url.includes('/api/admin/analytics/chart-data')) {
      chartDataCalls += 1;
      return Promise.resolve({
        ok: true,
        json: async () => chartDataResponse,
      });
    }
    if (typeof url === 'string' && url.includes('/api/admin/analytics/available-suburbs')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ availableSuburbs: ['Oteha', 'Albany', 'Torbay'] }),
      });
    }
    if (typeof url === 'string' && url.includes('/api/admin/analytics/overview')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, total_cost: 0, total_revenue: 0, total_mailed: 0, total_downloads: 0, total_appraisals: 0, total_conversions: 0 }),
      });
    }
    if (typeof url === 'string' && url.includes('/api/admin/analytics/location')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, locations: [], regions: [], total: 0 }),
      });
    }
    if (typeof url === 'string' && url.includes('/api/admin/analytics/last-sold-data')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, suburbs: [], northShore: { total: 0, buckets: [] } }),
      });
    }
  });
});

afterEach(() => {
  cleanup();
  chartDataCalls = 0;
});

describe('Analytics Page — suburb sync between sections', () => {
  it('renders both sections and suburb buttons', async () => {
    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('REINZ Market Trends')).toBeDefined();
      expect(screen.getByTestId('monthly-data-table')).toBeDefined();
    });
  });

  it('uses the shared suburb order in both sections and keeps district buttons last', async () => {
    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    const expectedOrder = [...SUBURB_PRIORITY_ORDER, 'North Shore', 'Auckland Region'];
    const visibleByDefault = expectedOrder.filter((suburb) => suburb !== 'Takapuna');
    const buttonLabels = (container: HTMLElement) =>
      within(container)
        .getAllByRole('button')
        .map((button) => (button.textContent ?? '').replace(/\s+(?:L[1-3]|Paused)\b/g, '').replace('✓', '').trim());

    await waitFor(() => {
      expect(buttonLabels(screen.getByTestId('analysis-suburb-filters'))).toEqual(visibleByDefault);
      expect(buttonLabels(screen.getByTestId('reinz-suburb-filters'))).toEqual(visibleByDefault);
      expect(within(screen.getByTestId('analysis-suburb-filters')).getByRole('checkbox', { name: 'Hide Paused' }))
        .toHaveProperty('checked', true);
      expect(within(screen.getByTestId('reinz-suburb-filters')).getByRole('checkbox', { name: 'Hide Paused' }))
        .toHaveProperty('checked', true);
    });

    fireEvent.click(within(screen.getByTestId('analysis-suburb-filters')).getByRole('checkbox', { name: 'Hide Paused' }));
    await waitFor(() => {
      expect(buttonLabels(screen.getByTestId('analysis-suburb-filters'))).toEqual(expectedOrder);
      expect(buttonLabels(screen.getByTestId('reinz-suburb-filters'))).toEqual(visibleByDefault);
    });

    fireEvent.click(within(screen.getByTestId('reinz-suburb-filters')).getByRole('checkbox', { name: 'Hide Paused' }));
    await waitFor(() => {
      expect(buttonLabels(screen.getByTestId('reinz-suburb-filters'))).toEqual(expectedOrder);
    });
  });

  it('click suburb in Analysis Data replaces REINZ selection (not append)', async () => {
    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('monthly-data-table')).toBeDefined();
    });

    // Initially 'Oteha' is selected in both sections (default)
    const reinzOteha = screen.getAllByText('Oteha');
    expect(reinzOteha.length).toBeGreaterThanOrEqual(1);

    // All REINZ buttons for 'Oteha' should show active class initially
    const initialReinzOteha = reinzOteha[0];
    expect((initialReinzOteha as HTMLButtonElement).style.color).toBe('rgb(255, 255, 255)');

    // Click 'Albany' in Analysis Data
    const adAlbany = screen.getByTestId('ad-btn-Albany');
    fireEvent.click(adAlbany);

    await waitFor(() => {
      // REINZ 'Oteha' should no longer be active (was replaced, not appended)
      const reinzButtons = screen.getAllByText('Oteha');
      const reinzOtehaAfter = reinzButtons[0];
      expect((reinzOtehaAfter as HTMLButtonElement).style.color).toBe('rgb(75, 85, 99)');

      // REINZ 'Albany' should now be active
      const reinzAlbany = screen.getAllByText('Albany');
      expect((reinzAlbany[0] as HTMLButtonElement).style.color).toBe('rgb(255, 255, 255)');
    });
  });

  it('does not refetch chart data repeatedly when selection is unchanged', async () => {
    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(chartDataCalls).toBeGreaterThan(0);
    });

    const callsAfterLoad = chartDataCalls;

    await new Promise((r) => setTimeout(r, 300));

    expect(chartDataCalls).toBe(callsAfterLoad);
  });

  it('click North Shore in Analysis Data deselects all REINZ suburbs', async () => {
    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('monthly-data-table')).toBeDefined();
    });

    // Click 'North Shore' in Analysis Data
    const adNorthShore = screen.getByTestId('ad-btn-north-shore');
    fireEvent.click(adNorthShore);

    await waitFor(() => {
      // All suburb buttons in REINZ should now be inactive
      const reinzOteha = screen.getAllByText('Oteha');
      expect((reinzOteha[0] as HTMLButtonElement).style.color).toBe('rgb(75, 85, 99)');

      const reinzAlbany = screen.getAllByText('Albany');
      expect((reinzAlbany[0] as HTMLButtonElement).style.color).toBe('rgb(75, 85, 99)');
    });
  });

  it('selects Auckland Region from Analysis Data and loads district trends', async () => {
    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByTestId('ad-btn-auckland-region')).toBeDefined());
    fireEvent.click(screen.getByTestId('ad-btn-auckland-region'));

    await waitFor(() => {
      const calls = (global.fetch as any).mock.calls
        .filter((call: unknown[]) => String(call[0]).includes('/api/admin/analytics/chart-data'))
        .map((call: unknown[]) => String(call[0]));
      expect(calls.some((url: string) => url.includes('district=Auckland%20Region'))).toBe(true);
    });
    expect(screen.getByTestId('reinz-district-Auckland Region').className).toContain('text-white');
  });

  it('can select Auckland Region directly from REINZ Market Trends', async () => {
    chartDataResponse = {
      success: true,
      data: { monthlyData: [{ period: '2026-01' }], quarterlyData: [] },
    };
    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByTestId('reinz-district-Auckland Region')).toBeDefined());
    fireEvent.click(screen.getByTestId('reinz-district-Auckland Region'));
    expect(screen.getByTestId('reinz-district-Auckland Region').className).toContain('text-gray-500');
    fireEvent.click(screen.getByTestId('reinz-district-Auckland Region'));

    await waitFor(() => {
      const calls = (global.fetch as any).mock.calls
        .filter((call: unknown[]) => String(call[0]).includes('/api/admin/analytics/chart-data'))
        .map((call: unknown[]) => String(call[0]));
      expect(calls.some((url: string) => url.includes('district=Auckland%20Region'))).toBe(true);
    });
    expect(screen.getByTestId('market-trends-chart').getAttribute('data-districts'))
      .toBe('North Shore City,Auckland Region');
  });

  it('shows both regions by default and lets either comparison line be toggled independently', async () => {
    chartDataResponse = {
      success: true,
      data: { monthlyData: [{ period: '2026-01' }], quarterlyData: [] },
    };
    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('market-trends-chart').getAttribute('data-districts'))
        .toBe('Auckland Region,North Shore City');
    });

    fireEvent.click(screen.getByTestId('reinz-district-North Shore City'));
    expect(screen.getByTestId('market-trends-chart').getAttribute('data-districts'))
      .toBe('Auckland Region');
  });

  it('loads the full history, defaults to 2 years, and reveals older REINZ data with 5 years+', async () => {
    chartDataResponse = {
      success: true,
      data: {
        monthlyData: [
          { period: '2020-06' },
          { period: '2024-06' },
          { period: '2025-01' },
          { period: '2026-01' },
        ],
        quarterlyData: [
          { period: '2020-Q2' },
          { period: '2025-Q1' },
          { period: '2026-Q1' },
        ],
      },
    };

    const AnalyticsPage = (await import('../../../app/admin/analytics/page')).default;
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('market-trends-chart').textContent).toBe('2025-01,2026-01');
    });

    const chartCall = (global.fetch as any).mock.calls.find(
      (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('/api/admin/analytics/chart-data')
    );
    expect(String(chartCall?.[0])).toContain('from=1900-01-01');
    expect(String(chartCall?.[0])).toContain('to=2999-12-31');

    expect(screen.getByTestId('reinz-range-2y').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByTestId('reinz-range-5y+'));

    await waitFor(() => {
      expect(screen.getByTestId('market-trends-chart').textContent).toBe('2020-06,2024-06,2025-01,2026-01');
    });
    expect(screen.getByTestId('reinz-range-5y+').getAttribute('aria-pressed')).toBe('true');
  });
});
