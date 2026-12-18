import { afterEach, describe, expect, it, vi } from 'vitest';
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ReportFilterSection } from '@/app/admin/outreach/OutreachPageClient';

const reports = [
  { suburb: 'Oteha', quarter: 'M11', year: 2026, id: 'nov-oteha', uploaded_at: '2026-11-01', label: '2026-11' },
  { suburb: 'Torbay', quarter: 'M11', year: 2026, id: 'nov-torbay', uploaded_at: '2026-11-02', label: '2026-11' },
  { suburb: 'Oteha', quarter: 'M10', year: 2026, id: 'oct-oteha', uploaded_at: '2026-10-01', label: '2026-10' },
  { suburb: 'Torbay', quarter: 'M10', year: 2026, id: 'oct-torbay', uploaded_at: '2026-10-02', label: '2026-10' },
];

const completedOctoberStats = {
  Oteha: { total: 10, sent: 10, unsent: 0 },
  Torbay: { total: 8, sent: 8, unsent: 0 },
};

function Harness({ initialQuarter = '', initialSuburb = '' }: { initialQuarter?: string; initialSuburb?: string }) {
  const [activeQuarter, setActiveQuarter] = useState(initialQuarter);
  const [reportSuburbFilter, setReportSuburbFilter] = useState(initialSuburb);
  const [sentStatusFilter, setSentStatusFilter] = useState<'all' | 'sent' | 'unsent'>('all');

  return (
    <>
      <output data-testid="active-quarter">{activeQuarter || '(none)'}</output>
      <output data-testid="selected-suburb">{reportSuburbFilter}</output>
      <ReportFilterSection
        availableReports={reports}
        setAvailableReports={vi.fn()}
        reportSuburbFilter={reportSuburbFilter}
        setReportSuburbFilter={setReportSuburbFilter}
        activeQuarter={activeQuarter}
        setActiveQuarter={setActiveQuarter}
        sentStatusFilter={sentStatusFilter}
        setSentStatusFilter={setSentStatusFilter}
        setSuburbFilter={vi.fn()}
        setLastSoldPreset={vi.fn()}
        onClearRunFilter={vi.fn()}
      />
    </>
  );
}

function stubOutreachApi(options: { finishedQuarter?: string; includeCompletedStats?: boolean } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/api/admin/outreach/suburb-sent-stats')) {
      const quarter = new URL(url, 'http://localhost').searchParams.get('quarter');
      return {
        ok: true,
        json: async () => ({
          stats: quarter === '2026-10' && options.includeCompletedStats !== false ? completedOctoberStats : {},
        }),
      };
    }
    if (url.includes('/api/admin/outreach/finished-report')) {
      if (init?.method === 'POST') {
        return { ok: true, json: async () => ({ success: true }) };
      }
      const quarter = new URL(url, 'http://localhost').searchParams.get('quarter');
      return { ok: true, json: async () => ({ finished: quarter === options.finishedQuarter }) };
    }
    if (url.includes('/api/admin/outreach/default-report')) {
      return { ok: true, json: async () => ({ defaultReport: null }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('outreach finished report areas', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('starts on the latest month and keeps a user-selected completed month active', async () => {
    stubOutreachApi();
    render(<Harness />);

    await waitFor(() => {
      expect(screen.getByTestId('active-quarter').textContent).toBe('2026-11');
    });

    fireEvent.click(screen.getByRole('button', { name: /2026-10/ }));
    await waitFor(() => {
      expect(screen.getByTestId('active-quarter').textContent).toBe('2026-10');
    });
  });

  it('hides all areas of a finished month but allows manually selecting one to inspect', async () => {
    stubOutreachApi({ finishedQuarter: '2026-10', includeCompletedStats: false });
    render(<Harness initialQuarter="2026-10" initialSuburb="Oteha" />);

    expect(await screen.findByRole('button', { name: 'More (2)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Oteha/ })).toBeNull();
    await waitFor(() => {
      expect(screen.getByTestId('selected-suburb').textContent).toBe('');
    });

    fireEvent.click(screen.getByRole('button', { name: 'More (2)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Oteha' }));
    expect(screen.getByTestId('selected-suburb').textContent).toBe('Oteha');
  });

  it('marks the whole report month finished and advances to the latest month', async () => {
    const fetchMock = stubOutreachApi();
    render(<Harness initialQuarter="2026-10" initialSuburb="Oteha" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Finished' }));

    await waitFor(() => {
      expect(screen.getByTestId('active-quarter').textContent).toBe('2026-11');
    });
    const finishRequest = fetchMock.mock.calls.find(
      ([input, init]) => String(input).includes('/api/admin/outreach/finished-report') && init?.method === 'POST'
    );
    expect(JSON.parse(finishRequest?.[1]?.body as string)).toEqual({
      quarter: '2026-10',
      finished: true,
    });
  });
});
