import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch, useFirst } from '../../util/capeswapFirsts';
import { isCalendarDay } from '../../util/capeswapFirstsCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Heat & Rain Alert (14) on the order page, while the order waits to be shipped:
 *
 * - The seller: the server checks the next 4 days of forecast at the buyer's ZIP and the
 *   seller's ship-from ZIP (server/api/capeswapFirsts/weatherAlert.js). "Heat alert: 104°F in
 *   Phoenix on Thursday. ..." and "Rain expected Friday. Bag the item before boxing." Without a
 *   ship-from ZIP, a small box asks for it once.
 * - The buyer, once an alert showed to the seller: "Your seller is timing this shipment around
 *   the weather."
 *
 * US orders only. When the forecast fails, nothing shows.
 */

const weekdayOf = (intl, day) =>
  isCalendarDay(day)
    ? intl.formatDate(new Date(`${day}T12:00:00Z`), { weekday: 'long', timeZone: 'UTC' })
    : '';

const SunIcon = () => (
  <svg
    className={css.headsUpIcon}
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

const RainIcon = () => (
  <svg
    className={css.headsUpIcon}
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
    <path d="M7 15a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 17 8a3.5 3.5 0 0 1 .5 7z" />
    <path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2" />
  </svg>
);

// The seller adds their ship-from ZIP once
const ShipFromZip = ({ onSaved }) => {
  const intl = useIntl();
  const [zip, setZip] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const inputId = 'capeswap-ship-from-zip';
  const onSave = e => {
    e.preventDefault();
    if (!/^\d{5}$/.test(zip.trim())) {
      setError('zip');
      return;
    }
    setSaving(true);
    setError(null);
    firstsFetch('/api/firsts/weather/ship-from', { zip: zip.trim() }).then(answer => {
      setSaving(false);
      if (!answer.ok) {
        setError(answer.reason === 'zip' ? 'zip' : 'failed');
        return;
      }
      onSaved();
    });
  };
  return (
    <form className={css.weatherZip} onSubmit={onSave} noValidate>
      <p className={css.checkoutHint}>
        <FormattedMessage id="HeroDrop.firsts.weather.zipPrompt" />
      </p>
      <label className={css.requestNoteLabel} htmlFor={inputId}>
        <FormattedMessage id="HeroDrop.firsts.weather.zipLabel" />
      </label>
      <div className={css.weatherZipRow}>
        <input
          id={inputId}
          className={css.requestNote}
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={10}
          value={zip}
          onChange={e => setZip(e.target.value)}
          aria-invalid={error === 'zip'}
          aria-describedby={error ? `${inputId}-error` : undefined}
        />
        <button type="submit" className={css.requestCancel} disabled={saving}>
          <FormattedMessage
            id={saving ? 'HeroDrop.firsts.weather.zipSaving' : 'HeroDrop.firsts.weather.zipSave'}
          />
        </button>
      </div>
      {error ? (
        <p id={`${inputId}-error`} className={css.requestError} role="alert">
          <FormattedMessage id={`HeroDrop.firsts.weather.zipError.${error}`} />
        </p>
      ) : null}
    </form>
  );
};

const SellerAlert = ({ transactionId }) => {
  const intl = useIntl();
  const [answer, setAnswer] = useState(null);
  const [checks, setChecks] = useState(0);

  useEffect(() => {
    let current = true;
    firstsFetch(`/api/firsts/weather?transactionId=${encodeURIComponent(transactionId)}`).then(
      result => {
        if (current) {
          setAnswer(result.ok ? result : null);
        }
      }
    );
    return () => {
      current = false;
    };
  }, [transactionId, checks]);

  const heat = answer?.alert?.heat;
  const rain = answer?.alert?.rain;
  if (!heat && !rain && !answer?.needsShipFromZip) {
    return null;
  }
  return (
    <section
      className={css.weatherPanel}
      aria-label={intl.formatMessage({ id: 'HeroDrop.firsts.weather.label' })}
    >
      {heat ? (
        <p className={css.headsUpLine}>
          <SunIcon />
          <span>
            <FormattedMessage
              id={
                heat.place ? 'HeroDrop.firsts.weather.heat' : 'HeroDrop.firsts.weather.heatNoPlace'
              }
              values={{
                temp: heat.tempF,
                place: heat.place,
                weekday: weekdayOf(intl, heat.day),
              }}
            />
          </span>
        </p>
      ) : null}
      {rain ? (
        <p className={css.headsUpLine}>
          <RainIcon />
          <span>
            <FormattedMessage
              id="HeroDrop.firsts.weather.rain"
              values={{ weekday: weekdayOf(intl, rain.day) }}
            />
          </span>
        </p>
      ) : null}
      {answer?.needsShipFromZip ? <ShipFromZip onSaved={() => setChecks(n => n + 1)} /> : null}
    </section>
  );
};

/**
 * @component
 * @param {Object} props
 * @param {string} props.transactionId the order's ID (text)
 * @param {'customer'|'provider'} props.transactionRole
 * @param {Object?} props.metadata the order's metadata (weatherAlert)
 * @returns {JSX.Element|null}
 */
const WeatherAlert = props => {
  const { transactionId, transactionRole, metadata } = props;
  const isOn = useFirst('weatherAlert');
  if (!isOn || !transactionId) {
    return null;
  }
  if (transactionRole === 'provider') {
    return <SellerAlert transactionId={transactionId} />;
  }
  const saved = metadata?.weatherAlert;
  return saved && (saved.heat || saved.rain) ? (
    <p className={css.shipAfterNote} role="note">
      <FormattedMessage id="HeroDrop.firsts.weather.buyer" />
    </p>
  ) : null;
};

export default WeatherAlert;
