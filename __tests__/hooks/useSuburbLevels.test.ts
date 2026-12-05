import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSuburbLevels } from '@/hooks/useSuburbLevels';
import type { SuburbOverviewResponse } from '@/lib/suburb-analytics';

describe('useSuburbLevels', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads level and pause status from the suburb overview API', async () => {
    const suburb = {
      suburbName: 'Milford',
      evaluation: { pauseSending: true },
      score: { effectiveLevel: 2, dispatchStatus: 'exhausted' },
    } as SuburbOverviewResponse['suburbs'][number];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ suburbs: [suburb] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSuburbLevels());

    await waitFor(() => {
      expect(result.current.suburbLevels.get('milford')?.label).toBe('Paused');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/suburbs?hidePaused=false',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(result.current.error).toBeNull();
  });

  it('surfaces API errors to the page', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Suburb access denied.' }),
    }));
    const { result } = renderHook(() => useSuburbLevels());

    await waitFor(() => expect(result.current.error).toBe('Suburb access denied.'));
  });
});
