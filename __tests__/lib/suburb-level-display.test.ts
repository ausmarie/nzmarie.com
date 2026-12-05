import { describe, expect, it } from 'vitest';
import {
  getSuburbLevelDisplay,
  getSuburbLevelDisplayMap,
} from '@/lib/suburb-level-display';
import type { ScoredSuburbRecord } from '@/lib/suburb-scoring';

function suburbRecord(
  suburbName: string,
  effectiveLevel: 1 | 2 | 3,
  pauseSending = false,
  dispatchStatus: ScoredSuburbRecord['score']['dispatchStatus'] = 'continue_send'
): ScoredSuburbRecord {
  return {
    suburbName,
    suburbId: suburbName,
    geoGroup: 'North',
    defaultOrder: 0,
    metrics: {} as ScoredSuburbRecord['metrics'],
    evaluation: { pauseSending } as ScoredSuburbRecord['evaluation'],
    score: {
      effectiveLevel,
      dispatchStatus,
    } as ScoredSuburbRecord['score'],
  };
}

describe('suburb level button display', () => {
  it('shows the corresponding level and color palette', () => {
    const displays = getSuburbLevelDisplayMap([
      suburbRecord('Albany', 1),
      suburbRecord('Milford', 2),
      suburbRecord('Sunnynook', 3),
    ]);

    expect(getSuburbLevelDisplay(displays, 'Albany')).toMatchObject({
      label: 'L1',
      color: '#166534',
      borderColor: '#22c55e',
    });
    expect(getSuburbLevelDisplay(displays, 'Milford')).toMatchObject({
      label: 'L2',
      color: '#1d4ed8',
      borderColor: '#2563eb',
    });
    expect(getSuburbLevelDisplay(displays, 'Sunnynook')).toMatchObject({
      label: 'L3',
      color: '#4b5563',
      borderColor: '#9ca3af',
    });
  });

  it('shows manual pauses in red without treating a completed first pass as paused', () => {
    const displays = getSuburbLevelDisplayMap([
      suburbRecord('Milford', 2, true),
      suburbRecord('Forrest Hill', 3, false, 'continue_send'),
    ]);

    expect(getSuburbLevelDisplay(displays, 'Milford')).toMatchObject({
      label: 'Paused',
      color: '#b91c1c',
      borderColor: '#ef4444',
    });
    expect(getSuburbLevelDisplay(displays, 'Forrest Hill')?.label).toBe('L3');
  });

  it('matches suburb names without case or surrounding-space differences', () => {
    const displays = getSuburbLevelDisplayMap([suburbRecord('Milford', 2)]);

    expect(getSuburbLevelDisplay(displays, ' milford ')).toMatchObject({ label: 'L2' });
    expect(getSuburbLevelDisplay(displays, 'Unknown')).toBeUndefined();
  });
});
