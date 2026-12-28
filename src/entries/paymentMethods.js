/** The payment methods of an expense, by API value. */
export const paymentMethods = { pix: 'Pix', debit_card: 'Debit card', credit_card: 'Credit card' };

/** What an expense says about how it is paid. Expenses recorded before the method existed have none. */
export const paymentMethodLabel = (entry) => paymentMethods[entry.payment_method] ?? 'Not informed';

/**
 * The payment fields of a submitted expense form as the API expects them. The card flag always goes with the
 * method and agrees with it; no method leaves an expense that has none as it is.
 */
export function paymentBody(data) {
  return {
    payment_method: data.payment_method || undefined,
    is_credit_card: data.payment_method === 'credit_card',
    purchase_date: data.purchase_date || undefined,
  };
}
