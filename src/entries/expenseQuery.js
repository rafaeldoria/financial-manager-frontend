import { defaultPageSize } from '../components/pageSize.js';

const statuses = ['pending', 'paid'];
const isId = (value) => /^[1-9]\d{0,18}$/.test(value);
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** How each filter of `GET /api/expenses` is accepted from the address. */
const filterRules = {
  search: (value) => value.trim().slice(0, 100),
  account_id: (value) => (isId(value) ? value : ''),
  category_id: (value) => (isId(value) ? value : ''),
  status: (value) => (statuses.includes(value) ? value : ''),
  purchase_from: (value) => (isDate(value) ? value : ''),
  purchase_to: (value) => (isDate(value) ? value : ''),
  expected_from: (value) => (isDate(value) ? value : ''),
  expected_to: (value) => (isDate(value) ? value : ''),
};

/** The filters in use. An empty or unreadable parameter is no filter. */
export function readExpenseFilters(params) {
  return Object.fromEntries(Object.entries(filterRules)
    .map(([key, accept]) => [key, accept(params.get(key) ?? '')])
    .filter(([, value]) => value));
}

/** The page asked for in the address, or the first one when it is not a page the API accepts. */
export function readPage(params) {
  const value = params.get('page') ?? '';
  return /^[1-9]\d{0,7}$/.test(value) ? value : '1';
}

export function expenseQuery(filters, perPage, page) {
  return new URLSearchParams({ ...filters, per_page: perPage, page }).toString();
}

/** Where "Clear filters" leads. The page size is not a filter, so it stays. */
export const unfilteredQuery = (perPage) => (perPage === defaultPageSize ? '' : `?per_page=${perPage}`);
