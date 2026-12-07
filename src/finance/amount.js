export function toApiAmount(value) {
  const amount = value.trim();
  const parts = /^(-?)([0-9]+)(?:[,.]([0-9]{1,2}))?$/.exec(amount);
  if (!parts) return amount;

  const [, sign, whole, fraction = ''] = parts;
  return `${sign}${whole.replace(/^0+(?=[0-9])/, '')}.${fraction.padEnd(2, '0')}`;
}
