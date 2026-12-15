import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { payoutDateOf } from '../../../util/capeswapPayoutDateCore';
import {
  isNewFlowOrder,
  payoutAfterDeliveryOf,
  trackingOf,
} from '../../../util/capeswapPayoutAfterDeliveryCore';
import { usePayoutFromVersion } from '../../../util/capeswapLaunchBasics';
import configCapeSwapPayouts from '../../../config/configCapeSwapPayouts';
import configPayoutAfterDelivery from '../../../config/configPayoutAfterDelivery';
import configCapeSwapShipping from '../../../config/configCapeSwapShipping';
import TrackingLine from './TrackingLine';

import css from './TransactionPanel.module.css';

const dayLabelOf = (intl, day) => {
  const [y, m, d] = day.split('-').map(Number);
  return intl.formatDate(Date.UTC(y, m - 1, d), {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

// User friction Q7: the lines give the day the payout is sent, and the "how" line says the
// money "usually reaches your bank within a few business days, and can take up to 10". New text
// keys, so Console's texts don't hide the new wording.
const MESSAGE_IDS = {
  notShipped: 'HeroDrop.payout.notShipped',
  shipped: 'HeroDrop.payout.shipped',
  sent: 'HeroDrop.payout.sent',
  claim: 'HeroDrop.payoutDate.claim',
};

// Launch basics, Build 5: the lines for an order on the new rules, before the payout is sent
const AFTER_DELIVERY_IDS = {
  notShipped: { line: 'HeroDrop.payout.notShipped', how: 'HeroDrop.payout.afterDeliveryHow' },
  onItsWay: { line: 'HeroDrop.payout.sentAbout', how: 'HeroDrop.payout.afterDeliveryHow' },
  noTracking: { line: 'HeroDrop.payout.shipped', how: 'HeroDrop.payout.noTrackingHow' },
  delivered: { line: 'HeroDrop.payout.sentOn', how: 'HeroDrop.payout.deliveredHow' },
};

/**
 * CapeSwap payout date (fix #29): "Your payout is sent about Dec 18." on the seller's page of
 * every paid sale, worked out from the current rules (util/capeswapPayoutDateCore.js), with how
 * the payout works. Drawn only once the page runs in the browser (it needs today's date).
 *
 * @component
 * @param {Object} props
 * @param {string} props.transactionRole 'customer' or 'provider'
 * @param {string?} props.lastTransition the order's last step
 * @param {Array<Object>?} props.transitions the order's steps
 * @param {string?} props.processName the order's process (Build 5)
 * @param {number?} props.processVersion the order's process version (Build 5)
 * @param {Object?} props.metadata the order's metadata: the tracking (Build 5)
 * @returns {JSX.Element|null}
 */
const PayoutDate = props => {
  const {
    transactionRole,
    lastTransition,
    transitions,
    processName,
    processVersion,
    metadata,
  } = props;
  const intl = useIntl();
  const [now, setNow] = useState(null);
  // Launch basics, Build 5: null unless it is on
  const fromVersion = usePayoutFromVersion();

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
  const afterDelivery =
    isNewFlowOrder({ processName, processVersion }, fromVersion) &&
    payoutAfterDeliveryOf({ lastTransition, transitions, metadata, now, timeZone });
  if (afterDelivery) {
    return <PayoutAfterDelivery intl={intl} state={afterDelivery} metadata={metadata} />;
  }
  const state = payoutDateOf({ lastTransition, transitions, now, timeZone });
  if (state.status === 'none') {
    return null;
  }
  const { autoReceivedDays, bankBusinessDaysUpTo } = configCapeSwapPayouts;
  const values = {
    date: state.sentAbout ? dayLabelOf(intl, state.sentAbout) : null,
    sentOn: state.sentOn ? dayLabelOf(intl, state.sentOn) : null,
  };
  const lineId = MESSAGE_IDS[state.status];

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
            id="HeroDrop.payout.how"
            values={{ days: autoReceivedDays, bankDays: bankBusinessDaysUpTo }}
          />
        </p>
      ) : null}
    </section>
  );
};

/**
 * Launch basics, Build 5: the card for an order on the new rules, before the payout is sent.
 */
const PayoutAfterDelivery = ({ intl, state, metadata }) => {
  const { autoReceivedDays, bankBusinessDaysUpTo } = configCapeSwapPayouts;
  const ids = AFTER_DELIVERY_IDS[state.status];
  const day = value => (value ? dayLabelOf(intl, value) : null);
  const values = {
    date: day(state.sentAbout || state.sentOn),
    deliveredOn: day(state.deliveredOn),
    sentOn: day(state.sentOn),
    days: configPayoutAfterDelivery.afterDeliveryDays,
    fallbackDays: autoReceivedDays,
    bankDays: bankBusinessDaysUpTo,
  };
  const isEstimate = state.status === 'notShipped' || state.status === 'onItsWay';
  return (
    <section className={css.orderCard} aria-labelledby="payout-date-title">
      <h2 className={css.orderCardTitle} id="payout-date-title">
        <FormattedMessage id="HeroDrop.payoutDate.title" />
      </h2>
      <p className={css.orderCardBig}>
        <FormattedMessage id={ids.line} values={values} />
      </p>
      <p className={css.orderCardText}>
        <FormattedMessage id={ids.how} values={values} />
      </p>
      {isEstimate ? (
        <p className={css.orderCardText}>
          <FormattedMessage
            id="HeroDrop.launch.payout.estimate"
            values={{ transitDays: configCapeSwapShipping.domesticTransitDays.max }}
          />
        </p>
      ) : null}
      <TrackingLine tracking={trackingOf(metadata)} />
    </section>
  );
};

export default PayoutDate;
