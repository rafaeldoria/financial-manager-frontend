const items = [
  { href: '/account', label: 'Account' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/accounts', label: 'Accounts' },
  { href: '/income', label: 'Income' },
  { href: '/expenses', label: 'Expenses' },
  { href: '/cash-flow', label: 'Cash flow' },
  { href: '/transfers', label: 'Transfers' },
  { href: '/recurrences', label: 'Recurring entries' },
  { href: '/installments', label: 'Installments' },
  { href: '/categories', label: 'Categories' },
];

export function financialNavigation(pathname) {
  return items.map((item) => ({ ...item, current: item.href === pathname }));
}
