import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { isAdmin } from '@/lib/permissions';
import { getSuburbOverview } from '@/lib/suburb-analytics';
import type { SuburbSortOption } from '@/lib/suburb-scoring';

const VALID_SORTS = new Set<SuburbSortOption>([
  'recommended',
  'opportunity',
  'send_priority',
  'unsent_pool',
  'response_rate',
  'days_to_sell',
  'median_price',
]);

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.email || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const periodKey = searchParams.get('quarter') ?? searchParams.get('period');
    const windowDays = searchParams.get('window');
    const rawSort = (searchParams.get('sort') || 'recommended') as SuburbSortOption;
    const sortBy: SuburbSortOption = VALID_SORTS.has(rawSort) ? rawSort : 'recommended';
    const levelFilter = searchParams.get('level') || 'all';
    const geoGroupFilter = searchParams.get('geoGroup') || 'all';
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const hidePaused = searchParams.get('hidePaused') === 'true';
    const hideZeroUnsent = searchParams.get('hideZeroUnsent') !== 'false';

    const overview = await getSuburbOverview({
      periodKey,
      windowDays,
      sortBy,
    });

    const filtered = overview.suburbs.filter((item) => {
      if (levelFilter === '1' && item.score.effectiveLevel !== 1) return false;
      if (levelFilter === '2' && item.score.effectiveLevel !== 2) return false;
      if (levelFilter === '3' && item.score.effectiveLevel !== 3) return false;
      if (geoGroupFilter !== 'all' && item.geoGroup !== geoGroupFilter) return false;
      if (hidePaused && item.score.dispatchStatus === 'paused_after_first_pass') return false;
      if (hideZeroUnsent && item.metrics.eligibleUnsent <= 0) return false;
      if (
        search &&
        !item.suburbName.toLowerCase().includes(search) &&
        !item.geoGroup.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });

    return NextResponse.json({
      ...overview,
      suburbs: filtered,
      totalUnfiltered: overview.suburbs.length,
    });
  } catch (error) {
    console.error('Error fetching suburb analytics:', error);
    return NextResponse.json(
      { error: 'Failed To Load Suburb Analytics' },
      { status: 500 }
    );
  }
}
