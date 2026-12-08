import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoney } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import {
  getListPriceForTakeHome,
  getMoneyPercents,
  getSellerBreakdown,
} from '../../../../util/capeswapMoney';

import css from './EditListingPricingAndStockForm.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap money on the sell form's price step:
 * - a live breakdown of the price the seller typed: what buyers pay, CapeSwap's fee and what
 *   the seller gets (shipping is added on top and all goes to the seller);
 * - "Want to take home a set amount?": the seller types what they want to get, the box shows
 *   the price to list at, and "Use this price" puts it in the price field.
 *
 * The numbers come from config/configMoney.js, with the same math the server uses. This only
 * SHOWS sums: what is charged is worked out by the server when an item sells.
 */

/**
 * An amount the seller typed, in whole cents: "94.50", "$94.50" and "1,094.5" all work.
 *
 * @param {string} text what the seller typed
 * @returns {number|null} cents, or null when it is not an amount above zero
 */
export const parseDollarsToCents = text => {
  const clean = (text || '').replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) {
    return null;
  }
  const [whole, part = ''] = clean.split('.');
  const cents = Number(whole) * 100 + Number(`${part}00`.slice(0, 2));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
};

/**
 * The live breakdown under the price field. Nothing shows until there is a price.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.price the price in the form (Money), or nothing yet
 * @returns {JSX.Element|null}
 */
export const SellPriceBreakdown = props => {
  const intl = useIntl();
  const { price } = props;
  if (!(price instanceof Money) || !(price.amount > 0)) {
    return null;
  }
  const { currency } = price;
  const money = cents => formatMoney(intl, new Money(cents, currency));
  const { buyerPaysInCents, feeInCents, sellerGetsInCents } = getSellerBreakdown(price.amount);
  const percent = getMoneyPercents().sellerFee;

  return (
    <dl className={css.moneyRows} data-testid="capeswap-sell-breakdown">
      <div className={css.moneyRow}>
        <dt>
          <FormattedMessage id="HeroDrop.sell.money.buyersPay" />
        </dt>
        <dd>
          <FormattedMessage
            id="HeroDrop.sell.money.plusShipping"
            values={{ amount: money(buyerPaysInCents) }}
          />
        </dd>
      </div>
      <div className={css.moneyRow}>
        <dt>
          <FormattedMessage id="HeroDrop.sell.money.fee" values={{ percent }} />
        </dt>
        <dd>−{money(feeInCents)}</dd>
      </div>
      <div className={css.moneyRowTotal}>
        <dt>
          <FormattedMessage id="HeroDrop.sell.money.youGet" />
        </dt>
        <dd>
          <FormattedMessage
            id="HeroDrop.sell.money.plusShipping"
            values={{ amount: money(sellerGetsInCents) }}
          />
        </dd>
      </div>
    </dl>
  );
};

/**
 * "Want to take home a set amount?" with its own box, the price to list at, and
 * "Use this price".
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId the form's id, for the box's id
 * @param {string} props.currency the marketplace currency, for example 'USD'
 * @param {Function} props.onUsePrice called with the price (Money) when "Use this price" is pressed
 * @returns {JSX.Element}
 */
export const TakeHomeBox = props => {
  const intl = useIntl();
  const { formId, currency, onUsePrice } = props;
  const [text, setText] = useState('');
  const inputId = `${formId}.capeswapTakeHome`;
  const hintId = `${inputId}.hint`;

  const takeHomeInCents = parseDollarsToCents(text);
  const listPriceInCents =
    takeHomeInCents === null ? null : getListPriceForTakeHome(takeHomeInCents);
  const hasText = text.trim() !== '';
  const money = cents => formatMoney(intl, new Money(cents, currency));

  return (
    <div className={css.takeHome}>
      <label htmlFor={inputId} className={css.takeHomeLabel}>
        <FormattedMessage id="HeroDrop.sell.money.takeHome.label" />
      </label>
      <p id={hintId} className={css.takeHomeHint}>
        <FormattedMessage id="HeroDrop.sell.money.takeHome.hint" />
      </p>
      <input
        id={inputId}
        className={css.takeHomeInput}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={intl.formatMessage({ id: 'HeroDrop.sell.money.takeHome.placeholder' })}
        aria-describedby={hintId}
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          // Enter here must not save the whole form
          if (e.key === 'Enter') {
            e.preventDefault();
          }
        }}
      />
      {hasText && listPriceInCents === null ? (
        <p className={css.takeHomeError} role="alert">
          <FormattedMessage id="HeroDrop.sell.money.takeHome.invalid" />
        </p>
      ) : null}
      {listPriceInCents !== null ? (
        <div className={css.takeHomeResult}>
          <p className={css.takeHomeResultText} aria-live="polite">
            <FormattedMessage
              id="HeroDrop.sell.money.takeHome.result"
              values={{
                price: <strong>{money(listPriceInCents)}</strong>,
                amount: money(takeHomeInCents),
              }}
            />
          </p>
          <button
            type="button"
            className={css.useThisPrice}
            onClick={() => onUsePrice(new Money(listPriceInCents, currency))}
          >
            <FormattedMessage id="HeroDrop.sell.money.takeHome.use" />
          </button>
        </div>
      ) : null}
    </div>
  );
};
