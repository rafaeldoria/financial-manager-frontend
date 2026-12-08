import { formatBrl } from '../finance/format.js';

/** Lists the account balances a change would leave negative, for the user to confirm. */
export default function NegativeBalances({ intro, balances, accounts }) {
  return (
    <>
      <p>{intro}</p>
      <ul className="mt-2 grid gap-1">
        {Object.entries(balances).map(([id, balance]) => (
          <li key={id} className="wrap-anywhere">{accounts[id]?.label} <strong className="tabular-nums text-warning">{formatBrl(balance)}</strong></li>
        ))}
      </ul>
    </>
  );
}
