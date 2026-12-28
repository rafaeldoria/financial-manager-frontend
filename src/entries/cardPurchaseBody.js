/** The card fields of an installment purchase form as the API expects them. */
export function cardPurchaseBody(data) {
  const card = data.is_credit_card === 'on';
  return { is_credit_card: card, purchase_date: data.purchase_date || undefined };
}
