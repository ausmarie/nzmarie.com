import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AnalyticsSuburbFilterChips } from '@/components/admin/AnalyticsSuburbFilterChips';
import type { SuburbLevelDisplay } from '@/lib/suburb-level-display';

const suburbLevels = new Map<string, SuburbLevelDisplay>([
  ['takapuna', { label: 'Paused', color: '#b91c1c', borderColor: '#ef4444' }],
  ['albany', { label: 'L1', color: '#166534', borderColor: '#22c55e' }],
  ['hauraki', { label: 'L2', color: '#1d4ed8', borderColor: '#2563eb' }],
  ['belmont', { label: 'L3', color: '#4b5563', borderColor: '#9ca3af' }],
]);

describe('AnalyticsSuburbFilterChips', () => {
  afterEach(() => {
    cleanup();
  });

  it('hides paused suburbs by default and shows level labels with matching colors', () => {
    render(
      <AnalyticsSuburbFilterChips
        suburbs={['Takapuna', 'Albany', 'Hauraki', 'Belmont']}
        selectedSuburbs={['Hauraki']}
        suburbLevels={suburbLevels}
        onSelect={() => undefined}
        testId="analytics-suburbs"
      >
        <button type="button">North Shore</button>
        <button type="button">Auckland Region</button>
      </AnalyticsSuburbFilterChips>
    );

    const filter = screen.getByTestId('analytics-suburbs');
    const hidePaused = within(filter).getByRole('checkbox', { name: 'Hide Paused' });
    expect(hidePaused).toHaveProperty('checked', true);
    expect(within(filter).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Albany L1',
      'Hauraki L2',
      'Belmont L3',
      'North Shore',
      'Auckland Region',
    ]);

    const l1 = within(filter).getByRole('button', { name: 'Albany, L1' });
    expect(l1.style.borderColor).toBe('rgb(34, 197, 94)');
    expect(l1.style.color).toBe('rgb(22, 101, 52)');
    expect(l1.style.backgroundColor).toBe('rgb(255, 255, 255)');

    const selectedL2 = within(filter).getByRole('button', { name: 'Hauraki, L2' });
    expect(selectedL2.style.borderColor).toBe('rgb(37, 99, 235)');
    expect(selectedL2.style.backgroundColor).toBe('rgb(37, 99, 235)');
    expect(selectedL2.style.color).toBe('rgb(255, 255, 255)');

    const l3 = within(filter).getByRole('button', { name: 'Belmont, L3' });
    expect(l3.style.borderColor).toBe('rgb(156, 163, 175)');
    expect(l3.style.color).toBe('rgb(75, 85, 99)');

    fireEvent.click(hidePaused);

    const paused = within(filter).getByRole('button', { name: 'Takapuna, Paused' });
    expect(paused.style.borderColor).toBe('rgb(239, 68, 68)');
    expect(paused.style.color).toBe('rgb(185, 28, 28)');
    expect(within(filter).getAllByRole('button').slice(-2).map((button) => button.textContent)).toEqual([
      'North Shore',
      'Auckland Region',
    ]);
  });
});
