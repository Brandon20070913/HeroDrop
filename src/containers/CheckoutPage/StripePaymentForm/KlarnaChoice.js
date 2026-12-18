/**
 * Klarna at checkout (CHECKOUT_KLARNA): "Card" or "Klarna", above the card form.
 *
 * It is drawn only while the switch is on and the order fits Klarna's rules
 * (CheckoutPageWithPayment.js decides that and passes "klarna"; without it nothing is drawn and
 * the form is what it always was). The form passes the shipping country: Klarna is offered
 * for an address in the US only. Once another country is picked the choice goes away, and a
 * buyer who had picked Klarna is back on the card.
 *
 * Picking Klarna charges nothing. The buyer then presses "Continue to Klarna", pays on Klarna's
 * own page, and comes back.
 */
import React, { useEffect } from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../util/reactIntl';
import { klarnaShipsTo } from '../../../util/capeswapKlarna';
import { PAYMENT_METHOD_CARD, PAYMENT_METHOD_KLARNA } from '../../../transactions/paymentMethods';

// The styles are in the payment form's own style file
import css from './StripePaymentForm.module.css';

/**
 * @component
 * @param {Object} props
 * @param {Object?} props.klarna { country, waitMinutes }, or null when Klarna is not a choice
 * @param {string} props.formId
 * @param {string?} props.country the shipping address's country, as far as the buyer typed it
 * @param {string} props.checkoutPaymentMethod 'card' or 'klarna'
 * @param {Function} props.onChange (method) => void
 * @param {boolean?} props.disabled while a payment is on its way
 * @returns {JSX.Element|null}
 */
const KlarnaChoice = props => {
  const { klarna, formId, country, checkoutPaymentMethod, onChange, disabled = false } = props;
  const offered = !!klarna && klarnaShipsTo(country);
  const picked = checkoutPaymentMethod === PAYMENT_METHOD_KLARNA;

  // The address changed to a country Klarna is not offered for: back to the card
  useEffect(() => {
    if (!!klarna && picked && !offered && onChange) {
      onChange(PAYMENT_METHOD_CARD);
    }
  }, [klarna, picked, offered, onChange]);

  if (!offered) {
    return null;
  }

  const option = (method, labelId, noteId) => {
    const inputId = `${formId}.payWith.${method}`;
    const on = checkoutPaymentMethod === method;
    return (
      <div className={classNames(css.klarnaChoice, { [css.klarnaChoiceOn]: on })}>
        <input
          type="radio"
          id={inputId}
          name="capeswapPayWith"
          className={css.klarnaRadio}
          checked={on}
          disabled={disabled}
          onChange={() => onChange(method)}
        />
        <label htmlFor={inputId} className={css.klarnaLabel}>
          <span className={css.klarnaName}>
            <FormattedMessage id={labelId} />
          </span>
          {noteId ? (
            <span className={css.klarnaNote}>
              <FormattedMessage id={noteId} />
            </span>
          ) : null}
        </label>
      </div>
    );
  };

  return (
    <div className={css.klarnaRoot}>
      <fieldset className={css.klarnaChoices}>
        <legend className={css.klarnaLegend}>
          <FormattedMessage id="HeroDrop.checkoutKlarna.heading" />
        </legend>
        {option(PAYMENT_METHOD_CARD, 'HeroDrop.checkoutKlarna.card')}
        {option(
          PAYMENT_METHOD_KLARNA,
          'HeroDrop.checkoutKlarna.klarna',
          'HeroDrop.checkoutKlarna.klarnaNote'
        )}
      </fieldset>
      {picked ? (
        <p className={css.klarnaNext} role="status">
          <FormattedMessage
            id="HeroDrop.checkoutKlarna.next"
            values={{ minutes: klarna.waitMinutes }}
          />
        </p>
      ) : null}
    </div>
  );
};

export default KlarnaChoice;
