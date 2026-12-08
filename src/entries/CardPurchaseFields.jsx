import { useState } from 'react';
import CheckboxField from '../components/CheckboxField.jsx';
import TextField from '../components/TextField.jsx';

/** The credit-card flag and its required purchase date. Read them with `cardPurchaseBody`. */
export default function CardPurchaseFields({ entry, errors }) {
  const [card, setCard] = useState(entry?.is_credit_card ?? false);

  return (
    <>
      <CheckboxField label="Credit card purchase" name="is_credit_card" checked={card} onChange={(event) => setCard(event.target.checked)}
        hint="The expected date still decides when it counts in Cash Flow." />
      <TextField label="Purchase date" name="purchase_date" type="date" defaultValue={entry?.purchase_date ?? ''} required={card} error={errors?.purchase_date?.[0]} />
    </>
  );
}
