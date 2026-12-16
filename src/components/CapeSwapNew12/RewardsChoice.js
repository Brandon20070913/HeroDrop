import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';

// The same card as the checkout's protector choice (no new style file)
import css from '../CapeSwapFirsts/CapeSwapFirsts.module.css';

const { Money } = sdkTypes;

const usd = (intl, cents) => formatMoney(intl, new Money(cents, 'USD'));

/**
 * CapeSwap new 12, feature 12: "Use my rewards ($12.40)" at checkout.
 *
 * Ticking it asks the server for the price again with the rewards: the server reads the
 * member's balance itself and takes off what the order allows (never more than CapeSwap's fee
 * on it). Under the box: what the price on the page takes off, "$3.10 off this order.", or that
 * nothing can be taken off this one. The order breakdown shows the line.
 *
 * @component
 * @param {Object} props
 * @param {string} props.id
 * @param {number} props.balanceCents the member's balance (from the server)
 * @param {number} props.usedCents what the price on the page takes off (its rewards line)
 * @param {boolean} props.checked the price on the page uses the rewards
 * @param {boolean} props.wanted the buyer asked for them last
 * @param {Function} props.onChange (checked) => void
 * @param {boolean} [props.busy] the new price is on its way
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.locked] the order was already requested: its price can't change
 * @returns {JSX.Element}
 */
const RewardsChoice = props => {
  const {
    id,
    balanceCents,
    usedCents,
    checked,
    wanted,
    onChange,
    busy = false,
    disabled = false,
    locked = false,
  } = props;
  const intl = useIntl();
  const shownAmount = locked ? usedCents : balanceCents;
  const nothingOff = wanted && !busy && !locked && checked === false && usedCents === 0;

  return (
    <div className={css.checkoutCard} aria-busy={busy} data-testid="capeswap-rewards-choice">
      <label className={css.checkoutChoice} htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled || locked}
          onChange={e => onChange(e.target.checked)}
        />
        <span>
          <FormattedMessage
            id="HeroDrop.new12.rewards.use"
            values={{ amount: <span translate="no">{usd(intl, shownAmount)}</span> }}
          />
        </span>
      </label>
      {checked && usedCents > 0 && !busy ? (
        <p className={css.checkoutHint} role="status">
          <FormattedMessage
            id={
              !locked && usedCents < balanceCents
                ? 'HeroDrop.new12.rewards.offPart'
                : 'HeroDrop.new12.rewards.off'
            }
            values={{ amount: <span translate="no">{usd(intl, usedCents)}</span> }}
          />
        </p>
      ) : null}
      {nothingOff ? (
        <p className={css.checkoutHint} role="status">
          <FormattedMessage id="HeroDrop.new12.rewards.notOnThisOrder" />
        </p>
      ) : null}
    </div>
  );
};

export default RewardsChoice;
