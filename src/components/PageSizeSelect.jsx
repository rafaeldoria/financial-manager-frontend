import { pageSizes } from './pageSize.js';
import SelectField from './SelectField.jsx';

/** The `per_page` control of a list's GET form. */
export default function PageSizeSelect({ value, error }) {
  return (
    <SelectField label="Items per page" name="per_page" required={false} defaultValue={value} error={error}>
      {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
    </SelectField>
  );
}
