import { ok } from './fakeApi.js';

export const accounts = [
  { id: 1, name: 'Checking', status: 'active', current_balance: '100.00', opening_balance: '100.00', can_archive: true, has_credit_card: false, card_due_day: null, card_best_purchase_day: null },
  { id: 2, name: 'Savings', status: 'active', current_balance: '50.00', opening_balance: '50.00', can_archive: true, has_credit_card: false, card_due_day: null, card_best_purchase_day: null },
  { id: 3, name: 'Old card', status: 'archived', current_balance: '0.00', opening_balance: '0.00', can_archive: false, has_credit_card: false, card_due_day: null, card_best_purchase_day: null },
];

export const categories = [
  { id: 10, name: 'Salary', type: 'income', origin: 'predefined' },
  { id: 11, name: 'Groceries', type: 'expense', origin: 'predefined' },
];

export const receivedIncome = {
  id: 4, description: 'Bonus', amount: '30.00', account_id: 1, category_id: 10,
  expected_date: '2026-12-01', actual_date: '2026-12-02', status: 'received',
};

/** The reads every protected page makes first. */
export const baseReads = {
  'GET /api/accounts': ok(accounts),
  'GET /api/categories': ok(categories),
};
