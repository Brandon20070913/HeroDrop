import React, { useEffect, useState } from 'react';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { addBusinessDays, shipAfterRange, wallClock } from '../../util/capeswapFirstsCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Pick Your Arrival (12) at checkout: "When should it ship?" with "Ship now" (the
 * default) or "Ship after" a day the buyer picks. The days run from tomorrow to the latest day
 * whose ship-by date still comes before the order process's automatic cancel (configFirsts.js).
 * A typed day outside them moves to the nearest one the buyer can pick.
 *
 * The day goes into the order's protectedData.shipAfter; the server checks it again.
 */

const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch (e) {
    return null;
  }
};

// "YYYY-MM-DD" as a date the formatter reads in UTC, so the day never shifts
const dayAsDate = day => new Date(`${day}T12:00:00Z`);

/**
 * The days the buyer can pick today, on their own clock. Null before the page runs in the
 * browser.
 */
export const useShipAfterRange = () => {
  const [range, setRange] = useState(null);
  useEffect(() => {
    const today = wallClock(new Date(), browserTimeZone()).day;
    setRange(
      shipAfterRange({
        today,
        maxDays: configFirsts.shipAfterMaxDays,
        cancelDays: configFirsts.autoCancelDays,
        marginDays: configFirsts.shipAfterMarginDays,
        businessDays: configFirsts.shipBusinessDays,
      })
    );
  }, []);
  return range;
};

/**
 * @component
 * @param {Object} props
 * @param {string?} props.value the chosen day ("YYYY-MM-DD"), or null for "Ship now"
 * @param {Function} props.onChange (day or null) => void
 * @param {boolean} [props.disabled]
 * @returns {JSX.Element|null}
 */
const ShipAfterChoice = props => {
  const { value, onChange, disabled = false } = props;
  const intl = useIntl();
  const isOn = useFirst('pickArrival');
  const range = useShipAfterRange();
  const [moved, setMoved] = useState(false);

  if (!isOn || !range) {
    return null;
  }
  const formatDay = day =>
    intl.formatDate(dayAsDate(day), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });

  const onPickDay = e => {
    const typed = e.target.value;
    if (!typed) {
      return;
    }
    const day = typed < range.first ? range.first : typed > range.last ? range.last : typed;
    setMoved(day !== typed);
    onChange(day);
  };

  return (
    <fieldset className={css.checkoutCard} disabled={disabled}>
      <legend className={css.checkoutCardTitle}>
        <FormattedMessage id="HeroDrop.firsts.shipAfter.legend" />
      </legend>
      <label className={css.checkoutChoice}>
        <input
          type="radio"
          name="capeswap-ship-when"
          checked={!value}
          onChange={() => {
            setMoved(false);
            onChange(null);
          }}
        />
        <span>
          <FormattedMessage id="HeroDrop.firsts.shipAfter.now" />
        </span>
      </label>
      <label className={css.checkoutChoice}>
        <input
          type="radio"
          name="capeswap-ship-when"
          checked={!!value}
          onChange={() => onChange(range.first)}
        />
        <span>
          <FormattedMessage id="HeroDrop.firsts.shipAfter.after" />
        </span>
      </label>
      {value ? (
        <div className={css.shipAfterDay}>
          <label className={css.requestNoteLabel} htmlFor="capeswap-ship-after-day">
            <FormattedMessage id="HeroDrop.firsts.shipAfter.dayLabel" />
          </label>
          <input
            id="capeswap-ship-after-day"
            className={css.requestNote}
            type="date"
            value={value}
            min={range.first}
            max={range.last}
            onChange={onPickDay}
            aria-describedby="capeswap-ship-after-hint"
          />
          <p id="capeswap-ship-after-hint" className={css.checkoutHint} aria-live="polite">
            {moved ? (
              <FormattedMessage
                id="HeroDrop.firsts.shipAfter.moved"
                values={{ last: formatDay(range.last) }}
              />
            ) : null}{' '}
            <FormattedMessage
              id="HeroDrop.firsts.shipAfter.hint"
              values={{
                shipBy: formatDay(addBusinessDays(value, configFirsts.shipBusinessDays)),
                last: formatDay(range.last),
              }}
            />
          </p>
        </div>
      ) : null}
    </fieldset>
  );
};

export default ShipAfterChoice;
