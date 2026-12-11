import React, { useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import {
  feeMoney,
  inspectionDays,
  isInspectedPrice,
  isVerifiedNoticeOn,
  minPriceMoney,
  useInspectionMoneyText,
} from '../../../util/capeswapInspection';

import css from './InspectionNotice.module.css';

const PANEL_ID = 'capeswap-inspection-how';

const CheckIcon = () => (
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
);

const InspectStep = () => {
  const days = inspectionDays();
  if (!days) {
    return <FormattedMessage id="HeroDrop.inspection.stepInspectPlain" />;
  }
  return days.min === days.max ? (
    <FormattedMessage id="HeroDrop.inspection.stepInspectDays" values={{ days: days.min }} />
  ) : (
    <FormattedMessage
      id="HeroDrop.inspection.stepInspect"
      values={{ min: days.min, max: days.max }}
    />
  );
};

/**
 * CapeSwap trust rebuild (1-8), under the buy buttons: one line, "CapeSwap Verified: inspected
 * by our team before it ships to you. How it works", that opens the explanation just below it
 * (closed at first). Only on items priced at or above the threshold in configCapeSwapTrust.js
 * (inspection.minPrice).
 *
 * Display only, and switched off (verifiedNotice) until CapeSwap has an inspection service.
 * The fee is shown in the explanation and is never added to the total: checkout doesn't charge
 * it.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.price the listing's price (money)
 * @param {boolean} props.show false on the seller's own listing and on one that isn't live
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const InspectionNotice = props => {
  const { price, show, className } = props;
  const intl = useIntl();
  const moneyText = useInspectionMoneyText(intl);
  const [open, setOpen] = useState(false);

  if (!show || !isVerifiedNoticeOn() || !isInspectedPrice(price)) {
    return null;
  }
  const minPrice = moneyText(minPriceMoney(), { short: true });
  const fee = moneyText(feeMoney(), { short: true });

  return (
    <div className={classNames(css.root, className)} data-testid="capeswap-inspection-notice">
      <button
        type="button"
        className={css.toggle}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        onClick={() => setOpen(!open)}
      >
        <CheckIcon />
        <span className={css.line}>
          <FormattedMessage id="HeroDrop.inspection.line" />{' '}
          <span className={css.how}>
            <FormattedMessage id="HeroDrop.inspection.howItWorks" />
          </span>
        </span>
        <svg
          className={classNames(css.chevron, { [css.chevronOpen]: open })}
          width="12"
          height="12"
          viewBox="0 0 14 14"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M3 5l4 4 4-4" fill="none" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <div id={PANEL_ID} className={css.panel} hidden={!open}>
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.inspection.required" values={{ price: minPrice }} />
        </p>
        <ol
          className={css.steps}
          aria-label={intl.formatMessage({ id: 'HeroDrop.inspection.stepsLabel' })}
        >
          <li className={css.step}>
            <FormattedMessage id="HeroDrop.inspection.stepSeller" />
          </li>
          <li className={css.step}>
            <span className={css.arrow} aria-hidden="true">
              →
            </span>
            <InspectStep />
          </li>
          <li className={css.step}>
            <span className={css.arrow} aria-hidden="true">
              →
            </span>
            <FormattedMessage id="HeroDrop.inspection.stepBuyer" />
          </li>
        </ol>
        {fee ? (
          <p className={css.fee}>
            <FormattedMessage id="HeroDrop.inspection.fee" values={{ fee }} />
          </p>
        ) : null}
        <p className={css.fine}>
          <FormattedMessage id="HeroDrop.inspection.refund" />
        </p>
      </div>
    </div>
  );
};

export default InspectionNotice;
