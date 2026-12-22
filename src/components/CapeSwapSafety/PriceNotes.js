import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { types as sdkTypes } from '../../util/sdkLoader';
import { useFeature22, safetyFetch } from '../../util/capeswapFeatures22';
import { isFarBelowRetail } from '../../util/capeswapSafetyCore';
import { plainMoney } from '../../util/capeswapSafety';
import { sellerCapNoteOf, useProtection } from '../../util/capeswapProtection';
import configFeatures22 from '../../config/configFeatures22';

import css from './CapeSwapSafety.module.css';

const { Money } = sdkTypes;

const centsOf = money =>
  money instanceof Money && Number.isInteger(money.amount) ? money.amount : null;

/**
 * React hook, New seller limits (3): what applies to the signed-in seller, from the server.
 * null while it loads, while the feature is off, and for a seller with no limits.
 *
 * @returns {{ sales, salesNeeded, openListings, maxListings, maxPriceCents, warnWithin }|null}
 */
export const useSellerLimits = () => {
  const isOn = useFeature22('sellerLimits');
  const [limits, setLimits] = useState(null);
  useEffect(() => {
    if (!isOn) {
      return undefined;
    }
    let active = true;
    safetyFetch('/api/capeswap/safety/seller-limits').then(answer => {
      if (active && answer.ok && answer.limits?.limited) {
        setLimits(answer.limits);
      }
    });
    return () => {
      active = false;
    };
  }, [isOn]);
  return isOn ? limits : null;
};

/**
 * New seller limits (3): the kind note in the listing form. It tells a new seller the two
 * limits before they hit them, and turns yellow when this listing is over one.
 *
 * @component
 * @param {Object} props
 * @param {Object|null} props.limits from useSellerLimits
 * @param {Money?} props.price the price in the form
 * @param {string} props.currency the marketplace currency
 * @param {boolean} props.isLive true when this listing is already open for sale
 * @param {string?} props.className the form's own spacing
 * @returns {JSX.Element|null}
 */
export const SellerLimitsNote = props => {
  const { limits, price, currency, isLive = false, className } = props;
  const intl = useIntl();
  if (!limits) {
    return null;
  }
  const maxPrice = plainMoney(intl, new Money(limits.maxPriceCents, currency));
  const priceCents = centsOf(price);
  const overPrice = priceCents != null && priceCents > limits.maxPriceCents;
  // A listing that isn't live yet would be one more open listing
  const openAfter = (limits.openListings || 0) + (isLive ? 0 : 1);
  const overCount = openAfter > limits.maxListings;
  const nearCount = !overCount && limits.maxListings - openAfter < limits.warnWithin;
  const values = {
    maxListings: limits.maxListings,
    maxPrice,
    salesNeeded: limits.salesNeeded,
    sales: limits.sales,
    open: limits.openListings || 0,
  };
  const strong = overPrice || overCount;
  const classes = [css.priceNote, strong ? css.priceNoteStrong : null, className]
    .filter(Boolean)
    .join(' ');
  return (
    <p className={classes} role="status">
      <strong className={css.priceNoteTitle}>
        <FormattedMessage
          id={
            overPrice
              ? 'HeroDrop.safety.limits.overPrice'
              : overCount
              ? 'HeroDrop.safety.limits.overCount'
              : 'HeroDrop.safety.limits.title'
          }
          values={values}
        />
      </strong>
      <FormattedMessage id="HeroDrop.safety.limits.rule" values={values} />{' '}
      {overCount ? (
        <FormattedMessage id="HeroDrop.safety.limits.countFull" values={values} />
      ) : nearCount ? (
        <FormattedMessage id="HeroDrop.safety.limits.count" values={values} />
      ) : null}
    </p>
  );
};

/**
 * CapeSwap protection suite 4.2 (PROTECT_SELLER_CAPS): how many open orders a new seller can
 * have at once, and for how much. Yellow when this item alone costs more than that.
 *
 * @component
 * @param {Object} props
 * @param {Money?} props.price the price in the form
 * @param {string} props.currency the marketplace currency
 * @param {string?} props.className the form's own spacing
 * @returns {JSX.Element|null}
 */
export const SellerCapNote = props => {
  const { price, currency, className } = props;
  const intl = useIntl();
  const protection = useProtection();
  const currentUser = useSelector(state => state.user?.currentUser);
  const cap = sellerCapNoteOf(currentUser, protection, centsOf(price));
  if (!cap) {
    return null;
  }
  const values = {
    maxOrders: cap.maxOrders,
    maxPrice: plainMoney(intl, new Money(cap.maxCents, currency)),
    sales: cap.sales,
  };
  return (
    <p
      className={[css.priceNote, cap.over ? css.priceNoteStrong : null, className]
        .filter(Boolean)
        .join(' ')}
      role="status"
    >
      {cap.over ? (
        <strong className={css.priceNoteTitle}>
          <FormattedMessage id="CapeSwapProtection.sellerCap.sellNoteOver" values={values} />
        </strong>
      ) : null}
      <FormattedMessage id="CapeSwapProtection.sellerCap.sellNote" values={values} />
    </p>
  );
};

/**
 * Too-good-to-be-true check (4): "Typo? Retail was $400." under the price, when the price is
 * under 40% of the retail price the seller gave (Retail Check).
 *
 * @component
 * @param {Object} props
 * @param {Money?} props.price
 * @param {Money?} props.retailPrice
 * @param {string?} props.className the form's own spacing
 * @returns {JSX.Element|null}
 */
export const LowPriceNote = props => {
  const { price, retailPrice, className } = props;
  const intl = useIntl();
  const isOn = useFeature22('priceCheck');
  if (!isOn) {
    return null;
  }
  const low = isFarBelowRetail(
    centsOf(price),
    centsOf(retailPrice),
    configFeatures22.lowPricePercent
  );
  if (!low) {
    return null;
  }
  return (
    <p
      className={[css.priceNote, css.priceNoteStrong, className].filter(Boolean).join(' ')}
      role="status"
    >
      <strong className={css.priceNoteTitle}>
        <FormattedMessage
          id="HeroDrop.safety.lowPrice.typo"
          values={{ retail: plainMoney(intl, retailPrice) }}
        />
      </strong>
      <FormattedMessage id="HeroDrop.safety.lowPrice.review" />
    </p>
  );
};
