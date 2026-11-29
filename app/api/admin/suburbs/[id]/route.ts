import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { isAdmin } from '@/lib/permissions';
import {
  getSuburbDetail,
  updateSuburbEvaluation,
  type SuburbEvaluationUpdateInput,
} from '@/lib/suburb-analytics';
import {
  MAX_POPULATION_GROWTH_5YR,
  MIN_POPULATION_GROWTH_5YR,
  type HousingProfile,
  type SchoolZoneTier,
  type SuburbLevel,
} from '@/lib/suburb-scoring';
import { parseSuburbAiOutreachBrief } from '@/lib/suburb-ai';
import { normalizeIncome, normalizePropertyValue } from '@/lib/suburb-money';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseOptionalNumber(
  value: unknown,
  fieldName: string,
  min: number,
  max: number,
  normalize: (value: number) => number = (value) => value
): { valid: boolean; value: number | null; error?: string } {
  if (value === null || value === undefined || value === '') {
    return { valid: true, value: null };
  }
  if (typeof value !== 'number' && typeof value !== 'string') {
    return { valid: false, value: null, error: `${fieldName} Must Be A Number` };
  }
  const rawNumber = Number(value);
  const num = Number.isFinite(rawNumber) ? normalize(rawNumber) : rawNumber;
  if (!Number.isFinite(num) || num < min || num > max) {
    return { valid: false, value: null, error: `${fieldName} Must Be Between ${min} And ${max}` };
  }
  return { valid: true, value: Math.round(num * 100) / 100 };
}

function parseOptionalEnum<T extends string>(
  value: unknown,
  allowedValues: readonly T[],
  fieldName: string
): { valid: boolean; value: T | null; error?: string } {
  if (value === null || value === undefined || value === '') {
    return { valid: true, value: null };
  }
  if (typeof value !== 'string' || !allowedValues.includes(value as T)) {
    return { valid: false, value: null, error: `${fieldName} Is Invalid` };
  }
  return { valid: true, value: value as T };
}

function parseOptionalText(value: unknown): string | null {
  return parseOptionalTextLimit(value, 1000);
}

function parseOptionalTextLimit(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLength) : null;
}

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.email || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await props.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: 'Invalid Suburb ID' }, { status: 400 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const detail = await getSuburbDetail(id, {
      periodKey: searchParams.get('quarter') ?? searchParams.get('period'),
      windowDays: searchParams.get('window'),
    });

    if (!detail) {
      return NextResponse.json({ error: 'Suburb Not Found' }, { status: 404 });
    }

    return NextResponse.json(detail);
  } catch (error) {
    console.error('Error loading suburb detail:', error);
    return NextResponse.json(
      { error: 'Failed To Load Suburb Detail' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.email || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await props.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: 'Invalid Suburb ID' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    const payload: unknown = await request.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return NextResponse.json({ error: 'Invalid JSON Payload' }, { status: 400 });
    }
    body = payload as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON Payload' }, { status: 400 });
  }

  const parsedFields = {
    medianHhIncome: parseOptionalNumber(
      body.medianHhIncome,
      'Median Household Income',
      0,
      5_000_000,
      normalizeIncome
    ),
    medianWeeklyRent: parseOptionalNumber(body.medianWeeklyRent, 'Median Weekly Rent', 1, 10_000),
    estMedianValue: parseOptionalNumber(
      body.estMedianValue,
      'Estimated Median Value',
      1,
      20_000_000,
      normalizePropertyValue
    ),
    populationGrowth5yr: parseOptionalNumber(
      body.populationGrowth5yr,
      'Five-Year Population Growth',
      MIN_POPULATION_GROWTH_5YR,
      MAX_POPULATION_GROWTH_5YR
    ),
    population: parseOptionalNumber(body.population, 'Population', 0, 1_000_000),
    schoolScore: parseOptionalNumber(body.schoolScore, 'School Score', 0, 100),
    safetyScore: parseOptionalNumber(body.safetyScore, 'Safety Score', 0, 100),
    medianAge: parseOptionalNumber(body.medianAge, 'Median Age', 0, 120),
  };
  const invalidField = Object.values(parsedFields).find((field) => !field.valid);
  if (invalidField) {
    return NextResponse.json({ error: invalidField.error }, { status: 400 });
  }
  if (
    parsedFields.population.value !== null &&
    !Number.isInteger(Number(body.population))
  ) {
    return NextResponse.json({ error: 'Population Must Be A Whole Number' }, { status: 400 });
  }
  const housingProfile = parseOptionalEnum<HousingProfile>(
    body.housingProfile,
    ['large_freehold', 'mixed', 'high_density'],
    'Housing Profile'
  );
  const schoolZoneTier = parseOptionalEnum<SchoolZoneTier>(
    body.schoolZoneTier,
    ['tier1_core', 'tier2_solid', 'standard_non_priority'],
    'School Zone Tier'
  );
  const invalidEnum = [housingProfile, schoolZoneTier].find((field) => !field.valid);
  if (invalidEnum) {
    return NextResponse.json({ error: invalidEnum.error }, { status: 400 });
  }
  const aiOutreachBrief = body.aiOutreachBrief === null || body.aiOutreachBrief === undefined
    ? null
    : parseSuburbAiOutreachBrief(body.aiOutreachBrief);
  if (body.aiOutreachBrief !== null && body.aiOutreachBrief !== undefined && !aiOutreachBrief) {
    return NextResponse.json({ error: 'AI Outreach Brief Is Invalid' }, { status: 400 });
  }

  let manualLevel: SuburbLevel | null = null;
  if (body.manualLevel !== null && body.manualLevel !== undefined && body.manualLevel !== '') {
    const lvl = Number(body.manualLevel);
    if (lvl !== 1 && lvl !== 2 && lvl !== 3) {
      return NextResponse.json({ error: 'Manual Level Must Be 1, 2, Or 3' }, { status: 400 });
    }
    manualLevel = lvl as SuburbLevel;
  }

  let firstPassCompletedOverride: boolean | null = null;
  if (typeof body.firstPassCompletedOverride === 'boolean') {
    firstPassCompletedOverride = body.firstPassCompletedOverride;
  }

  const pauseSending = Boolean(body.pauseSending);
  const overrideReason = parseOptionalText(body.overrideReason);

  if (manualLevel !== null && !overrideReason) {
    return NextResponse.json(
      { error: 'Override Reason Is Required When Setting A Manual Level' },
      { status: 400 }
    );
  }

  let overrideExpiresAt: string | null = null;
  if (typeof body.overrideExpiresAt === 'string' && body.overrideExpiresAt.trim()) {
    const parsedDate = new Date(body.overrideExpiresAt);
    if (Number.isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'Invalid Override Expiration Date' }, { status: 400 });
    }
    overrideExpiresAt = parsedDate.toISOString();
  }

  const updateInput: SuburbEvaluationUpdateInput = {
    medianHhIncome: parsedFields.medianHhIncome.value,
    medianWeeklyRent: parsedFields.medianWeeklyRent.value,
    estMedianValue: parsedFields.estMedianValue.value,
    populationGrowth5yr: parsedFields.populationGrowth5yr.value,
    population: parsedFields.population.value,
    housingProfile: housingProfile.value,
    schoolScore: parsedFields.schoolScore.value,
    schoolZoneTier: schoolZoneTier.value,
    safetyScore: parsedFields.safetyScore.value,
    medianAge: parsedFields.medianAge.value,
    manualLevel,
    firstPassCompletedOverride,
    pauseSending,
    schoolNotes: parseOptionalText(body.schoolNotes),
    suburbOverview: parseOptionalTextLimit(body.suburbOverview, 20_000),
    aiOutreachBrief,
    overrideReason,
    overrideExpiresAt,
  };

  try {
    const { searchParams } = new URL(request.url);
    const updated = await updateSuburbEvaluation(id, updateInput, session.user.email, {
      periodKey: searchParams.get('quarter') ?? searchParams.get('period'),
      windowDays: searchParams.get('window'),
    });

    if (!updated) {
      return NextResponse.json({ error: 'Suburb Not Found' }, { status: 404 });
    }

    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error updating suburb evaluation:', error);
    return NextResponse.json(
      { error: 'Failed To Save Suburb Evaluation' },
      { status: 500 }
    );
  }
}
