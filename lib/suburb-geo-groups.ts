export const NORTH_SHORE_GEO_GROUPS = [
  {
    name: 'East Coast Bays',
    suburbs: [
      'Torbay',
      'Waiake',
      'Browns Bay',
      'Rothesay Bay',
      'Murrays Bay',
      'Mairangi Bay',
      'Campbells Bay',
      'Castor Bay',
    ],
  },
  {
    name: 'Albany & North',
    suburbs: [
      'Northcross',
      'Oteha',
      'Albany',
      'Pinehill',
      'Rosedale',
      'Schnapper Rock',
      'Long Bay',
      'Fairview Heights',
      'Greenhithe',
      'Unsworth Heights',
    ],
  },
  {
    name: 'Central North Shore',
    suburbs: [
      'Sunnynook',
      'Totara Vale',
      'Forrest Hill',
      'Wairau Valley',
      'Milford',
      'Hillcrest',
      'Takapuna',
    ],
  },
  {
    name: 'Western North Shore',
    suburbs: [
      'Glenfield',
      'Bayview',
      'Birkdale',
      'Beach Haven',
      'Birkenhead',
      'Northcote',
      'Chatswood',
      'Northcote Point',
    ],
  },
  {
    name: 'Devonport Peninsula',
    suburbs: [
      'Hauraki',
      'Belmont',
      'Bayswater',
      'Narrow Neck',
      'Devonport',
      'Stanley Point',
    ],
  },
] as const;

export const GEO_GROUP_NAMES = NORTH_SHORE_GEO_GROUPS.map((g) => g.name);

const SUBURB_TO_GEO_GROUP = new Map<string, string>(
  NORTH_SHORE_GEO_GROUPS.flatMap((group) =>
    group.suburbs.map((suburb) => [suburb.toLowerCase(), group.name] as const)
  )
);

const NON_NORTH_SHORE_MARKERS = [
  'wellington',
  'khandallah',
  'napier',
  'greenmeadows',
  'ponsonby',
  'point chevalier',
  'city centre',
  'albert-eden',
  'howick',
  'panmure',
];

const ROAD_SUFFIX_MAP: Record<string, string> = {
  rd: 'road',
  st: 'street',
  ave: 'avenue',
  av: 'avenue',
  dr: 'drive',
  drv: 'drive',
  cres: 'crescent',
  cr: 'crescent',
  pl: 'place',
  tce: 'terrace',
  cl: 'close',
  ln: 'lane',
  gr: 'grove',
  pde: 'parade',
  hwy: 'highway',
  esp: 'esplanade',
  bvd: 'boulevard',
  ct: 'court',
  sq: 'square',
};

export function getSuburbGeoGroup(suburbName: string): string {
  return SUBURB_TO_GEO_GROUP.get(suburbName.trim().toLowerCase()) ?? 'North Shore';
}

export function suburbToCampaignSlug(suburbName: string): string {
  return suburbName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function resolveCanonicalSuburbName(
  rawSuburb: string | null | undefined,
  propertyAddress: string | null | undefined,
  knownSuburbs: readonly string[]
): string | null {
  const addrLower = (propertyAddress || '').toLowerCase();
  if (addrLower && NON_NORTH_SHORE_MARKERS.some((marker) => addrLower.includes(marker))) {
    return null;
  }

  const lookup = new Map<string, string>();
  for (const name of knownSuburbs) {
    lookup.set(name.toLowerCase(), name);
    lookup.set(suburbToCampaignSlug(name), name);
  }

  const trimmed = (rawSuburb || '').trim().toLowerCase();
  if (trimmed) {
    const direct = lookup.get(trimmed);
    if (direct) return direct;
    const slugMatch = lookup.get(suburbToCampaignSlug(trimmed));
    if (slugMatch) return slugMatch;
  }

  if (propertyAddress) {
    const segments = propertyAddress
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    for (const seg of segments) {
      const cleaned = seg.replace(/\b\d{4}\b/g, '').trim();
      const match = lookup.get(cleaned);
      if (match) return match;
    }
    for (const name of knownSuburbs) {
      const escaped = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(propertyAddress)) {
        return name;
      }
    }
  }

  return null;
}

export function normalizeLeadAddressKey(
  propertyAddress: string | null | undefined,
  canonicalSuburb?: string | null
): string {
  const raw = (propertyAddress || '').trim();
  if (!raw) return '';

  const unitAddress = raw.match(
    /^(?:unit|flat|apt|apartment|suite)\s+([a-z0-9]+)\s*[,/]\s*(\d+)\s+([^,]+)/i
  );
  let streetPart = unitAddress
    ? `${unitAddress[1]}/${unitAddress[2]} ${unitAddress[3]}`
    : raw.split(',')[0]?.trim() || raw;
  streetPart = streetPart
    .toLowerCase()
    .replace(/\bnew zealand\b/g, '')
    .replace(/\bauckland\b/g, '')
    .replace(/\bhibiscus coast\b/g, '')
    .replace(/\b\d{4}\b/g, '');

  if (canonicalSuburb) {
    const escaped = canonicalSuburb.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    streetPart = streetPart.replace(new RegExp(`\\b${escaped}\\b`, 'g'), '');
  }

  streetPart = streetPart
    .replace(/^(?:unit|flat|apt|apartment|suite)\s+([a-z0-9]+)\s*[,/ ]\s*(\d+)/i, '$1/$2')
    .replace(/\s*\/\s*/g, '/')
    .replace(/[.,;:#()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = streetPart.split(' ').filter(Boolean);
  const normalizedTokens = tokens.map((token, idx) => {
    if (idx === tokens.length - 1 && ROAD_SUFFIX_MAP[token]) {
      return ROAD_SUFFIX_MAP[token];
    }
    return token;
  });

  const normalizedStreet = normalizedTokens.join(' ').trim();
  if (!normalizedStreet) return '';
  return canonicalSuburb
    ? `${normalizedStreet}|${canonicalSuburb.toLowerCase()}`
    : normalizedStreet;
}
