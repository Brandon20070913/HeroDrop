import React from 'react';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { addBusinessDays, isCalendarDay } from '../../util/capeswapFirstsCore';
import { extraDaysOf } from '../../util/capeswapShipByCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Pick Your Arrival (12) on the order page, while the order waits to be shipped:
 * - the seller: "Buyer asked you to ship after Mon, Dec 21. Ship it by Thu, Dec 24."
 * - the buyer: "You asked the seller to ship after Mon, Dec 21. It ships by Thu, Dec 24."
 * The ship-by date is that day plus 3 business days (configFirsts.js shipBusinessDays), plus the
 * business day the seller added with "Need one more day?" (seller reliability, Build 2).
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.protectedData the order's protectedData (shipAfter)
 * @param {'customer'|'provider'} props.transactionRole
 * @param {Object?} props.metadata the order's metadata (capeswapShipBy)
 * @returns {JSX.Element|null}
 */
const ShipAfterNote = props => {
  const { protectedData, transactionRole, metadata } = props;
  const intl = useIntl();
  const isOn = useFirst('pickArrival');
  const shipAfter = protectedData?.shipAfter;
  if (!isOn || !isCalendarDay(shipAfter)) {
    return null;
  }
  const formatDay = day =>
    intl.formatDate(new Date(`${day}T12:00:00Z`), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  const values = {
    day: formatDay(shipAfter),
    shipBy: formatDay(
      addBusinessDays(shipAfter, configFirsts.shipBusinessDays + extraDaysOf(metadata))
    ),
  };
  return (
    <p className={css.shipAfterNote} role="note">
      <FormattedMessage
        id={
          transactionRole === 'provider'
            ? 'HeroDrop.firsts.shipAfter.sellerNote'
            : 'HeroDrop.firsts.shipAfter.buyerNote'
        }
        values={values}
      />
    </p>
  );
};

export default ShipAfterNote;
