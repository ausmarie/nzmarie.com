import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { isAdmin } from '@/lib/permissions';
import {
  getSuburbOverview,
  recalculateAndPersistSuburbs,
} from '@/lib/suburb-analytics';

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.email || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { period?: string; quarter?: string; window?: string } = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text) as { period?: string; quarter?: string; window?: string };
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON Payload' }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const periodKey = body.quarter ?? body.period ?? searchParams.get('quarter') ?? searchParams.get('period');
  const windowDays = body.window ?? searchParams.get('window');

  try {
    const overview = await recalculateAndPersistSuburbs(
      periodKey,
      windowDays,
      session.user.email
    );

    return NextResponse.json(overview);
  } catch (error) {
    console.error('Error recalculating suburb scores:', error);
    try {
      const stale = await getSuburbOverview({ periodKey, windowDays });
      return NextResponse.json({ ...stale, stale: true });
    } catch (fallbackError) {
      console.error('Error loading previous suburb score snapshot:', fallbackError);
    }
    return NextResponse.json(
      { error: 'Failed To Recalculate Suburb Scores' },
      { status: 500 }
    );
  }
}
