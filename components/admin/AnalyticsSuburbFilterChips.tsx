'use client';

import { useState, type ReactNode } from 'react';
import {
  getSuburbLevelDisplay,
  type SuburbLevelDisplay,
} from '@/lib/suburb-level-display';

interface AnalyticsSuburbFilterChipsProps {
  suburbs: readonly string[];
  selectedSuburbs: readonly string[];
  suburbLevels: ReadonlyMap<string, SuburbLevelDisplay>;
  onSelect: (suburb: string) => void;
  testId?: string;
  buttonTestIdPrefix?: string;
  children?: ReactNode;
}

const SUBURB_COLORS = [
  '#2563EB', '#DC2626', '#16A34A', '#D97706', '#8B5CF6',
  '#EC4899', '#14B8A6', '#F97316', '#6366F1', '#84CC16',
];

function getSuburbColor(index: number): string {
  return SUBURB_COLORS[index % SUBURB_COLORS.length];
}

export function AnalyticsSuburbFilterChips({
  suburbs,
  selectedSuburbs,
  suburbLevels,
  onSelect,
  testId,
  buttonTestIdPrefix,
  children,
}: AnalyticsSuburbFilterChipsProps) {
  const [hidePaused, setHidePaused] = useState(true);
  const visibleSuburbs = suburbs.filter(
    (suburb) =>
      !hidePaused ||
      getSuburbLevelDisplay(suburbLevels, suburb)?.label !== 'Paused'
  );

  return (
    <div data-testid={testId}>
      <div className="mb-2 flex justify-end">
        <label className="inline-flex items-center gap-2 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={hidePaused}
            onChange={(event) => setHidePaused(event.target.checked)}
          />
          Hide Paused
        </label>
      </div>
      <div className="flex flex-wrap gap-2" data-testid={testId ? `${testId}-buttons` : undefined}>
        {visibleSuburbs.map((suburb) => {
          const display = getSuburbLevelDisplay(suburbLevels, suburb);
          const isSelected = selectedSuburbs.includes(suburb);
          const fallbackColor = getSuburbColor(suburbs.indexOf(suburb));

          return (
            <button
              key={suburb}
              type="button"
              data-testid={buttonTestIdPrefix ? `${buttonTestIdPrefix}-${suburb}` : undefined}
              aria-label={display ? `${suburb}, ${display.label}` : suburb}
              title={display ? `${suburb} · ${display.label}` : suburb}
              onClick={() => onSelect(suburb)}
              className="rounded-full border px-3 py-1.5 text-sm font-medium transition-all"
              style={{
                backgroundColor: isSelected ? display?.borderColor ?? fallbackColor : '#ffffff',
                borderColor: display?.borderColor ?? (isSelected ? fallbackColor : '#d1d5db'),
                color: isSelected ? '#ffffff' : display?.color ?? '#4b5563',
                boxShadow: isSelected ? '0 1px 2px rgb(0 0 0 / 0.1)' : 'none',
              }}
            >
              {suburb}
              {display && <span aria-hidden="true"> {display.label}</span>}
            </button>
          );
        })}
        {children}
      </div>
    </div>
  );
}
