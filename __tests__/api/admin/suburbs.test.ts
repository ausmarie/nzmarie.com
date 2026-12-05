import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/admin/suburbs/route';
import { PUT } from '@/app/api/admin/suburbs/[id]/route';
import { auth } from '@/lib/auth';
import { getSuburbOverview, updateSuburbEvaluation } from '@/lib/suburb-analytics';

vi.mock('@/lib/auth', () => ({
  auth: vi.fn(),
}));

vi.mock('@/lib/permissions', () => ({
  isAdmin: vi.fn().mockReturnValue(true),
}));

vi.mock('@/lib/suburb-analytics', () => ({
  getSuburbOverview: vi.fn(),
  updateSuburbEvaluation: vi.fn(),
}));

const overview = {
  suburbs: [
    { suburbId: 'empty', suburbName: 'Empty Pool', geoGroup: 'North', metrics: { eligibleUnsent: 0 }, evaluation: { pauseSending: false }, score: { effectiveLevel: 1, dispatchStatus: 'exhausted' } },
    { suburbId: 'ready', suburbName: 'Ready Pool', geoGroup: 'North', metrics: { eligibleUnsent: 25 }, evaluation: { pauseSending: false }, score: { effectiveLevel: 2, dispatchStatus: 'continue_send' } },
    { suburbId: 'manually-paused', suburbName: 'Manually Paused', geoGroup: 'North', metrics: { eligibleUnsent: 0 }, evaluation: { pauseSending: true }, score: { effectiveLevel: 2, dispatchStatus: 'exhausted' } },
    { suburbId: 'first-pass-completed', suburbName: 'First Pass Completed', geoGroup: 'North', metrics: { eligibleUnsent: 25 }, evaluation: { pauseSending: false }, score: { effectiveLevel: 3, dispatchStatus: 'continue_send' } },
  ],
  summary: { totalSuburbs: 4 },
  totalUnfiltered: 4,
};

function mockAuth() {
  vi.mocked(auth).mockResolvedValueOnce({
    user: { email: 'admin@example.com' },
  } as never);
}

describe('GET /api/admin/suburbs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSuburbOverview).mockResolvedValue(overview as never);
  });

  it('includes zero-unsent suburbs by default', async () => {
    mockAuth();
    const response = await GET(new Request('http://localhost:3000/api/admin/suburbs'));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.suburbs.map((item: { suburbId: string }) => item.suburbId)).toEqual([
      'empty',
      'ready',
      'manually-paused',
      'first-pass-completed',
    ]);
  });

  it('hides zero-unsent suburbs when the filter is enabled', async () => {
    mockAuth();
    const response = await GET(
      new Request('http://localhost:3000/api/admin/suburbs?hideZeroUnsent=true')
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.suburbs.map((item: { suburbId: string }) => item.suburbId)).toEqual([
      'ready',
      'first-pass-completed',
    ]);
  });

  it('hides manually paused suburbs even when their dispatch status is exhausted', async () => {
    mockAuth();
    const response = await GET(
      new Request('http://localhost:3000/api/admin/suburbs?hidePaused=true')
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.suburbs.map((item: { suburbId: string }) => item.suburbId)).toEqual([
      'empty',
      'ready',
      'first-pass-completed',
    ]);
  });
});

describe('PUT /api/admin/suburbs/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(updateSuburbEvaluation).mockResolvedValue({} as never);
  });

  it('saves the revised manual fundamentals and enum selections', async () => {
    mockAuth();
    const response = await PUT(
      new Request('http://localhost:3000/api/admin/suburbs/123e4567-e89b-12d3-a456-426614174000', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medianHhIncome: 141_000,
          medianWeeklyRent: 650,
          estMedianValue: 1_320_000,
          populationGrowth5yr: 203.4,
          population: 10_344,
          housingProfile: 'mixed',
          schoolScore: 75,
          schoolZoneTier: 'tier1_core',
          safetyScore: 65,
          medianAge: 42,
          suburbOverview: 'Established family homes close to local schools.',
          aiOutreachBrief: {
            housingProfile: 'High Freehold / Large Sections',
            schoolZoneTier: 'Tier-1 Core (Westlake / Rangitoto / Takapuna)',
            schoolNotes: 'Westlake Boys High School',
            targetSellerPersonas: ['老房主画像一', '老房主画像二'],
            outreachHookEn: 'Recent market data points to steady demand.',
            strategySummaryCn: '优先筛选大地砖瓦房。',
          },
        }),
      }),
      { params: Promise.resolve({ id: '123e4567-e89b-12d3-a456-426614174000' }) }
    );

    expect(response.status).toBe(200);
    expect(updateSuburbEvaluation).toHaveBeenCalledWith(
      '123e4567-e89b-12d3-a456-426614174000',
      expect.objectContaining({
        medianHhIncome: 141_000,
        medianWeeklyRent: 650,
        estMedianValue: 1_320_000,
        populationGrowth5yr: 203.4,
        population: 10_344,
        housingProfile: 'mixed',
        schoolZoneTier: 'tier1_core',
        suburbOverview: 'Established family homes close to local schools.',
        aiOutreachBrief: expect.objectContaining({
          housingProfile: 'High Freehold / Large Sections',
          schoolNotes: 'Westlake Boys High School',
        }),
      }),
      'admin@example.com',
      expect.any(Object)
    );
  });

  it('normalizes shorthand income and property values before saving', async () => {
    mockAuth();
    const response = await PUT(
      new Request('http://localhost:3000/api/admin/suburbs/123e4567-e89b-12d3-a456-426614174000', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medianHhIncome: 133,
          medianWeeklyRent: 650,
          estMedianValue: 1.47,
        }),
      }),
      { params: Promise.resolve({ id: '123e4567-e89b-12d3-a456-426614174000' }) }
    );

    expect(response.status).toBe(200);
    expect(updateSuburbEvaluation).toHaveBeenCalledWith(
      '123e4567-e89b-12d3-a456-426614174000',
      expect.objectContaining({
        medianHhIncome: 133_000,
        medianWeeklyRent: 650,
        estMedianValue: 1_470_000,
      }),
      'admin@example.com',
      expect.any(Object)
    );
  });

  it('rejects invalid housing profiles and fractional population values', async () => {
    mockAuth();
    const invalidProfileResponse = await PUT(
      new Request('http://localhost:3000/api/admin/suburbs/123e4567-e89b-12d3-a456-426614174000', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ housingProfile: 'unknown' }),
      }),
      { params: Promise.resolve({ id: '123e4567-e89b-12d3-a456-426614174000' }) }
    );

    mockAuth();
    const fractionalPopulationResponse = await PUT(
      new Request('http://localhost:3000/api/admin/suburbs/123e4567-e89b-12d3-a456-426614174000', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ population: 10_344.5 }),
      }),
      { params: Promise.resolve({ id: '123e4567-e89b-12d3-a456-426614174000' }) }
    );

    expect(invalidProfileResponse.status).toBe(400);
    expect(fractionalPopulationResponse.status).toBe(400);
    expect(updateSuburbEvaluation).not.toHaveBeenCalled();
  });
});
