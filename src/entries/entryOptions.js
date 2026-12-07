export const entryOptions = {
  income: {
    path: '/income', name: 'income', title: 'Income', type: 'income',
    settled: 'received', settledLabel: 'Received', dateKind: 'receipt', empty: 'No income has been recorded yet.',
  },
  expenses: {
    path: '/expenses', name: 'expense', title: 'Expenses', type: 'expense',
    settled: 'paid', settledLabel: 'Paid', dateKind: 'payment', empty: 'No expenses have been recorded yet.',
  },
};
