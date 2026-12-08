import { describe, expect, it, vi } from 'vitest';
import { businessMonth, businessToday, formatBrl, formatDate, formatMonth } from './format.js';

// Amounts are exact two-decimal BRL strings from the API (REQUIREMENTS: BRL amounts).
describe('formatBrl', () => {
  it.each([
    ['1234.56', 'R$ 1.234,56'],
    ['0.00', 'R$ 0,00'],
    ['-30.00', '-R$ 30,00'],
    ['0.01', 'R$ 0,01'],
  ])('shows %s as %s', (amount, expected) => {
    expect(formatBrl(amount).replace(/\s/g, ' ')).toBe(expected);
  });
});

describe('formatDate', () => {
  it('shows an API date day first without shifting it through a time zone', () => {
    expect(formatDate('2026-12-08')).toBe('08/12/2026');
    expect(formatDate('2026-01-01')).toBe('01/01/2026');
  });
});

describe('formatMonth', () => {
  it('names a month in both styles', () => {
    expect(formatMonth('2026-12')).toBe('December 2026');
    expect(formatMonth('2026-01', 'short')).toBe('Jan 2026');
  });
});

// "Today" follows the business time zone (America/Sao_Paulo, UTC-3), not the browser's.
describe('business date', () => {
  it('is still the previous day before 03:00 UTC', () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T02:30:00Z') });
    expect(businessToday()).toBe('2026-12-07');
  });

  it('turns over at 03:00 UTC', () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T03:00:00Z') });
    expect(businessToday()).toBe('2026-12-08');
  });

  it('keeps the previous month until local midnight on the first day', () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T02:59:00Z') });
    expect(businessMonth()).toBe('2026-11');
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'));
    expect(businessMonth()).toBe('2026-12');
  });
});
