import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { marieDB } from '@/lib/db';
import { isAdmin } from '@/lib/permissions';
import { parsePeriodParts } from '@/lib/report-period';

const KEY_PREFIX = 'finished_outreach_report_';

function getKey(quarter: string): string {
  return `${KEY_PREFIX}${quarter}`;
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.email || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const quarter = new URL(request.url).searchParams.get('quarter') || '';
  const period = parsePeriodParts(quarter);
  if (!period) {
    return NextResponse.json({ error: 'A valid quarter or month is required' }, { status: 400 });
  }

  try {
    await marieDB.ensureOutreachTablesExist?.();
    const result = await marieDB.query(
      `SELECT setting_value FROM admin_settings WHERE setting_key = $1 LIMIT 1`,
      [getKey(period.label)]
    );
    const finished = result.rows?.[0]?.setting_value === 'true';
    return NextResponse.json({ finished });
  } catch (error) {
    console.error('Error reading finished report status:', error);
    return NextResponse.json({ error: 'Failed to read finished report status' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.email || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let quarter = '';
  let finished: boolean | undefined;
  try {
    const body = await request.json();
    quarter = typeof body?.quarter === 'string' ? body.quarter.trim() : '';
    finished = typeof body?.finished === 'boolean' ? body.finished : undefined;
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const period = parsePeriodParts(quarter);
  if (!period || finished === undefined) {
    return NextResponse.json({ error: 'Valid quarter and finished status are required' }, { status: 400 });
  }

  try {
    await marieDB.ensureOutreachTablesExist?.();
    const key = getKey(period.label);
    if (finished) {
      await marieDB.query(
        `INSERT INTO admin_settings (setting_key, setting_value, updated_at, updated_by)
         VALUES ($1, 'true', NOW(), $2)
         ON CONFLICT (setting_key)
         DO UPDATE SET setting_value = 'true', updated_at = NOW(), updated_by = $2`,
        [key, session.user.email]
      );
    } else {
      await marieDB.query(`DELETE FROM admin_settings WHERE setting_key = $1`, [key]);
    }

    return NextResponse.json({ success: true, quarter: period.label, finished });
  } catch (error) {
    console.error('Error updating finished report status:', error);
    return NextResponse.json({ error: 'Failed to update finished report status' }, { status: 500 });
  }
}
