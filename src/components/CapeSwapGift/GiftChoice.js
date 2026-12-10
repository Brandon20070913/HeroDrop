import React from 'react';

import configFeatures22 from '../../config/configFeatures22';
import { FormattedMessage } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { findOffsite } from '../../util/capeswapDealBlockerCore';

import css from './CapeSwapGift.module.css';

const MAX = configFeatures22.giftMessageMax;

export const EMPTY_GIFT = { isGift: false, message: '' };

/**
 * Whether a gift message would be stopped for moving the deal off the site (a phone number,
 * an email, a link, a pay-outside word). The same rule as the chat's off-site deal blocker;
 * the server checks it again.
 *
 * @param {string} message
 * @param {boolean} dealBlockerOn
 * @returns {boolean}
 */
export const isGiftMessageBlocked = (message, dealBlockerOn) =>
  !!dealBlockerOn &&
  !!`${message || ''}`.trim() &&
  findOffsite(message, { allowedLinkHosts: configFeatures22.allowedLinkHosts }).blocked;

/**
 * CapeSwap Send as a gift (22 features, 10) at checkout: a "This is a gift" box and, once it is
 * ticked, a message of up to 250 characters.
 *
 * The seller then sees "GIFT: no prices in the box" with the message on their order page, and
 * can print a packing slip that shows the message and no prices.
 *
 * @component
 * @param {Object} props
 * @param {{ isGift: boolean, message: string }} props.value
 * @param {Function} props.onChange (value) => void
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.showError] the buyer pressed pay with a message that is not allowed
 * @returns {JSX.Element|null}
 */
const GiftChoice = props => {
  const { value, onChange, disabled = false, showError = false } = props;
  const isOn = useFeature22('giftOrders');
  const dealBlockerOn = useFeature22('dealBlocker');

  if (!isOn) {
    return null;
  }
  const { isGift, message } = value || EMPTY_GIFT;
  const count = Array.from(message || '').length;
  const blocked = isGift && isGiftMessageBlocked(message, dealBlockerOn);

  const onType = e => {
    // An emoji counts as one character, the way the server counts it
    const typed = Array.from(e.target.value)
      .slice(0, MAX)
      .join('');
    onChange({ isGift: true, message: typed });
  };

  return (
    <fieldset className={css.card} disabled={disabled}>
      <legend className={css.cardTitle}>
        <FormattedMessage id="HeroDrop.gift.checkout.legend" />
      </legend>
      <label className={css.choice}>
        <input
          type="checkbox"
          checked={isGift}
          onChange={e => onChange({ isGift: e.target.checked, message: message || '' })}
          aria-describedby="capeswap-gift-hint"
        />
        <span>
          <FormattedMessage id="HeroDrop.gift.checkout.box" />
        </span>
      </label>
      <p id="capeswap-gift-hint" className={css.hint}>
        <FormattedMessage id="HeroDrop.gift.checkout.hint" />
      </p>
      {isGift ? (
        <div className={css.messageField}>
          <label className={css.label} htmlFor="capeswap-gift-message">
            <FormattedMessage id="HeroDrop.gift.checkout.messageLabel" />
          </label>
          <textarea
            id="capeswap-gift-message"
            className={blocked ? `${css.message} ${css.messageError}` : css.message}
            rows={3}
            value={message || ''}
            onChange={onType}
            aria-describedby="capeswap-gift-count capeswap-gift-error"
            aria-invalid={blocked ? 'true' : undefined}
          />
          <p id="capeswap-gift-count" className={css.count}>
            <FormattedMessage id="HeroDrop.gift.checkout.count" values={{ count, max: MAX }} />
          </p>
          <p id="capeswap-gift-error" className={css.error} role={showError ? 'alert' : undefined}>
            {blocked ? <FormattedMessage id="HeroDrop.gift.checkout.offsite" /> : null}
          </p>
        </div>
      ) : null}
    </fieldset>
  );
};

export default GiftChoice;
