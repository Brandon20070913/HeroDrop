import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import * as core from '../../util/capeswapOffersCore';
import {
  canTakeOffers,
  formatCents,
  timeLeftOf,
  timeLeftText,
  useHoldUntil,
  useNow,
  useOffersOn,
} from '../../util/capeswapOffers';

import css from './CapeSwapOffers.module.css';

/**
 * CapeSwap offers (Build 6, OFFERS): the labels on the item page.
 *
 *   "Offers welcome"   the listing takes offers and a unit is in stock. Never an amount.
 *   "On hold"          the last unit is held for a buyer whose offer was accepted, with the
 *                      time it may be back. Known only in the browser (it depends on the time).
 *   The private price  for a buyer who hearted the item, when the seller sent one to Hearts.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {Object} props.listing the listing, loaded with its stock
 * @param {Object?} props.heartsPrice { priceInCents, until } for this buyer, from useHearts
 * @param {'all'|'welcome'|'notes'} [props.show='all'] the item page's buy box shows the
 *   "Offers welcome" label beside the Guarantee badge and the other two by the price
 * @returns {JSX.Element|null}
 */
export const OffersNote = props => {
  const { className, listing, heartsPrice = null, show = 'all' } = props;
  const intl = useIntl();
  const offersOn = useOffersOn();
  const heldUntil = useHoldUntil(listing);
  const hold = show === 'welcome' ? null : heldUntil;
  const now = useNow(30000, !!hold);
  if (!offersOn || !listing?.id) {
    return null;
  }
  const hasStock = (listing.currentStock?.attributes?.quantity || 0) > 0;
  const welcome = show !== 'notes' && canTakeOffers(listing) && hasStock;
  const privatePrice =
    show !== 'welcome' && hasStock && heartsPrice?.priceInCents ? heartsPrice : null;
  if (!hold && !welcome && !privatePrice) {
    return null;
  }
  const dateOf = iso =>
    intl.formatDate(new Date(iso), {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

  return (
    <div className={classNames(css.notes, className)}>
      {hold ? (
        <>
          <p className={classNames(css.chip, css.chipHold)}>
            <FormattedMessage id="HeroDrop.offers.onHold" />
          </p>
          <p className={css.noteText}>
            <FormattedMessage
              id="HeroDrop.offers.onHoldNote"
              values={{
                left: timeLeftText(
                  intl,
                  timeLeftOf(hold, now, core.clockLengthOf({ onHold: true }))
                ),
              }}
            />
          </p>
        </>
      ) : null}
      {welcome ? (
        <p className={css.chip}>
          <FormattedMessage id="HeroDrop.offers.welcome" />
        </p>
      ) : null}
      {privatePrice ? (
        <div className={css.heartsPrice} role="status">
          <p className={css.heartsPriceTitle}>
            <FormattedMessage
              id="HeroDrop.offers.hearts.forYou"
              values={{ price: formatCents(intl, privatePrice.priceInCents) }}
            />
          </p>
          <p className={css.noteText}>
            <FormattedMessage
              id="HeroDrop.offers.hearts.forYouNote"
              values={{ date: dateOf(privatePrice.until) }}
            />
          </p>
        </div>
      ) : null}
    </div>
  );
};

export default OffersNote;
