export const AI_HOUSING_PROFILES = [
  'High Freehold / Large Sections',
  'Mixed Houses & Townhouses',
  'High-Density Units / Cross-Lease',
] as const;

export const AI_SCHOOL_ZONE_TIERS = [
  'Tier-1 Core (Westlake / Rangitoto / Takapuna)',
  'Tier-2 Solid Local Zone',
  'Standard / Non-Priority',
] as const;

export interface SuburbAiOutreachBrief {
  housingProfile: (typeof AI_HOUSING_PROFILES)[number];
  schoolZoneTier: (typeof AI_SCHOOL_ZONE_TIERS)[number];
  schoolNotes: string;
  targetSellerPersonas: string[];
  outreachHookEn: string;
  strategySummaryCn: string;
}

export function parseSuburbAiOutreachBrief(
  value: unknown
): SuburbAiOutreachBrief | null {
  let candidate = value;
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate) as unknown;
    } catch {
      return null;
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return null;
  }

  const brief = candidate as Record<string, unknown>;
  if (
    typeof brief.housingProfile !== 'string' ||
    !AI_HOUSING_PROFILES.includes(brief.housingProfile as SuburbAiOutreachBrief['housingProfile']) ||
    typeof brief.schoolZoneTier !== 'string' ||
    !AI_SCHOOL_ZONE_TIERS.includes(brief.schoolZoneTier as SuburbAiOutreachBrief['schoolZoneTier']) ||
    typeof brief.schoolNotes !== 'string' ||
    !Array.isArray(brief.targetSellerPersonas) ||
    brief.targetSellerPersonas.length !== 2 ||
    !brief.targetSellerPersonas.every((persona) => typeof persona === 'string') ||
    typeof brief.outreachHookEn !== 'string' ||
    typeof brief.strategySummaryCn !== 'string'
  ) {
    return null;
  }

  return {
    housingProfile: brief.housingProfile as SuburbAiOutreachBrief['housingProfile'],
    schoolZoneTier: brief.schoolZoneTier as SuburbAiOutreachBrief['schoolZoneTier'],
    schoolNotes: brief.schoolNotes,
    targetSellerPersonas: brief.targetSellerPersonas,
    outreachHookEn: brief.outreachHookEn,
    strategySummaryCn: brief.strategySummaryCn,
  };
}
