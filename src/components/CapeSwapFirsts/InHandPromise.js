import React, { useEffect, useState } from 'react';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { useBuyingClosed } from '../../util/capeswapLaunchMode';
import { shipByDate } from '../../util/capeswapFirstsCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap In-Hand Promise (8): near the Buy button, "In hand · ships by Thu, Dec 10": today
 * plus 3 business days (weekends and US federal holidays skipped), on the buyer's own clock
 * and time zone. When fewer than 6 hours are left before that date moves, a countdown shows:
 * "Order within 5 hrs 20 min to ship by Thu."
 *
 * The date needs the buyer's clock, so the page is drawn with an empty line of the same
 * height, which is filled in once the page runs in the browser (nothing moves).
 *
 * While buying is closed (LAUNCH_MODE=sellers_only) nobody can order, so it says only "In hand":
 * no date and no countdown. The buy box says how fast the seller ships (ArrivalEstimate).
 *
 * The seller of a listing the server closed for saying "preorder" sees why, on their own
 * listing.
 */

const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch (e) {
    return null;
  }
};

// "YYYY-MM-DD" as a date the formatter reads in UTC, so the day never shifts
const dayAsDate = day => new Date(`${day}T12:00:00Z`);

const TruckIcon = () => (
  <svg
    className={css.inHandIcon}
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M3 6h11v10H3zM14 9h4l3 3v4h-7" />
    <circle cx="7" cy="17.5" r="1.8" />
    <circle cx="17" cy="17.5" r="1.8" />
  </svg>
);

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @param {boolean} props.isOwnListing
 * @param {string?} props.timeZone the buyer's time zone; without it, the browser's own
 * @returns {JSX.Element|null}
 */
const InHandPromise = props => {
  const { listing, isOwnListing, timeZone } = props;
  const intl = useIntl();
  const isOn = useFirst('inHand');
  const buyingClosed = useBuyingClosed();
  const [now, setNow] = useState(null);

  useEffect(() => {
    if (!isOn) {
      return undefined;
    }
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30 * 1000);
    return () => clearInterval(timer);
  }, [isOn]);

  if (!isOn || !listing) {
    return null;
  }
  const { publicData = {}, metadata = {}, state } = listing.attributes || {};

  // The seller's own listing that the server closed for saying "preorder"
  const block = metadata?.inHandBlock;
  if (isOwnListing && block && typeof block === 'object') {
    return (
      <p className={css.inHandNotice} role="status">
        <FormattedMessage
          id="HeroDrop.firsts.inHand.closedNotice"
          values={{ words: `${block.words || ''}` }}
        />
      </p>
    );
  }

  const stock = listing.currentStock?.attributes?.quantity;
  const inStock = typeof stock !== 'number' || stock > 0;
  if (publicData?.inHand !== true || state !== 'published' || !inStock) {
    return null;
  }

  if (buyingClosed) {
    return (
      <div className={css.inHand}>
        <p className={css.inHandLine}>
          <TruckIcon />
          <span>
            <FormattedMessage id="HeroDrop.firsts.inHand.lineNoDate" />
          </span>
        </p>
      </div>
    );
  }

  if (!now) {
    // Drawn on the server: the same height, filled in by the browser
    return <div className={css.inHand} aria-hidden="true" />;
  }

  const { shipBy, minutesLeft } = shipByDate({
    now,
    timeZone: timeZone || browserTimeZone(),
    businessDays: configFirsts.shipBusinessDays,
    countdownHours: configFirsts.countdownHours,
  });
  const shipByDay = dayAsDate(shipBy);
  const date = intl.formatDate(shipByDay, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const weekday = intl.formatDate(shipByDay, { weekday: 'short', timeZone: 'UTC' });
  const hours = minutesLeft != null ? Math.floor(minutesLeft / 60) : 0;
  const minutes = minutesLeft != null ? minutesLeft % 60 : 0;

  return (
    <div className={css.inHand}>
      <p className={css.inHandLine}>
        <TruckIcon />
        <span>
          <FormattedMessage id="HeroDrop.firsts.inHand.line" values={{ date }} />
        </span>
      </p>
      {minutesLeft != null ? (
        <p className={css.inHandCountdown}>
          <FormattedMessage
            id="HeroDrop.firsts.inHand.countdown"
            values={{
              time: intl.formatMessage(
                {
                  id:
                    hours > 0
                      ? 'HeroDrop.firsts.inHand.countdownHours'
                      : 'HeroDrop.firsts.inHand.countdownMinutes',
                },
                { hours, minutes }
              ),
              weekday,
            }}
          />
        </p>
      ) : null}
    </div>
  );
};

export default InHandPromise;
