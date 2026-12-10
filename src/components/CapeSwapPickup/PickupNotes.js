import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { offersPickup, pickupAreaOf } from '../../util/capeswapPickup';

import css from './CapeSwapPickup.module.css';

/**
 * CapeSwap Local pickup with a handoff code (22 features, 9): the short notes a buyer reads
 * before paying. Each one says "Meet in a busy public place", and none shows the pickup
 * address: that is only shown on the order page once the order is paid.
 *
 * Nothing shows while the feature is switched off.
 */

const MapPin = () => (
  <svg
    className={css.pin}
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z" />
    <circle cx="12" cy="10.5" r="2.3" />
  </svg>
);

/**
 * On a listing page that offers pickup: "Local pickup in Austin, TX."
 *
 * @param {Object} props
 * @param {Object} props.listing
 * @param {string?} props.className
 */
export const PickupListingNote = ({ listing, className }) => {
  const isOn = useFeature22('localPickup');
  if (!isOn || !offersPickup(listing)) {
    return null;
  }
  const area = pickupAreaOf(listing);
  return (
    <p className={classNames(css.note, className)} data-testid="pickup-listing-note">
      <MapPin />
      <span>
        <strong>
          {area ? (
            <FormattedMessage id="HeroDrop.pickup.listing.titleArea" values={{ area }} />
          ) : (
            <FormattedMessage id="HeroDrop.pickup.listing.title" />
          )}
        </strong>{' '}
        <FormattedMessage id="HeroDrop.pickup.listing.text" />
      </span>
    </p>
  );
};

/**
 * Under the delivery choice of the order form, once pickup is picked.
 */
export const PickupChoiceNote = ({ className }) => {
  const isOn = useFeature22('localPickup');
  return isOn ? (
    <p className={classNames(css.smallNote, className)} data-testid="pickup-choice-note">
      <FormattedMessage id="HeroDrop.pickup.choice.note" />
    </p>
  ) : null;
};

/**
 * At checkout, in place of the template's pickup address. Shows its children (the template's
 * own box) while the feature is off.
 *
 * @param {Object} props
 * @param {string?} props.area the listing's public pickup area
 * @param {JSX.Element} props.children the template's own pickup box
 */
export const PickupCheckoutNote = ({ area, children }) => {
  const isOn = useFeature22('localPickup');
  if (!isOn) {
    return children || null;
  }
  return (
    <div className={css.checkout} data-testid="pickup-checkout-note">
      <h3 className={css.checkoutTitle}>
        <FormattedMessage id="HeroDrop.pickup.checkout.title" />
      </h3>
      {area ? (
        <p className={css.checkoutArea}>
          <FormattedMessage id="HeroDrop.pickup.checkout.area" values={{ area }} />
        </p>
      ) : null}
      <p className={css.checkoutText}>
        <FormattedMessage id="HeroDrop.pickup.checkout.text" />
      </p>
      <p className={css.safety}>
        <FormattedMessage id="HeroDrop.pickup.safety" />
      </p>
    </div>
  );
};
