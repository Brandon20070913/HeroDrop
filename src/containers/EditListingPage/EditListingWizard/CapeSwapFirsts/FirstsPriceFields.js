import React from 'react';

import appSettings from '../../../../config/settings';
import { useIntl } from '../../../../util/reactIntl';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { useFirst } from '../../../../util/capeswapFirsts';

import { FieldCurrencyInput, FieldTextInput } from '../../../../components';

import css from './CapeSwapFirsts.module.css';

const { Money } = sdkTypes;

const FIRST_RELEASE_YEAR = 1900;

/**
 * The year a release year may be at most: next year (a figure announced for next year can
 * be in hand already, but not later than that).
 */
const lastReleaseYear = () => new Date().getFullYear() + 1;

/**
 * CapeSwap Retail Check (3): the price step's optional "Original retail price" and "Release
 * year". They show only while Retail Check is on. The retail price is saved in cents in the
 * listing's public data (retailPrice), the year as a number (releaseYear).
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {string} props.currency the marketplace currency (US dollars)
 * @returns {JSX.Element|null}
 */
export const FirstsPriceFields = props => {
  const { formId, currency } = props;
  const intl = useIntl();
  const isOn = useFirst('retailCheck');
  if (!isOn) {
    return null;
  }
  const yearCheck = value => {
    if (value == null || `${value}`.trim() === '') {
      return undefined;
    }
    const year = Number(value);
    return Number.isInteger(year) && year >= FIRST_RELEASE_YEAR && year <= lastReleaseYear()
      ? undefined
      : intl.formatMessage(
          { id: 'HeroDrop.firsts.retail.yearInvalid' },
          { first: FIRST_RELEASE_YEAR, last: lastReleaseYear() }
        );
  };
  const hintId = `${formId}.firstsRetailHint`;
  return (
    <fieldset className={css.group}>
      <legend className={css.groupTitle}>
        {intl.formatMessage({ id: 'HeroDrop.firsts.retail.formTitle' })}
      </legend>
      <p id={hintId} className={css.hint}>
        {intl.formatMessage({ id: 'HeroDrop.firsts.retail.hint' })}
      </p>
      <div className={css.twoInputs}>
        <FieldCurrencyInput
          id={`${formId}.firstsRetailPrice`}
          name="firstsRetailPrice"
          className={css.input}
          label={intl.formatMessage({ id: 'HeroDrop.firsts.retail.priceLabel' })}
          placeholder={intl.formatMessage({ id: 'HeroDrop.firsts.retail.pricePlaceholder' })}
          currencyConfig={appSettings.getCurrencyFormatting(currency)}
          aria-describedby={hintId}
        />
        <FieldTextInput
          id={`${formId}.firstsReleaseYear`}
          name="firstsReleaseYear"
          className={css.input}
          // A plain box with the number keypad: a year needs no up and down arrows
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          autoComplete="off"
          label={intl.formatMessage({ id: 'HeroDrop.firsts.retail.yearLabel' })}
          placeholder={intl.formatMessage({ id: 'HeroDrop.firsts.retail.yearPlaceholder' })}
          validate={yearCheck}
        />
      </div>
    </fieldset>
  );
};

/**
 * The price step's starting values for these fields.
 */
export const firstsPriceInitialValues = (publicData, currency) => {
  const { retailPrice, releaseYear } = publicData || {};
  return {
    firstsRetailPrice:
      Number.isInteger(retailPrice) && retailPrice > 0 ? new Money(retailPrice, currency) : null,
    firstsReleaseYear: Number.isInteger(releaseYear) ? `${releaseYear}` : '',
  };
};

/**
 * What the price step saves for these fields: { publicData } to add to the update, or {}
 * while Retail Check is off (nothing is changed then).
 */
export const firstsPriceUpdate = (values, isOn) => {
  if (!isOn) {
    return {};
  }
  const amount = values?.firstsRetailPrice?.amount;
  const year = Number(values?.firstsReleaseYear);
  return {
    retailPrice: Number.isInteger(amount) && amount > 0 ? amount : null,
    releaseYear:
      `${values?.firstsReleaseYear || ''}`.trim() !== '' && Number.isInteger(year) ? year : null,
  };
};
