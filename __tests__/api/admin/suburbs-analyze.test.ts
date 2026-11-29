import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/admin/suburbs/analyze/route';
import { auth } from '@/lib/auth';

vi.mock('@/lib/auth', () => ({
  auth: vi.fn(),
}));

vi.mock('@/lib/permissions', () => ({
  isAdmin: vi.fn().mockReturnValue(true),
}));

const analysis = {
  housingProfile: 'High Freehold / Large Sections',
  schoolZoneTier: 'Tier-1 Core (Westlake / Rangitoto / Takapuna)',
  schoolNotes: 'Westlake Boys High School',
  targetSellerPersonas: ['老房主画像一', '老房主画像二'],
  outreachHookEn: 'Recent market data points to steady demand.',
  strategySummaryCn: '优先筛选大地砖瓦房。',
};

function mockAuth() {
  vi.mocked(auth).mockResolvedValueOnce({
    user: { email: 'admin@example.com' },
  } as never);
}

describe('POST /api/admin/suburbs/analyze', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('OPENAI_API_KEY', 'test-api-key');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('normalizes shorthand metrics and returns a validated analysis', async () => {
    mockAuth();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(analysis) } }],
      }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await POST(new Request('http://localhost:3000/api/admin/suburbs/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        suburb: 'Albany',
        suburbOverview: 'Several local schools and established homes.',
        medianHhIncome: 133,
        estMedianValue: 1.47,
        medianWeeklyRent: 650,
        schoolScore: 82,
        popGrowth5yr: 203.4,
      }),
    }));

    expect(response.status).toBe(200);
    expect((await response.json()).analysis).toEqual(analysis);
    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    const prompt = JSON.parse(requestBody.messages[1].content);
    expect(prompt.coreData).toEqual({
      estMedianValue: 1_470_000,
      medianWeeklyRent: 650,
      medianHhIncome: 133_000,
      schoolScore: 82,
      popGrowth5yr: 203.4,
    });
  });

  it('rejects invalid AI output instead of returning a partial analysis', async () => {
    mockAuth();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        choices: [{ message: { content: '{"housingProfile":"unknown"}' } }],
      }), { status: 200 })
    ));

    const response = await POST(new Request('http://localhost:3000/api/admin/suburbs/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        suburb: 'Albany',
        suburbOverview: 'Suburb details.',
      }),
    }));

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'AI Returned An Invalid Analysis' });
  });
});
