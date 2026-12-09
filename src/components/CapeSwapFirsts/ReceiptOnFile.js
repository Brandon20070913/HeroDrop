import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { receiptShownOf, receiptStatusOf } from '../../util/capeswapProofCore';

import css from './CapeSwapFirsts.module.css';

// A receipt: a sheet with a torn bottom and two lines (24 by 24, the line in the text color)
const ReceiptIcon = () => (
  <svg
    className={css.careIcon}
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
    <path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z" />
    <path d="M9 8h6M9 12h6" />
  </svg>
);

/**
 * CapeSwap Receipt on File (7).
 *
 * On the listing page, once the CapeSwap team approved the seller's receipt:
 *   "First owner · receipt on file"
 *   "Bought at Sideshow, Mar 2021"
 * Nothing shows before that or after a reject. Buyers never see the receipt itself.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @returns {JSX.Element|null}
 */
const ReceiptOnFile = props => {
  const { listing } = props;
  const intl = useIntl();
  const isOn = useFirst('receiptOnFile');
  const shown = isOn ? receiptShownOf(listing?.attributes?.metadata) : null;
  if (!shown) {
    return null;
  }
  const month = intl.formatDate(Date.UTC(shown.year, shown.month - 1, 15), {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (
    <div className={css.receipt}>
      <p className={css.receiptTitle}>
        <ReceiptIcon />
        <FormattedMessage id="HeroDrop.firsts.receipt.badge" />
      </p>
      <p className={css.receiptBought}>
        <FormattedMessage
          id="HeroDrop.firsts.receipt.bought"
          values={{ store: shown.store, month }}
        />
      </p>
    </div>
  );
};

const SELLER_WORDS = {
  pending: 'HeroDrop.firsts.receipt.sellerPending',
  rejected: 'HeroDrop.firsts.receipt.sellerRejected',
};

/**
 * On the seller's listings page: "Receipt waiting for review", or after a reject "We couldn't
 * confirm this receipt."
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @returns {JSX.Element|null}
 */
export const ReceiptSellerStatus = props => {
  const { listing } = props;
  const isOn = useFirst('receiptOnFile');
  const status = isOn ? receiptStatusOf(listing?.attributes?.metadata) : null;
  if (!SELLER_WORDS[status]) {
    return null;
  }
  return (
    <p className={css.receiptSeller}>
      <FormattedMessage id={SELLER_WORDS[status]} />
    </p>
  );
};

export default ReceiptOnFile;
