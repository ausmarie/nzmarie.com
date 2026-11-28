import { Redis } from '@upstash/redis';

const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

let redis: Redis | null = null;

if (redisUrl && redisToken) {
  try {
    redis = new Redis({ url: redisUrl, token: redisToken });
  } catch {
    console.warn('Failed to initialize Redis client');
  }
}

export async function invalidateDashboardStatsCache(): Promise<void> {
  if (!redis) return;
  try {
    const keys = await redis.keys('dashboard:stats:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch {
  }
}

// In-flight dashboard computations keyed by cache key. Two overlapping admin
// loads (double effect, two tabs, a refresh right after load) would otherwise
// each run the full aggregation and pay for it twice.
const dashboardStatsInFlight = new Map<string, Promise<unknown>>();

export async function getDashboardStatsCached<T>(
  key: string,
  fetchFn: () => Promise<T>,
  ttlSeconds: number = 600
): Promise<T> {
  const pending = dashboardStatsInFlight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const promise = getCachedOrFetch(key, fetchFn, ttlSeconds).finally(() => {
    dashboardStatsInFlight.delete(key);
  });
  dashboardStatsInFlight.set(key, promise);
  return promise;
}

export async function getCachedOrFetch<T>(
  key: string,
  fetchFn: () => Promise<T>,
  ttlSeconds: number = 600
): Promise<T> {
  if (!redis) return fetchFn();

  try {
    const cached = await redis.get<T>(key);
    if (cached !== null) {
      if (typeof cached === 'string') {
        try {
          return JSON.parse(cached);
        } catch {
          return cached as unknown as T;
        }
      }
      return cached;
    }
  } catch {
  }

  const data = await fetchFn();

  try {
    const serialized = typeof data === 'string' ? data : JSON.stringify(data);
    await redis.set(key, serialized, { ex: ttlSeconds });
  } catch {
  }

  return data;
}

const SEARCH_HISTORY_TTL = 259200; // 3 days

export async function saveSearchHistory(adminId: number, query: string): Promise<void> {
  if (!redis || !query.trim()) return;
  try {
    const key = `search_history:${adminId}`;
    const trimmed = query.trim();
    await redis.lrem(key, 0, trimmed);
    await redis.lpush(key, trimmed);
    await redis.ltrim(key, 0, 9);
    await redis.expire(key, SEARCH_HISTORY_TTL);
  } catch {
    // Redis unavailable — silently ignore
  }
}

export async function getSearchHistory(adminId: number): Promise<string[]> {
  if (!redis) return [];
  try {
    const items = await redis.lrange<string>(`search_history:${adminId}`, 0, 9);
    return items ?? [];
  } catch {
    return [];
  }
}

// ─── Suburb street-summary cache ─────────────────────────────────────────────
// Stores the greedy-orderable data for every street in a suburb.
// The full StreetSummary.addresses[] array is intentionally omitted here: it
// can be hundreds of KB and is not needed for ordering or counting.

export interface CachedStreetSummary {
  street: string;
  address_count: number;
  minHouseNumber: number | null;
  anchorLat: number | null;
  anchorLng: number | null;
}

export interface CachedSuburbStreets {
  summaries: CachedStreetSummary[];
  alphaFirst: string;
}

const SUBURB_STREETS_TTL = 180 * 24 * 60 * 60; // 6 months — street names and coordinates are highly stable
const suburbStreetsKey = (suburb: string) =>
  `suburb_streets:${suburb.toLowerCase().trim()}`;

export async function getSuburbStreetsFromCache(
  suburb: string,
): Promise<CachedSuburbStreets | null> {
  if (!redis) return null;
  try {
    const cached = await redis.get<CachedSuburbStreets>(suburbStreetsKey(suburb));
    if (cached !== null) {
      // Upstash returns plain objects for JSON-serialised values
      if (typeof cached === 'string') {
        return JSON.parse(cached) as CachedSuburbStreets;
      }
      return cached;
    }
  } catch {
    // Redis unavailable — caller will fall back to DB
  }
  return null;
}

export async function setSuburbStreetsInCache(
  suburb: string,
  data: CachedSuburbStreets,
): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(suburbStreetsKey(suburb), JSON.stringify(data), {
      ex: SUBURB_STREETS_TTL,
    });
  } catch {
    // Non-critical — silently ignore
  }
}

export async function deleteSuburbStreetsFromCache(suburb: string): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(suburbStreetsKey(suburb));
  } catch {
    // Non-critical
  }
}

// ─── Street-clusters cache (Today's Run planner) ─────────────────────────────
// Caches the full GET /api/admin/outreach/street-clusters response for a given
// combination of suburb + status + sentStatus + reportQuarter + budget.
// TTL: 30 minutes — short enough to reflect newly liked/pending properties
// while still eliminating the repeated DB hit during a single planning session.

const STREET_CLUSTERS_TTL = 30 * 60; // 30 minutes in seconds

export function streetClustersKey(
  suburb: string,
  status: string,
  sentStatus: string,
  reportQuarter: string | null,
  budget: number,
): string {
  const q = reportQuarter ?? 'all';
  return `street_clusters:${suburb.toLowerCase().trim()}:${status}:${sentStatus}:${q}:${budget}:v3`;
}

export async function getStreetClustersFromCache<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const cached = await redis.get<T>(key);
    if (cached !== null) {
      if (typeof cached === 'string') return JSON.parse(cached) as T;
      return cached;
    }
  } catch {
    // Redis unavailable — fall back to DB
  }
  return null;
}

export async function setStreetClustersInCache(key: string, data: unknown): Promise<void> {
  if (!redis) return;
  try {
    const parts = key.split(':');
    const suburb = parts[1];
    if (suburb) {
      const indexKey = `street_clusters_keys:${suburb.toLowerCase().trim()}`;
      await redis.sadd(indexKey, key);
      await redis.expire(indexKey, STREET_CLUSTERS_TTL * 2);
    }
    await redis.set(key, JSON.stringify(data), { ex: STREET_CLUSTERS_TTL });
  } catch {
  }
}

export async function invalidateStreetClustersForSuburb(suburb: string): Promise<void> {
  if (!redis || !suburb) return;
  const s = suburb.toLowerCase().trim();
  const indexKey = `street_clusters_keys:${s}`;

  try {
    const [trackedKeys, matchingKeys] = await Promise.all([
      redis.smembers<string[]>(indexKey),
      redis.keys(`street_clusters:${s}:*`),
    ]);
    const keysToDelete = new Set<string>([...(trackedKeys ?? []), ...matchingKeys]);

    const allKeys = Array.from(keysToDelete);
    if (allKeys.length > 0) {
      await redis.del(...allKeys);
    }
    await redis.del(indexKey);
    await redis.del(`suburb_streets:${s}`);
    await invalidateOutreachCardsForSuburb(s);
  } catch {
  }
}

const OUTREACH_CARDS_TTL = 30 * 60;

export function outreachCardsKey(suburb: string, queryIdentifier: string): string {
  const s = suburb ? suburb.toLowerCase().trim() : 'all';
  return `outreach_cards:${s}:${queryIdentifier}`;
}

export async function getOutreachCardsFromCache<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const cached = await redis.get<T>(key);
    if (cached !== null) {
      if (typeof cached === 'string') return JSON.parse(cached) as T;
      return cached;
    }
  } catch {
  }
  return null;
}

export async function setOutreachCardsInCache(
  suburb: string,
  key: string,
  data: unknown,
  ttlSeconds: number = OUTREACH_CARDS_TTL
): Promise<void> {
  if (!redis) return;
  try {
    const s = suburb ? suburb.toLowerCase().trim() : 'all';
    const indexKey = `outreach_cards_keys:${s}`;
    await redis.sadd(indexKey, key);
    await redis.expire(indexKey, ttlSeconds * 2);
    await redis.set(key, JSON.stringify(data), { ex: ttlSeconds });
  } catch {
  }
}

export async function invalidateOutreachCardsForSuburb(suburb: string): Promise<void> {
  if (!redis || !suburb) return;
  const s = suburb.toLowerCase().trim();
  const indexKey = `outreach_cards_keys:${s}`;
  try {
    const [trackedKeys, matchingKeys] = await Promise.all([
      redis.smembers<string[]>(indexKey),
      redis.keys(`outreach_cards:${s}:*`),
    ]);
    const keysToDelete = new Set<string>([...(trackedKeys ?? []), ...matchingKeys]);
    if (keysToDelete.size > 0) {
      await redis.del(...Array.from(keysToDelete));
    }
    await redis.del(indexKey);
  } catch {
  }
}

export { redis };

export async function getStreetViewCachedUrl(propertyId: string): Promise<string | null> {
  if (!redis || !propertyId) return null;
  try {
    const v = await redis.get<string>(`sv:url:${propertyId}`);
    if (typeof v === 'string' && v.startsWith('http')) return v;
  } catch {}
  return null;
}

export async function setStreetViewCachedUrl(propertyId: string, url: string): Promise<void> {
  if (!redis || !propertyId) return;
  try {
    await redis.set(`sv:url:${propertyId}`, url, { ex: 86400 });
  } catch {}
}

export async function getStreetViewFail(propertyId: string): Promise<boolean> {
  if (!redis || !propertyId) return false;
  try {
    const v = await redis.get(`sv:fail:${propertyId}`);
    return !!v;
  } catch {
    return false;
  }
}

export async function setStreetViewFail(propertyId: string): Promise<void> {
  if (!redis || !propertyId) return;
  try {
    await redis.set(`sv:fail:${propertyId}`, '1', { ex: 604800 });
  } catch {}
}

export async function acquireStreetViewLock(propertyId: string): Promise<boolean> {
  if (!redis || !propertyId) return true;
  try {
    const res = await redis.set(`sv:lock:${propertyId}`, '1', { ex: 10, nx: true });
    return res === 'OK';
  } catch {
    return true;
  }
}

export async function releaseStreetViewLock(propertyId: string): Promise<void> {
  if (!redis || !propertyId) return;
  try {
    await redis.del(`sv:lock:${propertyId}`);
  } catch {}
}

export async function getSuburbsOverviewCached<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const cached = await redis.get<T>(key);
    if (cached !== null) {
      if (typeof cached === 'string') return JSON.parse(cached) as T;
      return cached;
    }
  } catch {}
  return null;
}

export async function setSuburbsOverviewCached(
  key: string,
  data: unknown,
  ttlSeconds: number = 300
): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(key, JSON.stringify(data), { ex: ttlSeconds });
  } catch {}
}

export async function invalidateSuburbsOverviewCache(): Promise<void> {
  if (!redis) return;
  try {
    const keys = await redis.keys('suburbs:overview:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch {}
}
