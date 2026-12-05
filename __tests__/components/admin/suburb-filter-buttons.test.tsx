import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SuburbFilterButtons } from '@/components/admin/SuburbFilterButtons';
import { getSuburbLevelDisplayMap } from '@/lib/suburb-level-display';
import type { ScoredSuburbRecord } from '@/lib/suburb-scoring';

function suburbRecord(
  suburbName: string,
  effectiveLevel: 1 | 2 | 3,
  pauseSending = false
): ScoredSuburbRecord {
  return {
    suburbName,
    suburbId: suburbName,
    geoGroup: 'North',
    defaultOrder: 0,
    metrics: {} as ScoredSuburbRecord['metrics'],
    evaluation: { pauseSending } as ScoredSuburbRecord['evaluation'],
    score: { effectiveLevel } as ScoredSuburbRecord['score'],
  };
}

describe('SuburbFilterButtons', () => {
  afterEach(() => {
    cleanup();
  });

  it('adds level labels and status colors without changing the supplied order', () => {
    const suburbs = ['Milford', 'Albany', 'Sunnynook', 'Takapuna'];
    const suburbLevels = getSuburbLevelDisplayMap([
      suburbRecord('Milford', 2),
      suburbRecord('Albany', 1),
      suburbRecord('Sunnynook', 3),
      suburbRecord('Takapuna', 1, true),
    ]);

    render(
      <SuburbFilterButtons
        suburbs={suburbs}
        selectedSuburb="Milford"
        suburbLevels={suburbLevels}
        onSelect={() => undefined}
      />
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'Hide Paused' }));

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Milford L2',
      'Albany L1',
      'Sunnynook L3',
      'Takapuna Paused',
    ]);
    expect(buttons[0].style.backgroundColor).toBe('rgb(37, 99, 235)');
    expect(buttons[0].style.borderColor).toBe('rgb(37, 99, 235)');
    expect(buttons[0].style.color).toBe('rgb(255, 255, 255)');
    expect(buttons[1].style.borderColor).toBe('rgb(34, 197, 94)');
    expect(buttons[1].style.color).toBe('rgb(22, 101, 52)');
    expect(buttons[2].style.borderColor).toBe('rgb(156, 163, 175)');
    expect(buttons[2].style.color).toBe('rgb(75, 85, 99)');
    expect(buttons[3].style.borderColor).toBe('rgb(239, 68, 68)');
    expect(buttons[3].style.color).toBe('rgb(185, 28, 28)');
    expect(buttons.slice(1).every((button) => button.style.backgroundColor === 'rgb(255, 255, 255)')).toBe(true);
  });

  it('hides paused suburbs by default and restores them when unchecked', () => {
    const suburbs = ['Forrest Hill', 'Takapuna'];
    const suburbLevels = getSuburbLevelDisplayMap([
      suburbRecord('Forrest Hill', 3),
      suburbRecord('Takapuna', 1, true),
    ]);

    render(
      <SuburbFilterButtons
        suburbs={suburbs}
        selectedSuburb=""
        suburbLevels={suburbLevels}
        onSelect={() => undefined}
      />
    );

    const hidePausedCheckbox = screen.getByRole('checkbox', { name: 'Hide Paused' });
    expect(hidePausedCheckbox).toHaveProperty('checked', true);
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Forrest Hill L3',
    ]);

    fireEvent.click(hidePausedCheckbox);

    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Forrest Hill L3',
      'Takapuna Paused',
    ]);
  });
});
