import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { firstsFetch } from '../../../util/capeswapFirsts';
import { ARRIVED_KEY, reportWindowOf, timeLeftOf } from '../../../util/capeswapReportWindowCore';
import {
  isNewFlowOrder,
  reportByOf,
  trackingOf,
} from '../../../util/capeswapPayoutAfterDeliveryCore';
import { usePayoutFromVersion } from '../../../util/capeswapLaunchBasics';
import { useNew12 } from '../../../util/capeswapNew12';
import configCapeSwapGuarantee from '../../../config/configCapeSwapGuarantee';
import configPayoutAfterDelivery from '../../../config/configPayoutAfterDelivery';
import TrackingLine from './TrackingLine';

import PhotosByEmail from '../DisputeModal/PhotosByEmail';
import css from './TransactionPanel.module.css';

const MINUTE_MS = 60 * 1000;
// CapeSwap new 12 (9): with photos in the dispute form, the email is only the other way
const howIdOf = photosOn =>
  photosOn ? 'HeroDrop.new12.disputePhotos.howInForm' : 'HeroDrop.reportWindow.howWithEmail';

const TimeLeft = ({ msLeft }) => {
  const { days, hours } = timeLeftOf(msLeft);
  const id =
    days > 0 && hours > 0
      ? 'HeroDrop.reportWindow.daysHours'
      : days > 0
      ? 'HeroDrop.reportWindow.days'
      : 'HeroDrop.reportWindow.hours';
  return <FormattedMessage id={id} values={{ days, hours }} />;
};

/**
 * CapeSwap report window (fix #19): on the buyer's page of a shipped order that is on its way.
 *
 * - Before: "It arrived", for the day the parcel comes (the site can't see deliveries). The
 *   moment is saved once on the order (POST /api/capeswap/order-arrived).
 * - Then: "You have 2 days 6 hours left to report a problem.", counted down every minute, from
 *   the Guarantee's rule (configCapeSwapGuarantee.js, reportDays).
 * - After: the day the window ended.
 *
 * Drawn only once the page runs in the browser (it needs the time now).
 *
 * @component
 * @param {Object} props
 * @param {string?} props.transactionId
 * @param {string} props.transactionRole 'customer' or 'provider'
 * @param {string?} props.lastTransition the order's last step
 * @param {Array<Object>?} props.transitions the order's steps (Build 5)
 * @param {string?} props.deliveryMethod 'shipping', 'pickup' or 'none'
 * @param {Object?} props.metadata the order's metadata
 * @param {string?} props.processName the order's process (Build 5)
 * @param {number?} props.processVersion the order's process version (Build 5)
 * @returns {JSX.Element|null}
 */
const ReportWindow = props => {
  const {
    transactionId,
    transactionRole,
    lastTransition,
    transitions,
    deliveryMethod,
    metadata,
    processName,
    processVersion,
  } = props;
  const intl = useIntl();
  const [now, setNow] = useState(null);
  // Launch basics, Build 5: null unless it is on
  const fromVersion = usePayoutFromVersion();
  const howId = howIdOf(useNew12('disputePhotos'));
  const [arrivedAt, setArrivedAt] = useState(metadata?.[ARRIVED_KEY] || null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);

  if (transactionRole !== 'customer' || !transactionId || now === null) {
    return null;
  }
  // Launch basics, Build 5: on the new rules, the 3 days start when tracking shows it
  // delivered. Without tracking CapeSwap can follow, today's "It arrived" card stays.
  if (isNewFlowOrder({ processName, processVersion }, fromVersion)) {
    const reportBy = reportByOf({ lastTransition, transitions, metadata, deliveryMethod, now });
    if (reportBy.status === 'none') {
      return null;
    }
    if (reportBy.status !== 'noTracking') {
      return (
        <ReportByCard
          intl={intl}
          transactionId={transactionId}
          state={reportBy}
          tracking={trackingOf(metadata)}
          howId={howId}
        />
      );
    }
  }
  const reportDays = configCapeSwapGuarantee.reportDays;
  const state = reportWindowOf({
    lastTransition,
    deliveryMethod,
    metadata: { ...(metadata || {}), [ARRIVED_KEY]: arrivedAt },
    now,
    reportDays,
  });
  if (state.status === 'none') {
    return null;
  }

  const markArrived = () => {
    setBusy(true);
    setFailed(false);
    firstsFetch('/api/capeswap/order-arrived', { transactionId }).then(answer => {
      setBusy(false);
      if (answer.ok && answer.arrivedAt) {
        setArrivedAt(answer.arrivedAt);
        setNow(Date.now());
      } else {
        setFailed(true);
      }
    });
  };

  const titleId = `report-window-${transactionId}`;
  return (
    <section className={css.orderCard} aria-labelledby={titleId}>
      <h2 className={css.orderCardTitle} id={titleId}>
        <FormattedMessage id="HeroDrop.reportWindow.title" values={{ days: reportDays }} />
      </h2>
      {state.status === 'waiting' ? (
        <>
          <p className={css.orderCardText}>
            <FormattedMessage id="HeroDrop.reportWindow.waiting" values={{ days: reportDays }} />
          </p>
          <button
            type="button"
            className={css.orderCardButton}
            onClick={markArrived}
            disabled={busy}
          >
            <FormattedMessage id="HeroDrop.reportWindow.arrivedButton" />
          </button>
        </>
      ) : state.status === 'open' ? (
        <>
          <p className={css.orderCardBig}>
            <FormattedMessage
              id="HeroDrop.reportWindow.left"
              values={{ time: <TimeLeft msLeft={state.msLeft} /> }}
            />
          </p>
          <p className={css.orderCardText}>
            <PhotosByEmail messageId={howId} orderId={transactionId} />
          </p>
        </>
      ) : (
        <p className={css.orderCardText}>
          <FormattedMessage
            id="HeroDrop.reportWindow.ended"
            values={{
              days: reportDays,
              date: intl.formatDate(state.endsAt, { month: 'short', day: 'numeric' }),
            }}
          />
        </p>
      )}
      {failed ? (
        <p className={css.orderCardError} role="alert">
          <FormattedMessage id="HeroDrop.reportWindow.failed" />
        </p>
      ) : null}
    </section>
  );
};

/**
 * Launch basics, Build 5: "Report a problem by Dec 22, 3:05 PM." for an order on the new rules.
 */
const ReportByCard = ({ intl, transactionId, state, tracking, howId }) => {
  const days = configPayoutAfterDelivery.afterDeliveryDays;
  const titleId = `report-window-${transactionId}`;
  const dayOf = time => intl.formatDate(time, { month: 'short', day: 'numeric' });
  const dayAndTime = time =>
    intl.formatDate(time, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <section className={css.orderCard} aria-labelledby={titleId}>
      <h2 className={css.orderCardTitle} id={titleId}>
        <FormattedMessage id="HeroDrop.reportWindow.title" values={{ days }} />
      </h2>
      {state.status === 'onItsWay' ? (
        <p className={css.orderCardText}>
          <FormattedMessage id="HeroDrop.launch.reportBy.onItsWay" values={{ days }} />
        </p>
      ) : state.status === 'open' ? (
        <>
          <p className={css.orderCardBig}>
            <FormattedMessage
              id="HeroDrop.launch.reportBy.open"
              values={{ date: dayAndTime(state.endsAt) }}
            />
          </p>
          <p className={css.orderCardText}>
            <FormattedMessage
              id="HeroDrop.launch.reportBy.delivered"
              values={{
                deliveredOn: dayOf(state.deliveredAt),
                time: <TimeLeft msLeft={state.msLeft} />,
              }}
            />
          </p>
          <p className={css.orderCardText}>
            <PhotosByEmail messageId={howId} orderId={transactionId} />
          </p>
        </>
      ) : (
        <p className={css.orderCardText}>
          <FormattedMessage
            id="HeroDrop.reportWindow.ended"
            values={{ days, date: dayOf(state.endsAt) }}
          />
        </p>
      )}
      <TrackingLine tracking={tracking} />
    </section>
  );
};

export default ReportWindow;
