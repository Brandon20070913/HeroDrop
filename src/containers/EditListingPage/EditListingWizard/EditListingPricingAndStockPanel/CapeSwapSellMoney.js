import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoney } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { apiBaseUrl } from '../../../../util/api';
import trust from '../../../../config/configCapeSwapTrust';
import moneySettings from '../../../../config/configMoney';
import { useOwnSellerFee } from '../../../../util/capeswapDeals';
import { getListPriceForTakeHome, getSellerBreakdown } from '../../../../util/capeswapMoney';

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
  // User friction Q5: the seller's own fee, so an invite reward's 5% shows as 5%
  const ownFee = useOwnSellerFee();
  if (!(price instanceof Money) || !(price.amount > 0)) {
    return null;
  }
  const { currency } = price;
  const money = cents => formatMoney(intl, new Money(cents, currency));
  const percent = ownFee.percent;
  const { buyerPaysInCents, feeInCents, sellerGetsInCents } = getSellerBreakdown(price.amount, {
    ...moneySettings,
    sellerFeePercent: percent,
  });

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

// CapeSwap trust rebuild (4-4)
export const isPayoutPreviewOn = () => trust.switches?.payoutPreview === true;

// How long to wait after the last key press before asking the server
const PAYOUT_WAIT_MS = 400;

/**
 * What the seller receives at a price, from the server (GET /api/capeswap/payout-preview).
 *
 * @param {string?} listingId the seller's own listing
 * @param {number?} priceInCents the price being typed
 * @param {string?} currency
 * @returns {{status: string, answer: Object|null}} status: idle, loading, done or error
 */
const usePayoutPreview = (listingId, priceInCents, currency) => {
  const [state, setState] = useState({ status: 'idle', answer: null });
  useEffect(() => {
    const canAsk =
      !!listingId &&
      priceInCents > 0 &&
      typeof window !== 'undefined' &&
      typeof window.fetch === 'function';
    if (!canAsk) {
      setState({ status: 'idle', answer: null });
      return undefined;
    }
    let active = true;
    setState({ status: 'loading', answer: null });
    const query = [
      `listingId=${encodeURIComponent(listingId)}`,
      `price=${priceInCents}`,
      `currency=${encodeURIComponent(currency || '')}`,
    ].join('&');
    const timer = window.setTimeout(() => {
      window
        .fetch(`${apiBaseUrl()}/api/capeswap/payout-preview?${query}`, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        })
        .then(res => (res.ok ? res.json() : null))
        .catch(() => null)
        .then(data => {
          if (active) {
            setState(
              data?.ok && data.itemInCents === priceInCents
                ? { status: 'done', answer: data }
                : { status: 'error', answer: null }
            );
          }
        });
    }, PAYOUT_WAIT_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [listingId, priceInCents, currency]);
  return state;
};

/**
 * CapeSwap trust rebuild (4-4): under the price field, "You receive $481.00" and
 * "$500.00 item − $25.00 CapeSwap fee (5%) + $6.00 shipping".
 *
 * The server works it out with the same price code as checkout: Console's seller fee, the
 * seller's own fee (invite reward) and the listing's saved shipping. Before the delivery is set,
 * a note says shipping is added on top. Nothing shows until there is a price.
 *
 * @component
 * @param {Object} props
 * @param {string} props.listingId the seller's own listing
 * @param {Object?} props.price the price in the form (Money)
 * @returns {JSX.Element|null}
 */
export const PayoutPreview = props => {
  const intl = useIntl();
  const { listingId, price } = props;
  const hasPrice = price instanceof Money && price.amount > 0;
  const { status, answer } = usePayoutPreview(
    listingId,
    hasPrice ? price.amount : null,
    hasPrice ? price.currency : null
  );
  if (!hasPrice) {
    return null;
  }
  const money = cents => formatMoney(intl, new Money(cents, answer?.currency || price.currency));

  if (status !== 'done' || !answer) {
    return (
      <p className={css.payoutWorking} aria-live="polite" data-testid="capeswap-payout">
        <FormattedMessage
          id={status === 'error' ? 'HeroDrop.payout.error' : 'HeroDrop.payout.working'}
        />
      </p>
    );
  }

  const fee =
    answer.feeInCents === 0
      ? intl.formatMessage({ id: 'HeroDrop.payout.noFee' }, { item: money(answer.itemInCents) })
      : intl.formatMessage(
          {
            id:
              typeof answer.feePercent === 'number'
                ? 'HeroDrop.payout.detail'
                : 'HeroDrop.payout.detailNoPercent',
          },
          {
            item: money(answer.itemInCents),
            fee: money(answer.feeInCents),
            percent: answer.feePercent,
          }
        );
  const shipping =
    answer.shippingInCents > 0
      ? ` ${intl.formatMessage(
          { id: 'HeroDrop.payout.plusShipping' },
          { shipping: money(answer.shippingInCents) }
        )}`
      : '';

  return (
    <div className={css.payoutPreview} aria-live="polite" data-testid="capeswap-payout">
      <p className={css.payoutTotal}>
        <FormattedMessage
          id="HeroDrop.payout.youReceive"
          values={{ amount: <strong>{money(answer.payoutInCents)}</strong> }}
        />
      </p>
      {answer.addsUp ? <p className={css.payoutDetail}>{`${fee}${shipping}`}</p> : null}
      {answer.deliveryMethod ? null : (
        <p className={css.payoutDetail}>
          <FormattedMessage id="HeroDrop.payout.shippingLater" />
        </p>
      )}
    </div>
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
