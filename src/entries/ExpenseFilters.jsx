import Button from '../components/Button.jsx';
import FormFeedback from '../components/FormFeedback.jsx';
import PageSizeSelect from '../components/PageSizeSelect.jsx';
import SelectField from '../components/SelectField.jsx';
import { link, panel } from '../components/styles.js';
import TextField from '../components/TextField.jsx';
import { categoryOptions } from '../finance/categories.js';
import { unfilteredQuery } from './expenseQuery.js';

const dateFields = [
  ['purchase_from', 'Purchase date from'],
  ['purchase_to', 'Purchase date to'],
  ['expected_from', 'Due date from'],
  ['expected_to', 'Due date to'],
];

/** A GET form: the filters live in the address, and applying them starts again on the first page. */
export default function ExpenseFilters({ path, filters, perPage, accounts, categories, errors }) {
  const error = (field) => errors?.[field]?.[0];

  return (
    <form method="get" action={path} aria-labelledby="expense-filters" className={`${panel} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
      <h2 id="expense-filters" className="text-section font-semibold sm:col-span-2 lg:col-span-4">Filters</h2>
      {errors && <div className="sm:col-span-2 lg:col-span-4"><FormFeedback error="Check the highlighted filters and try again." /></div>}
      <TextField label="Description" type="search" name="search" maxLength={100} defaultValue={filters.search} error={error('search')} />
      <SelectField label="Account" name="account_id" required={false} defaultValue={filters.account_id} error={error('account_id')}>
        <option value="">All accounts</option>
        {Object.values(accounts).map(({ id, label, status }) => <option key={id} value={id}>{status === 'archived' ? `${label} (archived)` : label}</option>)}
      </SelectField>
      <SelectField label="Category" name="category_id" required={false} defaultValue={filters.category_id} error={error('category_id')}>
        <option value="">All categories</option>
        {categoryOptions(Object.values(categories)).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </SelectField>
      <SelectField label="Status" name="status" required={false} defaultValue={filters.status} error={error('status')}>
        <option value="">All statuses</option>
        <option value="pending">Pending</option>
        <option value="paid">Paid</option>
      </SelectField>
      {dateFields.map(([name, label]) => (
        <TextField key={name} label={label} type="date" name={name} min="1000-01-01" max="9999-12-31" defaultValue={filters[name]} error={error(name)} />
      ))}
      <PageSizeSelect value={perPage} error={error('per_page')} />
      <div className="flex flex-wrap items-center gap-x-4 sm:col-span-2 lg:col-span-4">
        <Button type="submit">Apply filters</Button>
        <a className={link} href={`${path}${unfilteredQuery(perPage)}`}>Clear filters</a>
      </div>
    </form>
  );
}
