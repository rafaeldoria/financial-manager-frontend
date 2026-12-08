/** Accounts by id, each with a `label` that adds the id when two accounts share a name. */
export function accountsById(accounts) {
  const counts = new Map();
  for (const { name } of accounts) counts.set(name, (counts.get(name) ?? 0) + 1);

  return Object.fromEntries(accounts.map((account) => [
    account.id, { ...account, label: counts.get(account.name) > 1 ? `${account.name} (#${account.id})` : account.name },
  ]));
}
