const collator = new Intl.Collator('en', { sensitivity: 'base' });

/** Alphabetical order of two texts, ignoring case and accents. */
export const compareText = (a, b) => collator.compare(a, b);

const isOtherExpenses = ({ origin, name }) => origin === 'predefined' && name === 'Other expenses';

/** Categories in the order selectors list them: alphabetical, with the predefined "Other expenses" last. */
export function categoryOptions(categories) {
  return [...categories].sort((a, b) => isOtherExpenses(a) - isOtherExpenses(b) || compareText(a.name, b.name));
}
