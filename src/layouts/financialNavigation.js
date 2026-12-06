const items = [
  { href: '/login', label: 'Account' },
  { href: '/accounts', label: 'Accounts' },
  { href: '/income', label: 'Income' },
  { href: '/expenses', label: 'Expenses' },
  { href: '/transfers', label: 'Transfers' },
  { href: '/categories', label: 'Categories' },
];

export function financialNavigation(pathname) {
  return items.map((item) => ({ ...item, current: item.href === pathname }));
}
