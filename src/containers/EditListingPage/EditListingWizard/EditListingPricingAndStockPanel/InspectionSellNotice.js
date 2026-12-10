import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import {
  isInspectedPrice,
  isVerifiedSellNoticeOn,
  minPriceMoney,
  useInspectionMoneyText,
} from '../../../../util/capeswapInspection';

import css from './InspectionSellNotice.module.css';

/**
 * CapeSwap trust rebuild (4-5), under the price on the sell form: "This item ships through
 * CapeSwap Verified", shown while the price typed is at or above the threshold in
 * configCapeSwapTrust.js (inspection.minPrice), gone when it drops below. The same threshold as
 * the listing page's notice (1-8).
 *
 * Display only, and switched off (verifiedSellNotice) until CapeSwap has an inspection service.
 * The buyer pays the inspection fee, so "You receive" doesn't change.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.price the price typed (money)
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const InspectionSellNotice = props => {
  const { price, className } = props;
  const intl = useIntl();
  const moneyText = useInspectionMoneyText(intl);
  if (!isVerifiedSellNoticeOn()) {
    return null;
  }
  const show = isInspectedPrice(price);
  // Always there while the switch is on, so a screen reader hears the box come and go
  return (
    <div className={classNames(css.root, className)} aria-live="polite">
      {show ? (
        <div className={css.box} data-testid="capeswap-inspection-sell-notice">
          <p className={css.title}>
            <svg
              className={css.check}
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <polyline points="5,12.5 10,17.5 19,7" />
            </svg>
            <FormattedMessage id="HeroDrop.inspection.sellTitle" />
          </p>
          <p className={css.text}>
            <FormattedMessage
              id="HeroDrop.inspection.sellBody"
              values={{ price: moneyText(minPriceMoney(), { short: true }) }}
            />
          </p>
        </div>
      ) : null}
    </div>
  );
};

export default InspectionSellNotice;
