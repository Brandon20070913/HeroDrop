import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { payoutDateOf } from '../../../util/capeswapPayoutDateCore';
import configCapeSwapPayouts from '../../../config/configCapeSwapPayouts';

import css from './TransactionPanel.module.css';

const dayLabelOf = (intl, day) => {
  const [y, m, d] = day.split('-').map(Number);
  return intl.formatDate(Date.UTC(y, m - 1, d), {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

const MESSAGE_IDS = {
  notShipped: 'HeroDrop.payoutDate.notShipped',
  shipped: 'HeroDrop.payoutDate.shipped',
  claim: 'HeroDrop.payoutDate.claim',
};

/**
 * CapeSwap payout date (fix #29): "You'll be paid about Dec 18." on the seller's page of every
 * paid sale, worked out from the current rules (util/capeswapPayoutDateCore.js), with how the
 * payout works. Drawn only once the page runs in the browser (it needs today's date).
 *
 * @component
 * @param {Object} props
 * @param {string} props.transactionRole 'customer' or 'provider'
 * @param {string?} props.lastTransition the order's last step
 * @param {Array<Object>?} props.transitions the order's steps
 * @returns {JSX.Element|null}
 */
const PayoutDate = props => {
  const { transactionRole, lastTransition, transitions } = props;
  const intl = useIntl();
  const [now, setNow] = useState(null);

  useEffect(() => {
    setNow(new Date());
  }, []);

  if (transactionRole !== 'provider' || now === null) {
    return null;
  }
  let timeZone;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch (e) {
    timeZone = undefined;
  }
  const state = payoutDateOf({ lastTransition, transitions, now, timeZone });
  if (state.status === 'none') {
    return null;
  }
  const { autoReceivedDays, bankBusinessDays } = configCapeSwapPayouts;
  const values = {
    date: state.paidAbout ? dayLabelOf(intl, state.paidAbout) : null,
    sentOn: state.sentOn ? dayLabelOf(intl, state.sentOn) : null,
  };
  const lineId =
    state.status === 'sent'
      ? state.paidAbout >= state.today
        ? 'HeroDrop.payoutDate.sent'
        : 'HeroDrop.payoutDate.sentEarlier'
      : MESSAGE_IDS[state.status];

  return (
    <section className={css.orderCard} aria-labelledby="payout-date-title">
      <h2 className={css.orderCardTitle} id="payout-date-title">
        <FormattedMessage id="HeroDrop.payoutDate.title" />
      </h2>
      <p className={css.orderCardBig}>
        <FormattedMessage id={lineId} values={values} />
      </p>
      {state.status !== 'claim' ? (
        <p className={css.orderCardText}>
          <FormattedMessage
            id="HeroDrop.payoutDate.how"
            values={{ days: autoReceivedDays, bankDays: bankBusinessDays }}
          />
        </p>
      ) : null}
    </section>
  );
};

export default PayoutDate;
