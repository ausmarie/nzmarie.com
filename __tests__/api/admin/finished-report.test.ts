import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET, POST } from '@/app/api/admin/outreach/finished-report/route';
import { auth } from '@/lib/auth';
import { marieDB } from '@/lib/db';

vi.mock('@/lib/auth', () => ({
  auth: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  marieDB: {
    query: vi.fn(),
    ensureOutreachTablesExist: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/lib/permissions', () => ({
  isAdmin: vi.fn().mockReturnValue(true),
}));

describe('finished-report API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValueOnce({ user: { email: 'admin@test.com' } } as any);
  });

  it('GET returns the finished status for a report month', async () => {
    vi.mocked(marieDB.query).mockResolvedValueOnce({
      rows: [{ setting_value: 'true' }],
    } as any);

    const response = await GET(
      new Request('http://localhost:3000/api/admin/outreach/finished-report?quarter=2026-10')
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ finished: true });
    expect(marieDB.query).toHaveBeenCalledWith(
      expect.stringContaining('setting_key = $1'),
      ['finished_outreach_report_2026-10']
    );
  });

  it('POST persists a finished report quarter', async () => {
    vi.mocked(marieDB.query).mockResolvedValueOnce({ rows: [] } as any);

    const response = await POST(
      new Request('http://localhost:3000/api/admin/outreach/finished-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quarter: '2026-Q3', finished: true }),
      })
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, finished: true });
    expect(marieDB.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO admin_settings'),
      ['finished_outreach_report_2026-Q3', 'admin@test.com']
    );
  });

  it('POST removes the finished report quarter flag when reopened', async () => {
    vi.mocked(marieDB.query).mockResolvedValueOnce({ rows: [] } as any);

    const response = await POST(
      new Request('http://localhost:3000/api/admin/outreach/finished-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quarter: '2026-10', finished: false }),
      })
    );
    expect(response.status).toBe(200);
    expect(marieDB.query).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM admin_settings'),
      ['finished_outreach_report_2026-10']
    );
  });

  it('rejects invalid report periods', async () => {
    const response = await GET(
      new Request('http://localhost:3000/api/admin/outreach/finished-report?quarter=not-a-period')
    );
    expect(response.status).toBe(400);
  });
});
