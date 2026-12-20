import React from 'react';

import { FormattedMessage } from '../../util/reactIntl';

import css from './CapeSwapSealed.module.css';

// The checkbox's id: the checkout sends the buyer here when it is not ticked
export const SEALED_ACK_ID = 'capeswap-sealed-ack';

/**
 * CapeSwap sealed item protection, Fix 1: on a factory sealed item, the checkout says what is
 * covered and asks for the unboxing video promise. Nothing is paid until it is ticked; the
 * server checks it again and saves it on the order with the time.
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.checked
 * @param {Function} props.onChange (checked: boolean) => void
 * @param {boolean} props.disabled
 * @param {boolean} props.showError the buyer pressed pay without ticking it
 * @returns {JSX.Element}
 */
const SealedCheckoutBox = props => {
  const { checked, onChange, disabled = false, showError = false } = props;
  return (
    <section className={css.checkoutBox}>
      <p className={css.title}>
        <FormattedMessage id="CapeSwapSealed.notice" />
      </p>
      <label className={css.checkLine} htmlFor={SEALED_ACK_ID}>
        <input
          id={SEALED_ACK_ID}
          className={css.checkInput}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          required
          aria-invalid={showError && !checked ? 'true' : undefined}
          onChange={e => onChange(e.target.checked)}
        />
        <span>
          <FormattedMessage id="CapeSwapSealed.checkout.checkbox" />
        </span>
      </label>
      {showError && !checked ? (
        <p className={css.label} role="alert">
          <FormattedMessage id="CapeSwapSealed.checkout.ackMissing" />
        </p>
      ) : null}
    </section>
  );
};

export default SealedCheckoutBox;
