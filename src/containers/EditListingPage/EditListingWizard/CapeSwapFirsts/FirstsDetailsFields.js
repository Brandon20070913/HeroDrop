import React from 'react';
import { Field } from 'react-final-form';

import configFirsts from '../../../../config/configFirsts';
import { useIntl } from '../../../../util/reactIntl';
import { useFirst } from '../../../../util/capeswapFirsts';
import { findPreorderWords } from '../../../../util/capeswapFirstsCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap 20 Firsts: the questions on the first step of the sell form, for items that are
 * bought (not collection items or inquiries).
 *
 * - In-Hand Promise (8): the required "I have this item in hand" tick, and no "preorder",
 *   "pre-order", "presale", "pre-sale" or "coming soon" in the title or description. The
 *   server checks the words too (listingGuards.js).
 *
 * Each shows only while its feature is on.
 */

const isPurchase = transactionProcessAlias =>
  typeof transactionProcessAlias === 'string' &&
  transactionProcessAlias.split('/')[0] === 'default-purchase';

/**
 * In-Hand Promise (8): a validator for the title and the description that refuses the
 * "not in hand" words. Nothing is refused while the feature is off.
 *
 * @param {Object} intl
 * @param {boolean} isOn
 * @returns {Function} a final-form validator
 */
export const preorderWordsCheck = (intl, isOn) => value =>
  isOn && findPreorderWords(value, configFirsts.preorderWords)
    ? intl.formatMessage({ id: 'HeroDrop.firsts.inHand.preorderBlocked' })
    : undefined;

/**
 * Hook: the In-Hand word check for the details form, or a check that never refuses.
 */
export const usePreorderWordsCheck = intl => preorderWordsCheck(intl, useFirst('inHand'));

const CheckboxRow = ({ input, meta, id, label, required }) => {
  const errorId = `${id}-error`;
  const showError = !!meta.error && (meta.touched || meta.submitFailed);
  return (
    <>
      <label className={css.checkRow} htmlFor={id}>
        <input
          {...input}
          id={id}
          type="checkbox"
          aria-required={required ? 'true' : undefined}
          aria-invalid={showError ? 'true' : undefined}
          aria-describedby={showError ? errorId : undefined}
        />
        <span>{label}</span>
      </label>
      {showError ? (
        <p id={errorId} className={css.error} role="alert">
          {meta.error}
        </p>
      ) : null}
    </>
  );
};

/**
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {string?} props.transactionProcessAlias the chosen listing type's process
 * @returns {JSX.Element|null}
 */
export const FirstsDetailsFields = props => {
  const { formId, transactionProcessAlias } = props;
  const intl = useIntl();
  const inHandOn = useFirst('inHand');
  if (!isPurchase(transactionProcessAlias) || !inHandOn) {
    return null;
  }
  const inHandRequired = value =>
    value === true
      ? undefined
      : intl.formatMessage({ id: 'HeroDrop.firsts.inHand.checkboxRequired' });

  return (
    <div className={css.group}>
      <Field
        name="firstsInHand"
        type="checkbox"
        validate={inHandRequired}
        render={fieldProps => (
          <CheckboxRow
            {...fieldProps}
            id={`${formId}.firstsInHand`}
            required
            label={intl.formatMessage(
              { id: 'HeroDrop.firsts.inHand.checkboxLabel' },
              { days: configFirsts.shipBusinessDays }
            )}
          />
        )}
      />
    </div>
  );
};

/**
 * The first step's starting values for these questions.
 */
export const firstsDetailsInitialValues = publicData => ({
  firstsInHand: publicData?.inHand === true,
});

/**
 * What the first step saves in the listing's public data for these questions. Nothing while a
 * feature is off, or for a listing that isn't bought.
 *
 * @param {Object} values the form values
 * @param {Object} switches { inHand: true, ... }
 * @returns {Object} public data keys
 */
export const firstsDetailsUpdate = (values, switches) => {
  if (!isPurchase(values?.transactionProcessAlias)) {
    return {};
  }
  return switches?.inHand ? { inHand: values.firstsInHand === true } : {};
};
