import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { firstsFetch } from '../../../util/capeswapFirsts';
import { ARRIVED_KEY, reportWindowOf, timeLeftOf } from '../../../util/capeswapReportWindowCore';
import configCapeSwapGuarantee from '../../../config/configCapeSwapGuarantee';

import PhotosByEmail from '../DisputeModal/PhotosByEmail';
import css from './TransactionPanel.module.css';

const MINUTE_MS = 60 * 1000;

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
 * @param {string?} props.deliveryMethod 'shipping', 'pickup' or 'none'
 * @param {Object?} props.metadata the order's metadata
 * @returns {JSX.Element|null}
 */
const ReportWindow = props => {
  const { transactionId, transactionRole, lastTransition, deliveryMethod, metadata } = props;
  const intl = useIntl();
  const [now, setNow] = useState(null);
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
            <PhotosByEmail messageId="HeroDrop.reportWindow.howWithEmail" orderId={transactionId} />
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

export default ReportWindow;
