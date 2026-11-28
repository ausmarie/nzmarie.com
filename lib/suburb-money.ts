export function normalizeIncome(value: number): number {
  return value > 0 && value < 1_000 ? value * 1_000 : value;
}

export function normalizePropertyValue(value: number): number {
  return value > 0 && value < 100 ? value * 1_000_000 : value;
}

export function incomeKToDollars(value: number): number {
  return normalizeIncome(value * 1_000);
}

export function incomeDollarsToK(value: number): number {
  return normalizeIncome(value) / 1_000;
}

export function propertyValueMToDollars(value: number): number {
  return normalizePropertyValue(value * 1_000_000);
}

export function propertyValueDollarsToM(value: number): number {
  return normalizePropertyValue(value) / 1_000_000;
}
