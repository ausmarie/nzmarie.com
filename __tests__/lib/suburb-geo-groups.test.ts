import { describe, expect, it } from 'vitest';
import {
  NORTH_SHORE_GEO_GROUPS,
  normalizeLeadAddressKey,
  resolveCanonicalSuburbName,
} from '@/lib/suburb-geo-groups';
import { SUBURB_PRIORITY_ORDER } from '@/lib/suburb-order';

describe('suburb geo groups and address keys', () => {
  it('covers exactly the enabled North Shore suburbs', () => {
    const grouped = NORTH_SHORE_GEO_GROUPS.flatMap((group) => group.suburbs);
    expect(grouped).toHaveLength(39);
    expect(new Set(grouped)).toEqual(new Set(SUBURB_PRIORITY_ORDER));
  });

  it('maps campaign slugs back to the canonical suburb name', () => {
    expect(resolveCanonicalSuburbName('browns-bay', null, SUBURB_PRIORITY_ORDER)).toBe('Browns Bay');
  });

  it('deduplicates unit address formats and New Zealand road abbreviations', () => {
    const unitFormat = normalizeLeadAddressKey('Unit 1, 23 Example Rd, Browns Bay', 'Browns Bay');
    const slashFormat = normalizeLeadAddressKey('1/23 Example Road, Browns Bay', 'Browns Bay');
    expect(unitFormat).toBe(slashFormat);
    expect(unitFormat).toBe('1/23 example road|browns bay');
  });
});
