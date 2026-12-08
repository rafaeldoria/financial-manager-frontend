// Dates and "today" follow the business time zone until the user profile stores one (FR-004).
const businessTimeZone = 'America/Sao_Paulo';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const formatBrl = (amount) => brl.format(amount);

/** `2026-12-08` becomes `08/12/2026`. */
export function formatDate(date) {
  return date.split('-').reverse().join('/');
}

/** Today as `YYYY-MM-DD` in the business time zone. */
export function businessToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: businessTimeZone }).format(new Date());
}

/** The current month as `YYYY-MM` in the business time zone. */
export function businessMonth() {
  return businessToday().slice(0, 7);
}

/** `2026-12` becomes `December 2026` (or `Dec 2026` with the short style). */
export function formatMonth(month, style = 'long') {
  const [year, number] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { month: style, year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, number - 1, 1)));
}
