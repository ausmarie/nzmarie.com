import { describe, expect, it } from 'vitest';
import {
  incomeDollarsToK,
  incomeKToDollars,
  normalizeIncome,
  normalizePropertyValue,
  propertyValueDollarsToM,
  propertyValueMToDollars,
} from '@/lib/suburb-money';

describe('suburb monetary value normalization', () => {
  it('converts shorthand income to full dollar amounts', () => {
    expect(normalizeIncome(133)).toBe(133_000);
    expect(normalizeIncome(999)).toBe(999_000);
    expect(normalizeIncome(1_000)).toBe(1_000);
    expect(normalizeIncome(0)).toBe(0);
  });

  it('converts shorthand property values to full dollar amounts', () => {
    expect(normalizePropertyValue(1.47)).toBe(1_470_000);
    expect(normalizePropertyValue(99)).toBe(99_000_000);
    expect(normalizePropertyValue(100)).toBe(100);
    expect(normalizePropertyValue(0)).toBe(0);
  });

  it('converts K/M form values to stored dollars and back', () => {
    expect(incomeKToDollars(133)).toBe(133_000);
    expect(incomeKToDollars(1_200)).toBe(1_200_000);
    expect(incomeDollarsToK(133_000)).toBe(133);
    expect(propertyValueMToDollars(1.47)).toBe(1_470_000);
    expect(propertyValueMToDollars(100)).toBe(100_000_000);
    expect(propertyValueDollarsToM(1_470_000)).toBe(1.47);
  });
});
