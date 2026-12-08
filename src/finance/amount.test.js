import { describe, expect, it } from 'vitest';
import { toApiAmount } from './amount.js';

// The API accepts only positive two-decimal strings such as "12.34" (backend README, Income).
describe('toApiAmount', () => {
  it.each([
    ['12,5', '12.50'],
    ['12.5', '12.50'],
    ['12', '12.00'],
    ['0', '0.00'],
    ['007,05', '7.05'],
    ['1234,56', '1234.56'],
    ['-3,1', '-3.10'],
    ['  45,00  ', '45.00'],
  ])('turns %j into %j', (typed, expected) => {
    expect(toApiAmount(typed)).toBe(expected);
  });

  // Values it cannot read are sent as typed, so the server rejects them and names the field.
  it.each(['abc', '1,234,5', '12,345', '', '1 000'])('leaves %j for the server to refuse', (typed) => {
    expect(toApiAmount(typed)).toBe(typed.trim());
  });
});
