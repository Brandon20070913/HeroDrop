import React from 'react';
import classNames from 'classnames';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { types as sdkTypes } from '../../util/sdkLoader';
import { useFirst } from '../../util/capeswapFirsts';
import { shippingSettings } from '../../util/capeswapShipping';
import { firstsDataOf } from '../../util/capeswapFirstsFields';
import { boxHeadsUp } from '../../util/capeswapFirstsCore';

import css from './CapeSwapFirsts.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap Delivery Heads-Up (9), on the listing page (shipping area) and at checkout:
 * "Arrives in a 28 lb box, 30 × 20 × 18 in (12.7 kg, 76 × 51 × 46 cm)." with the tags
 * "2-person lift" (40 lb or more, or a side of 36 in or more) and "Signature needed" (the
 * site's shipping rule: over $500). Hidden when the box size or weight is missing, when the
 * item isn't shipped, or while the feature is off.
 */

const BoxIcon = () => (
  <svg
    className={css.headsUpIcon}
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
    <path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z" />
    <path d="M3 7.5L12 12l9-4.5M12 12v9" />
  </svg>
);

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const DeliveryHeadsUp = props => {
  const { listing, className } = props;
  const intl = useIntl();
  const isOn = useFirst('deliveryHeadsUp');
  if (!isOn || !listing) {
    return null;
  }
  const { publicData = {}, price } = listing.attributes || {};
  if (publicData.shippingEnabled !== true) {
    return null;
  }
  const priceCents = price instanceof Money && price.currency === 'USD' ? price.amount : null;
  const info = boxHeadsUp(firstsDataOf(publicData).box, priceCents, {
    liftPounds: configFirsts.twoPersonLiftPounds,
    liftLongestInches: configFirsts.twoPersonLiftLongestInches,
    signatureOverCents: Math.round(shippingSettings.signatureAndInsuranceOverUSD * 100),
  });
  if (!info) {
    return null;
  }
  const n = value => intl.formatNumber(value, { maximumFractionDigits: 1 });
  const [length, width, height] = info.inches.map(n);
  const [lengthCm, widthCm, heightCm] = info.centimeters.map(n);
  const tags = [
    ...(info.twoPersonLift ? ['twoPersonLift'] : []),
    ...(info.signatureNeeded ? ['signatureNeeded'] : []),
  ];

  return (
    <div className={classNames(css.headsUp, className)}>
      <p className={css.headsUpLine}>
        <BoxIcon />
        <span>
          <FormattedMessage
            id="HeroDrop.firsts.headsUp.line"
            values={{
              weightLb: n(info.weightLb),
              weightKg: n(info.weightKg),
              length,
              width,
              height,
              lengthCm,
              widthCm,
              heightCm,
            }}
          />
        </span>
      </p>
      {tags.length > 0 ? (
        <ul className={css.headsUpTags}>
          {tags.map(tag => (
            <li key={tag} className={css.headsUpTag}>
              <FormattedMessage id={`HeroDrop.firsts.headsUp.${tag}`} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

export default DeliveryHeadsUp;
