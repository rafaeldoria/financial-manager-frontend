import { describe, expect, it } from 'vitest';
import { categoryOptions } from './categories.js';

const predefined = (name, id = 1) => ({ id, name, origin: 'predefined' });
const custom = (name, id = 2) => ({ id, name, origin: 'custom' });
const names = (categories) => categoryOptions(categories).map(({ name }) => name);

describe('the order of category options', () => {
  it('is alphabetical, ignoring case and accents', () => {
    expect(names([custom('Zoo'), custom('água'), custom('Éclair'), custom('bakery'), custom('Abacus')]))
      .toEqual(['Abacus', 'água', 'bakery', 'Éclair', 'Zoo']);
  });

  it('puts only the predefined "Other expenses" last, whatever its id', () => {
    const sorted = categoryOptions([predefined('Other expenses', 3), custom('Zoo', 9), custom('Other expenses', 40), predefined('Other income', 1)]);

    expect(sorted.map(({ id }) => id)).toEqual([40, 1, 9, 3]);
  });

  it('leaves the list it received as it was', () => {
    const received = [custom('b'), custom('a')];

    categoryOptions(received);

    expect(received.map(({ name }) => name)).toEqual(['b', 'a']);
  });

  it('accepts an empty list', () => {
    expect(categoryOptions([])).toEqual([]);
  });
});
