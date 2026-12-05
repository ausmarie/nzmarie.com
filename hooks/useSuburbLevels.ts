'use client';

import { useEffect, useState } from 'react';
import type { SuburbOverviewResponse } from '@/lib/suburb-analytics';
import {
  getSuburbLevelDisplayMap,
  type SuburbLevelDisplay,
} from '@/lib/suburb-level-display';

interface UseSuburbLevelsResult {
  suburbLevels: ReadonlyMap<string, SuburbLevelDisplay>;
  error: string | null;
}

export function useSuburbLevels(): UseSuburbLevelsResult {
  const [suburbLevels, setSuburbLevels] = useState<ReadonlyMap<string, SuburbLevelDisplay>>(
    () => new Map()
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    const loadSuburbLevels = async () => {
      try {
        const response = await fetch('/api/admin/suburbs?hidePaused=false', {
          signal: controller.signal,
        });
        const payload = await response.json();

        if (!response.ok) {
          throw new Error(payload.error || 'Failed to load suburb levels.');
        }
        if (!Array.isArray(payload.suburbs)) {
          throw new Error('Suburb level data is unavailable.');
        }

        setSuburbLevels(
          getSuburbLevelDisplayMap((payload as SuburbOverviewResponse).suburbs)
        );
        setError(null);
      } catch (loadError) {
        if (loadError instanceof Error && loadError.name === 'AbortError') return;
        setError(loadError instanceof Error ? loadError.message : 'Failed to load suburb levels.');
      }
    };

    void loadSuburbLevels();
    return () => controller.abort();
  }, []);

  return { suburbLevels, error };
}
