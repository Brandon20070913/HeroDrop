import React, { useEffect, useRef, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { types as sdkTypes } from '../../util/sdkLoader';
import { budgetStanding, dollarsToCents } from '../../util/capeswapShelfBudgetCore';
import { formatMoney, formatMoneyShort } from '../../util/currency';
import { useEstimateFormatter } from '../../context/displayCurrencyContext';

import css from './CapeSwapFirsts.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap Shelf Budget (11). The parts take the answer of useShelfBudget()
 * (util/capeswapShelfBudget.js) as `budget`:
 *
 * - ShelfBudgetSetting: "Set a monthly shelf budget." (account settings, and the cart)
 * - ShelfBudgetMeter: a slim meter, "$180 of $300 left in December." (the cart and checkout)
 * - OverBudgetNote: "This puts you $40 over your December budget." with "Buy anyway" and
 *   "Not now". It never stops a purchase.
 *
 * Only the signed-in buyer sees any of it, and only while the feature is on.
 */

const monthName = (intl, month) =>
  month
    ? intl.formatDate(new Date(`${month}-15T12:00:00Z`), { month: 'long', timeZone: 'UTC' })
    : '';

const usd = cents => new Money(cents, 'USD');

/**
 * Budget amounts in a sentence: in the display currency the visitor picked, with "about" said
 * once in the sentence (the keys ending in "Approx"), or else in dollars ("$180").
 *
 * @param {Object} intl
 * @returns {{ money: Function, approx: boolean }}
 */
const useBudgetMoney = intl => {
  const formatEstimate = useEstimateFormatter(intl);
  const approx = !!formatEstimate(usd(100));
  const money = cents => {
    const estimate = formatEstimate(usd(cents));
    if (estimate) {
      return estimate;
    }
    try {
      return formatMoneyShort(intl, usd(cents));
    } catch (e) {
      return formatMoney(intl, usd(cents));
    }
  };
  return { money, approx };
};

// How far over the budget an order would put the buyer, in cents (0 when it fits or no budget)
const overByCents = (budget, orderCents) => {
  const { isOn, signedIn, budgetCents, spentCents } = budget || {};
  return isOn && signedIn && budgetCents && spentCents != null
    ? budgetStanding({ budgetCents, spentCents, orderCents }).afterOrderOverCents
    : 0;
};

/**
 * React hook for the checkout: the pay button's submit goes through it. When the order would go
 * over the budget, the payment waits for "Buy anyway" (which pays) or "Not now" (which stays on
 * the page). Once the buyer said "Buy anyway", it doesn't ask again on this page.
 *
 * @param {Object} params
 * @param {Object} params.budget from useShelfBudget()
 * @param {number} params.orderCents what this order costs the buyer
 * @param {boolean} params.enabled false skips the question (not a purchase, already paying)
 * @param {Function} params.submit pays: (values) => void
 * @returns {{ onSubmit: Function, isHeld: boolean, onBuyAnyway: Function, onNotNow: Function }}
 */
export const useOverBudgetHold = ({ budget, orderCents, enabled, submit }) => {
  const [held, setHeld] = useState(null);
  const acceptedRef = useRef(false);
  const goesOver = !!enabled && overByCents(budget, orderCents) > 0;

  // The order fits again (the price changed): let go of the held payment
  useEffect(() => {
    if (held && !goesOver) {
      setHeld(null);
    }
  }, [held, goesOver]);

  const onSubmit = values => {
    if (goesOver && !acceptedRef.current) {
      setHeld({ values });
      return;
    }
    submit(values);
  };
  // CapeSwap Apple Pay and Google Pay: a press on the wallet button waits the same way. It
  // answers true when the note is shown now; "Buy anyway" then opens the wallet (openWallet).
  const holdsWallet = openWallet => {
    if (goesOver && !acceptedRef.current) {
      setHeld({ openWallet });
      return true;
    }
    return false;
  };
  const onBuyAnyway = () => {
    acceptedRef.current = true;
    setHeld(null);
    if (held?.openWallet) {
      held.openWallet();
    } else if (held) {
      submit(held.values);
    }
  };
  const onNotNow = () => setHeld(null);
  return { onSubmit, holdsWallet, isHeld: !!held, onBuyAnyway, onNotNow };
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.budget from useShelfBudget()
 * @param {string} props.idPrefix for the field's id
 * @param {Function} [props.onDone] after a save
 * @returns {JSX.Element|null}
 */
export const ShelfBudgetSetting = props => {
  const { budget, idPrefix, onDone } = props;
  // null until the buyer types: until then the field shows the saved budget (which may load
  // after the page)
  const [typed, setTyped] = useState(null);
  const [state, setState] = useState(null);
  const text = typed != null ? typed : budget.budgetCents ? `${budget.budgetCents / 100}` : '';
  if (!budget.isOn || !budget.signedIn) {
    return null;
  }
  const inputId = `${idPrefix}-shelf-budget`;
  const save = cents => {
    setState('saving');
    budget.save(cents).then(ok => {
      setState(ok ? 'saved' : 'failed');
      if (ok && onDone) {
        onDone();
      }
    });
  };
  const onSubmit = e => {
    e.preventDefault();
    const cents = dollarsToCents(text);
    if (!cents) {
      setState('invalid');
      return;
    }
    save(cents);
  };
  return (
    <form className={css.checkoutCard} onSubmit={onSubmit} noValidate>
      <h2 className={css.checkoutCardTitle}>
        <FormattedMessage id="HeroDrop.firsts.budget.settingTitle" />
      </h2>
      <p className={css.checkoutHint} id={`${inputId}-hint`}>
        <FormattedMessage id="HeroDrop.firsts.budget.settingHint" />
      </p>
      <label className={css.requestNoteLabel} htmlFor={inputId}>
        <FormattedMessage id="HeroDrop.firsts.budget.label" />
      </label>
      <div className={css.weatherZipRow}>
        <input
          id={inputId}
          className={css.requestNote}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          maxLength={12}
          placeholder="300"
          value={text}
          onChange={e => setTyped(e.target.value)}
          aria-describedby={`${inputId}-hint`}
          aria-invalid={state === 'invalid'}
        />
        <button type="submit" className={css.requestCancel} disabled={state === 'saving'}>
          <FormattedMessage
            id={
              state === 'saving' ? 'HeroDrop.firsts.budget.saving' : 'HeroDrop.firsts.budget.save'
            }
          />
        </button>
      </div>
      {budget.budgetCents ? (
        <button
          type="button"
          className={css.budgetLinkButton}
          disabled={state === 'saving'}
          onClick={() => {
            setTyped('');
            save(null);
          }}
        >
          <FormattedMessage id="HeroDrop.firsts.budget.remove" />
        </button>
      ) : null}
      {state === 'invalid' || state === 'failed' ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id={`HeroDrop.firsts.budget.${state}`} />
        </p>
      ) : state === 'saved' ? (
        <p className={css.checkoutHint} role="status">
          <FormattedMessage id="HeroDrop.firsts.budget.saved" />
        </p>
      ) : null}
    </form>
  );
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.budget from useShelfBudget()
 * @param {React.ReactNode} [props.children] shown under the meter (a "Change" button)
 * @returns {JSX.Element|null}
 */
export const ShelfBudgetMeter = props => {
  const { budget, children } = props;
  const intl = useIntl();
  const { money, approx } = useBudgetMoney(intl);
  const { isOn, signedIn, budgetCents, spentCents, month } = budget;
  if (!isOn || !signedIn || !budgetCents || spentCents == null) {
    return null;
  }
  const { leftCents, overCents } = budgetStanding({ budgetCents, spentCents });
  const values = {
    left: money(leftCents),
    budget: money(budgetCents),
    over: money(overCents),
    month: monthName(intl, month),
  };
  const key = overCents > 0 ? 'HeroDrop.firsts.budget.over' : 'HeroDrop.firsts.budget.left';
  const words = intl.formatMessage({ id: approx ? `${key}Approx` : key }, values);
  const usedPercent = Math.min(100, Math.round((spentCents / budgetCents) * 100));
  return (
    <div className={css.budget}>
      <div
        className={css.budgetMeter}
        role="meter"
        aria-label={intl.formatMessage({ id: 'HeroDrop.firsts.budget.meterLabel' })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={usedPercent}
        aria-valuetext={words}
      >
        <span
          className={overCents > 0 ? css.budgetFillOver : css.budgetFill}
          style={{ width: `${usedPercent}%` }}
        />
      </div>
      <p className={css.budgetText}>
        {words}
        {children}
      </p>
    </div>
  );
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.budget from useShelfBudget()
 * @param {number} props.orderCents what this order costs the buyer
 * @param {Function} props.onBuyAnyway
 * @param {Function} props.onNotNow
 * @returns {JSX.Element|null} nothing when the order fits (or no budget)
 */
export const OverBudgetNote = props => {
  const { budget, orderCents, onBuyAnyway, onNotNow } = props;
  const intl = useIntl();
  const { money, approx } = useBudgetMoney(intl);
  const noteRef = useRef(null);
  const afterOrderOverCents = overByCents(budget, orderCents);
  const shown = afterOrderOverCents > 0;

  // The note shows up after the pay button is pressed: move there, for keyboards too
  useEffect(() => {
    const note = noteRef.current;
    if (shown && note) {
      if (typeof note.scrollIntoView === 'function') {
        note.scrollIntoView({ block: 'center' });
      }
      note.focus();
    }
  }, [shown]);

  if (!shown) {
    return null;
  }
  return (
    <div className={css.budgetNote} role="status" tabIndex={-1} ref={noteRef}>
      <p className={css.returnText}>
        <FormattedMessage
          id={approx ? 'HeroDrop.firsts.budget.overNoteApprox' : 'HeroDrop.firsts.budget.overNote'}
          values={{ over: money(afterOrderOverCents), month: monthName(intl, budget.month) }}
        />
      </p>
      <div className={css.requestButtons}>
        <button type="button" className={css.requestSend} onClick={onBuyAnyway}>
          <FormattedMessage id="HeroDrop.firsts.budget.buyAnyway" />
        </button>
        <button type="button" className={css.requestCancel} onClick={onNotNow}>
          <FormattedMessage id="HeroDrop.firsts.budget.notNow" />
        </button>
      </div>
    </div>
  );
};

/**
 * The cart's budget card: the meter with "Change", or "Set a monthly shelf budget".
 *
 * @component
 * @param {Object} props
 * @param {Object} props.budget from useShelfBudget()
 * @returns {JSX.Element|null}
 */
export const CartShelfBudget = props => {
  const { budget } = props;
  const [editing, setEditing] = useState(false);
  if (!budget.isOn || !budget.signedIn) {
    return null;
  }
  if (editing) {
    return <ShelfBudgetSetting budget={budget} idPrefix="cart" onDone={() => setEditing(false)} />;
  }
  if (!budget.budgetCents) {
    return (
      <button type="button" className={css.budgetLinkButton} onClick={() => setEditing(true)}>
        <FormattedMessage id="HeroDrop.firsts.budget.setLink" />
      </button>
    );
  }
  return (
    <ShelfBudgetMeter budget={budget}>
      {' '}
      <button type="button" className={css.budgetLinkButton} onClick={() => setEditing(true)}>
        <FormattedMessage id="HeroDrop.firsts.budget.change" />
      </button>
    </ShelfBudgetMeter>
  );
};
