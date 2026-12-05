import { useState } from 'react';
import type { CSSProperties } from 'react';
import {
  getSuburbLevelDisplay,
  type SuburbLevelDisplay,
} from '@/lib/suburb-level-display';

interface SuburbFilterButtonsProps {
  suburbs: readonly string[];
  selectedSuburb: string;
  suburbLevels: ReadonlyMap<string, SuburbLevelDisplay>;
  onSelect: (suburb: string) => void;
}

const DEFAULT_STYLE: CSSProperties = {
  color: '#4a5568',
  borderColor: '#e2e8f0',
};

export function SuburbFilterButtons({
  suburbs,
  selectedSuburb,
  suburbLevels,
  onSelect,
}: SuburbFilterButtonsProps) {
  const [hidePaused, setHidePaused] = useState(true);
  const visibleSuburbs = suburbs.filter(
    (suburb) =>
      !hidePaused ||
      getSuburbLevelDisplay(suburbLevels, suburb)?.label !== 'Paused'
  );

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.875rem', color: '#4a5568' }}>
          <input
            type="checkbox"
            checked={hidePaused}
            onChange={(event) => setHidePaused(event.target.checked)}
          />
          Hide Paused
        </label>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
        {visibleSuburbs.map((suburb) => {
          const display = getSuburbLevelDisplay(suburbLevels, suburb);
          const isSelected = selectedSuburb === suburb;
          const palette = display ?? (isSelected
            ? { ...DEFAULT_STYLE, color: '#2563eb', borderColor: '#2563eb' }
            : DEFAULT_STYLE);
          const buttonStyle: CSSProperties = {
            padding: '10px 18px',
            backgroundColor: isSelected ? palette.borderColor : '#ffffff',
            color: isSelected ? '#ffffff' : palette.color,
            border: `2px solid ${palette.borderColor}`,
            borderRadius: '12px',
            cursor: 'pointer',
            fontSize: '0.9rem',
            fontWeight: isSelected ? '600' : '500',
            transition: 'all 0.2s ease',
            boxShadow: isSelected ? '0 0 0 2px rgba(37, 99, 235, 0.3)' : 'none',
          };

          return (
            <button
              key={suburb}
              type="button"
              aria-label={display ? `${suburb}, ${display.label}` : suburb}
              title={display ? `${suburb} · ${display.label}` : suburb}
              onClick={() => onSelect(suburb)}
              style={buttonStyle}
            >
              {suburb}
              {display && <span aria-hidden="true"> {display.label}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}
