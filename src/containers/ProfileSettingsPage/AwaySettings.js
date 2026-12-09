import React, { useState } from 'react';
import { useDispatch } from 'react-redux';

import configAway from '../../config/configCapeSwapAway';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import {
  awayDateBounds,
  awayUntilOf,
  formatAwayDate,
  postAway,
  reopenAtFor,
  useAwayAvailable,
} from '../../util/capeswapAway';
import { fetchCurrentUser } from '../../ducks/user.duck';

import css from './ProfileSettingsPage.module.css';

const DATE_ERRORS = ['bad-date', 'date-passed', 'too-far'];

/**
 * CapeSwap away mode (fix #34): "Away until [date]". Turning it on closes the seller's open
 * listings now; they open again on that date, or right away with "I'm back". Shows only while
 * the site has away mode switched on (the server opens the listings on the date).
 *
 * @component
 * @param {Object} props
 * @param {Object} props.currentUser
 * @returns {JSX.Element|null}
 */
const AwaySettings = props => {
  const { currentUser } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const available = useAwayAvailable();
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  if (!available || !currentUser?.id) {
    return null;
  }
  const until = awayUntilOf(currentUser);
  const { min, max } = awayDateBounds();
  const dateIsValid = !!date && date >= min && date <= max;

  const finish = (answer, onOk) => {
    if (answer?.ok) {
      setStatus(onOk(answer));
      setDate('');
      return dispatch(fetchCurrentUser({ enforce: true })).catch(() => null);
    }
    setStatus({
      id: DATE_ERRORS.includes(answer?.error)
        ? 'HeroDrop.away.error.date'
        : 'HeroDrop.away.error.failed',
      values: { days: configAway.maxDays },
    });
    return null;
  };

  const turnOn = e => {
    e.preventDefault();
    if (!dateIsValid || busy) {
      return;
    }
    setBusy(true);
    setStatus(null);
    postAway('on', { until: date, reopenAt: reopenAtFor(date) })
      .then(answer =>
        finish(answer, a => ({ id: 'HeroDrop.away.onDone', values: { count: a.closed || 0 } }))
      )
      .then(() => setBusy(false));
  };

  const turnOff = () => {
    if (busy) {
      return;
    }
    setBusy(true);
    setStatus(null);
    postAway('off')
      .then(answer =>
        finish(answer, a => ({
          id: a.keptClosed > 0 ? 'HeroDrop.away.offDoneKept' : 'HeroDrop.away.offDone',
          values: { count: a.reopened || 0, kept: a.keptClosed || 0 },
        }))
      )
      .then(() => setBusy(false));
  };

  return (
    <section className={css.away} aria-labelledby="away-title">
      <h2 id="away-title" className={css.awayTitle}>
        <FormattedMessage id="HeroDrop.away.title" />
      </h2>
      {until ? (
        <>
          <p className={css.awayText}>
            <FormattedMessage
              id="HeroDrop.away.isAway"
              values={{ date: formatAwayDate(intl, until) }}
            />
          </p>
          <button type="button" className={css.awayButton} onClick={turnOff} disabled={busy}>
            <FormattedMessage id="HeroDrop.away.turnOff" />
          </button>
        </>
      ) : (
        <form className={css.awayForm} onSubmit={turnOn}>
          <p className={css.awayText}>
            <FormattedMessage id="HeroDrop.away.intro" />
          </p>
          <label className={css.awayLabel} htmlFor="away-until">
            <FormattedMessage id="HeroDrop.away.dateLabel" />
          </label>
          <input
            id="away-until"
            className={css.awayInput}
            type="date"
            min={min}
            max={max}
            value={date}
            onChange={e => setDate(e.target.value)}
            aria-describedby="away-until-help"
          />
          <p id="away-until-help" className={css.awayHelp}>
            <FormattedMessage id="HeroDrop.away.orders" />
          </p>
          <button type="submit" className={css.awayButton} disabled={!dateIsValid || busy}>
            <FormattedMessage id="HeroDrop.away.turnOn" />
          </button>
        </form>
      )}
      <p className={css.awayStatus} role="status">
        {status ? intl.formatMessage({ id: status.id }, status.values) : null}
      </p>
    </section>
  );
};

export default AwaySettings;
