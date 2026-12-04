import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { Heading } from '../Heading/Heading';

import css from './StripeCardFields.module.css';

const IconLock = () => (
  <svg
    className={css.lockIcon}
    width="16"
    height="16"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

// One box. Stripe puts its secure field into the inner element and adds its own class names
// there, so that element never gets a changing class from this page. The border, the selected
// look and the red "something is wrong" look sit on the box around it.
const CardField = props => {
  const { id, fieldKey, labelId, error } = props;
  return (
    <div className={css.field}>
      <label htmlFor={id}>
        <FormattedMessage id={labelId} />
      </label>
      <div className={classNames(css.box, { [css.boxError]: !!error })}>
        <div id={id} className={css.frame} data-card-field={fieldKey} />
      </div>
      {/* Read out by screen readers when a message appears */}
      <div aria-live="polite">{error ? <p className={css.error}>{error}</p> : null}</div>
    </div>
  );
};

/**
 * HeroDrop credit card fields: a "Credit card" heading, the cardholder name, the card number,
 * then the expiry date and the security code side by side, and a line saying the payment is
 * secure. Checkout and the "Payment methods" page both use it, so they look the same.
 *
 * It only draws the places for the fields. Card number, expiry date and security code are
 * Stripe's own secure fields: util/stripeCardFields.js puts them into the marked places, and
 * this page never sees what is typed into them.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className extra class for the root element
 * @param {string} props.formId start of the fields' ids, so two forms never share an id
 * @param {Function} props.fieldsRef gets the element that holds the three marked places
 * @param {Object?} props.errors the message to show under a box: { number, expiry, cvc }
 * @param {JSX.Element?} props.nameField the form's own cardholder name field, shown first
 * @param {string?} props.headingAs the heading's level on this page, for example 'h2'
 * @returns {JSX.Element} the credit card part of a payment form
 */
const StripeCardFields = props => {
  const { className, formId, fieldsRef, errors, nameField, headingAs = 'h4' } = props;
  const { number, expiry, cvc } = errors || {};

  return (
    <div className={classNames(css.root, className)}>
      <Heading as={headingAs} rootClassName={css.heading}>
        <FormattedMessage id="HeroDrop.payment.creditCard" />
      </Heading>

      <div className={css.fields}>
        {nameField ? <div className={css.field}>{nameField}</div> : null}

        <div className={css.stripeFields} ref={fieldsRef}>
          <CardField
            id={`${formId}-card`}
            fieldKey="number"
            labelId="HeroDrop.payment.cardNumber"
            error={number}
          />
          <div className={css.row}>
            <CardField
              id={`${formId}-card-expiry`}
              fieldKey="expiry"
              labelId="HeroDrop.payment.expiry"
              error={expiry}
            />
            <CardField
              id={`${formId}-card-cvc`}
              fieldKey="cvc"
              labelId="HeroDrop.payment.securityCode"
              error={cvc}
            />
          </div>
        </div>
      </div>

      <p className={css.secure}>
        <IconLock />
        <span>
          <FormattedMessage id="HeroDrop.payment.secureNote" />
        </span>
      </p>
    </div>
  );
};

export default StripeCardFields;
