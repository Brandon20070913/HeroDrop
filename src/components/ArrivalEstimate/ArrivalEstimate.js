import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import shippingSettings from '../../config/configCapeSwapShipping';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { arrivalWindow } from '../../util/capeswapFirstsCore';
import { formatBuyingOpens, useBuyingClosed, useBuyingOpens } from '../../util/capeswapLaunchMode';

import css from './ArrivalEstimate.module.css';

// A "YYYY-MM-DD" day as a date at noon UTC, shown with timeZone 'UTC' so the day never moves
const dayAsDate = day => new Date(`${day}T12:00:00Z`);

const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch (e) {
    return null;
  }
};

/**
 * CapeSwap (fix #21 of the "50 fixes" job): "Arrives about Dec 15 to 18." From the ship-by date
 * (today, or the buyer's "Ship after" day, plus the seller's business days to ship), then the
 * business days in transit from config/configCapeSwapShipping.js. Labelled as an estimate. It
 * is for US addresses only: the listing says so, and the checkout shows it only for a US
 * address.
 *
 * The dates depend on the buyer's own day, so it is worked out in the browser. The server
 * draws an empty line of the same height.
 *
 * While buying is closed (LAUNCH_MODE=sellers_only) nobody can order, so there is no date to
 * give: it says "Ships within 3 business days of your order. Buying opens January 20." instead.
 * The day is the one every "Buying opens" message uses. The dates come back by themselves once
 * LAUNCH_MODE is "open".
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {number} props.shipDays business days the seller has to ship
 * @param {string?} props.shipAfterDay "YYYY-MM-DD", the buyer's "Ship after" day
 * @param {boolean?} props.atCheckout the address is known to be in the US: the label is "Estimate"
 * @returns {JSX.Element}
 */
const ArrivalEstimate = props => {
  const { className, shipDays, shipAfterDay = null, atCheckout = false } = props;
  const intl = useIntl();
  const buyingClosed = useBuyingClosed();
  const buyingOpens = useBuyingOpens();
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(new Date());
  }, []);

  const classes = classNames(css.root, className);
  if (buyingClosed) {
    const date = formatBuyingOpens(intl, buyingOpens);
    return (
      <p className={classes} data-testid="capeswap-ships-within">
        <FormattedMessage
          id={date ? 'HeroDrop.arrival.closed' : 'HeroDrop.arrival.closedNoDate'}
          values={{ days: shipDays, date }}
        />
      </p>
    );
  }
  if (!now) {
    return <p className={classes} aria-hidden="true" />;
  }

  const { min, max } = shippingSettings.domesticTransitDays;
  const { from, to } = arrivalWindow({
    now,
    timeZone: browserTimeZone(),
    shipDays,
    minTransitDays: min,
    maxTransitDays: max,
    shipAfterDay,
  });
  const fromDate = dayAsDate(from);
  const toDate = dayAsDate(to);
  const show = options => date => intl.formatDate(date, { ...options, timeZone: 'UTC' });
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);

  return (
    <p className={classes}>
      <span className={css.line}>
        {sameMonth ? (
          <FormattedMessage
            id="HeroDrop.arrival.sameMonth"
            values={{
              month: show({ month: 'short' })(fromDate),
              from: show({ day: 'numeric' })(fromDate),
              to: show({ day: 'numeric' })(toDate),
            }}
          />
        ) : (
          <FormattedMessage
            id="HeroDrop.arrival.range"
            values={{
              from: show({ month: 'short', day: 'numeric' })(fromDate),
              to: show({ month: 'short', day: 'numeric' })(toDate),
            }}
          />
        )}
      </span>{' '}
      <span className={css.label}>
        <FormattedMessage
          id={atCheckout ? 'HeroDrop.arrival.estimate' : 'HeroDrop.arrival.estimateUs'}
        />
      </span>
    </p>
  );
};

export default ArrivalEstimate;
