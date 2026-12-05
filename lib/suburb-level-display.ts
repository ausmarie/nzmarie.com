import type { ScoredSuburbRecord } from './suburb-scoring';

export interface SuburbLevelDisplay {
  label: 'L1' | 'L2' | 'L3' | 'Paused';
  color: string;
  borderColor: string;
}

const LEVEL_DISPLAY: Record<1 | 2 | 3, SuburbLevelDisplay> = {
  1: {
    label: 'L1',
    color: '#166534',
    borderColor: '#22c55e',
  },
  2: {
    label: 'L2',
    color: '#1d4ed8',
    borderColor: '#2563eb',
  },
  3: {
    label: 'L3',
    color: '#4b5563',
    borderColor: '#9ca3af',
  },
};

const PAUSED_DISPLAY: SuburbLevelDisplay = {
  label: 'Paused',
  color: '#b91c1c',
  borderColor: '#ef4444',
};

export function normalizeSuburbName(suburbName: string): string {
  return suburbName.trim().toLowerCase();
}

export function getSuburbLevelDisplayMap(
  suburbs: readonly ScoredSuburbRecord[]
): ReadonlyMap<string, SuburbLevelDisplay> {
  const displays = new Map<string, SuburbLevelDisplay>();

  for (const suburb of suburbs) {
    const display = suburb.evaluation.pauseSending
      ? PAUSED_DISPLAY
      : LEVEL_DISPLAY[suburb.score.effectiveLevel];
    displays.set(normalizeSuburbName(suburb.suburbName), display);
  }

  return displays;
}

export function getSuburbLevelDisplay(
  displays: ReadonlyMap<string, SuburbLevelDisplay>,
  suburbName: string
): SuburbLevelDisplay | undefined {
  return displays.get(normalizeSuburbName(suburbName));
}
