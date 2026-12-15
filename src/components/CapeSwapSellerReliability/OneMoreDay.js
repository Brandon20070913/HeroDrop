import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useConfiguration } from '../../context/configurationContext';
import { firstsFetch, useFirst } from '../../util/capeswapFirsts';
import { addBusinessDays, isCalendarDay } from '../../util/capeswapFirstsCore';
import { useReliability } from '../../util/capeswapSellerReliability';
import shipByCore from '../../util/capeswapShipByCore';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { refreshMessagesThunk } from '../../containers/TransactionPage/TransactionPage.duck';

import css from '../CapeSwapFirsts/CapeSwapFirsts.module.css';

const REASONS = ['used', 'too-late', 'shipped', 'cancelled'];

// The order again from Sharetribe, so the page shows the saved date
const reloadOrder = txId => (dispatch, getState, sdk) =>
  sdk?.transactions
    ? sdk.transactions
        .show({ id: txId }, { expand: true })
        .then(response => dispatch(addMarketplaceEntities(response)))
        .catch(() => null)
    : Promise.resolve(null);

/**
 * CapeSwap seller reliability, Build 2: "Need one more day?" on the order page, while a shipped
 * order waits to be shipped.
 *
 * - The seller sees the ship-by date and, until it has passed, "Need one more day?". It adds
 *   1 business day, once per order. The buyer gets an email and a line in the order chat (sent
 *   as the seller; the confirm step shows it first).
 * - Once a day was added, both see the new date; the buyer also sees that their right to ask
 *   CapeSwap to cancel moved with it.
 *
 * When the buyer chose "Ship after" (Pick Your Arrival), that note already shows the ship-by
 * date, so this one only adds the button.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.transactionId the order's ID (UUID)
 * @param {'customer'|'provider'} props.transactionRole
 * @param {Array<Object>} props.transitions
 * @param {Object?} props.protectedData
 * @param {Object?} props.metadata
 * @returns {JSX.Element|null}
 */
const OneMoreDay = props => {
  const { transactionId, transactionRole, transitions, protectedData, metadata } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const config = useConfiguration();
  const isOn = useReliability('oneMoreDay');
  const pickArrivalOn = useFirst('pickArrival');
  const [mounted, setMounted] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [savedShipBy, setSavedShipBy] = useState(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const tx = { attributes: { transitions, protectedData, metadata } };
  const baseDay = shipByCore.baseShipByDayOf(tx);
  if (!isOn || !baseDay) {
    return null;
  }
  const isSeller = transactionRole === 'provider';
  const extended = shipByCore.extraDaysOf(metadata) > 0 || !!savedShipBy;
  const shipByDay = savedShipBy || shipByCore.shipByDayOf(tx);
  const newShipByDay = addBusinessDays(baseDay, 1);
  const formatDay = day =>
    intl.formatDate(new Date(`${day}T12:00:00Z`), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  const date = formatDay(shipByDay);
  const showsDate = !(pickArrivalOn && isCalendarDay(protectedData?.shipAfter));

  if (!isSeller) {
    return extended ? (
      <p className={css.shipAfterNote} role="note">
        <FormattedMessage id="HeroDrop.reliability.oneMoreDay.buyerNote" values={{ date }} />
      </p>
    ) : null;
  }

  // Only in the browser: whether the ship-by date has passed depends on the clock
  const canAsk = mounted && !extended && Date.now() < shipByCore.deadlineMsOf(baseDay);

  const onAdd = () => {
    setBusy(true);
    setError(null);
    firstsFetch('/api/capeswap/one-more-day', { transactionId: transactionId?.uuid }).then(
      answer => {
        setBusy(false);
        if (answer?.ok && isCalendarDay(answer.shipBy)) {
          setSavedShipBy(answer.shipBy);
          setAsking(false);
          dispatch(reloadOrder(transactionId));
          dispatch(refreshMessagesThunk({ txId: transactionId, config }));
        } else {
          setError(REASONS.includes(answer?.reason) ? answer.reason : 'failed');
        }
      }
    );
  };

  if (!showsDate && !canAsk && !extended && !error) {
    return null;
  }

  return (
    <section
      className={css.weatherPanel}
      aria-label={intl.formatMessage({ id: 'HeroDrop.reliability.oneMoreDay.label' })}
    >
      {extended ? (
        <p className={css.headsUpLine}>
          <FormattedMessage id="HeroDrop.reliability.oneMoreDay.sellerAdded" values={{ date }} />
        </p>
      ) : showsDate ? (
        <p className={css.headsUpLine}>
          <FormattedMessage id="HeroDrop.reliability.oneMoreDay.shipBy" values={{ date }} />
        </p>
      ) : null}
      {canAsk && !asking ? (
        <div className={css.requestButtons}>
          <button type="button" className={css.requestCancel} onClick={() => setAsking(true)}>
            <FormattedMessage id="HeroDrop.reliability.oneMoreDay.button" />
          </button>
        </div>
      ) : null}
      {canAsk && asking ? (
        <>
          <p className={css.headsUpLine}>
            <FormattedMessage
              id="HeroDrop.reliability.oneMoreDay.confirm"
              values={{ date: formatDay(newShipByDay) }}
            />
          </p>
          <p className={css.checkoutHint}>
            <FormattedMessage
              id="HeroDrop.reliability.oneMoreDay.chatPreview"
              values={{
                message: intl.formatMessage(
                  { id: 'HeroDrop.reliability.email.oneMoreDay.chat' },
                  { date: formatDay(newShipByDay) }
                ),
              }}
            />
          </p>
          <div className={css.requestButtons}>
            <button type="button" className={css.requestSend} onClick={onAdd} disabled={busy}>
              <FormattedMessage id="HeroDrop.reliability.oneMoreDay.add" />
            </button>
            <button
              type="button"
              className={css.requestCancel}
              onClick={() => setAsking(false)}
              disabled={busy}
            >
              <FormattedMessage id="HeroDrop.reliability.oneMoreDay.keep" values={{ date }} />
            </button>
          </div>
        </>
      ) : null}
      {error ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id={`HeroDrop.reliability.oneMoreDay.error.${error}`} />
        </p>
      ) : null}
    </section>
  );
};

export default OneMoreDay;
