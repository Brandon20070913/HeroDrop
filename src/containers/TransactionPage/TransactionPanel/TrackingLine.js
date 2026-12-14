import React from 'react';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { CARRIERS } from '../../../util/capeswapTracking';

import css from './TransactionPanel.module.css';

/**
 * CapeSwap launch basics, Build 5: "Tracking: USPS 9400 1000 …" on the order page, from the
 * number the seller saved when they marked the order shipped. The number links to the
 * carrier's own tracking page when CapeSwap knows it.
 *
 * @component
 * @param {Object} props
 * @param {{ carrier: string, number: string }?} props.tracking from trackingOf()
 * @returns {JSX.Element|null}
 */
const TrackingLine = ({ tracking }) => {
  const intl = useIntl();
  if (!tracking) {
    return null;
  }
  const known = CARRIERS[tracking.carrier] || null;
  const carrierName = known
    ? known.name
    : intl.formatMessage({ id: `HeroDrop.launch.tracking.carrier.${tracking.carrier}` });
  const number = known ? (
    <a
      className={css.orderCardLink}
      href={known.url(tracking.number)}
      target="_blank"
      rel="noopener noreferrer"
    >
      {tracking.number}
    </a>
  ) : (
    tracking.number
  );
  return (
    <p className={css.orderCardText}>
      <FormattedMessage
        id="HeroDrop.launch.tracking.line"
        values={{ carrier: carrierName, number }}
      />
    </p>
  );
};

export default TrackingLine;
