import React from 'react';
import { useField } from 'react-final-form';

import appSettings from '../../../../config/settings';
import configFirsts from '../../../../config/configFirsts';
import { useIntl } from '../../../../util/reactIntl';
import { formatMoney } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { useFirst } from '../../../../util/capeswapFirsts';
import { protectorOf } from '../../../../util/capeswapFirstsCore';

import { FieldCurrencyInput, FieldSelect, FieldTextInput } from '../../../../components';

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

const PROTECTOR_RULES = {
  types: configFirsts.protectorTypes,
  maxCents: configFirsts.protectorMaxCents,
};

/**
 * CapeSwap Add a Protector (13): the price step's "Offer a protector": the type (or "No
 * protector") and its price, up to $10. Saved in the listing's public data: protectorType and
 * protectorPrice (cents). Shows only while Add a Protector is on.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {string} props.currency the marketplace currency (US dollars)
 * @returns {JSX.Element|null}
 */
export const FirstsProtectorFields = props => {
  const { formId, currency } = props;
  const intl = useIntl();
  const isOn = useFirst('protector');
  const { input: typeInput } = useField('firstsProtectorType', { subscription: { value: true } });
  if (!isOn) {
    return null;
  }
  const max = formatMoney(intl, new Money(configFirsts.protectorMaxCents, currency));
  const min = formatMoney(intl, new Money(1, currency));
  const priceCheck = (value, allValues) => {
    if (!allValues?.firstsProtectorType) {
      return undefined;
    }
    const amount = value?.amount;
    if (amount == null) {
      return intl.formatMessage({ id: 'HeroDrop.firsts.protector.priceRequired' }, { max });
    }
    return Number.isInteger(amount) && amount >= 1 && amount <= configFirsts.protectorMaxCents
      ? undefined
      : intl.formatMessage({ id: 'HeroDrop.firsts.protector.priceInvalid' }, { min, max });
  };
  const hintId = `${formId}.firstsProtectorHint`;
  return (
    <fieldset className={css.group}>
      <legend className={css.groupTitle}>
        {intl.formatMessage({ id: 'HeroDrop.firsts.protector.formTitle' })}
      </legend>
      <p id={hintId} className={css.hint}>
        {intl.formatMessage({ id: 'HeroDrop.firsts.protector.formHint' })}
      </p>
      <div className={css.twoInputs}>
        <FieldSelect
          id={`${formId}.firstsProtectorType`}
          name="firstsProtectorType"
          className={css.input}
          label={intl.formatMessage({ id: 'HeroDrop.firsts.protector.typeLabel' })}
          aria-describedby={hintId}
        >
          <option value="">{intl.formatMessage({ id: 'HeroDrop.firsts.protector.none' })}</option>
          {configFirsts.protectorTypes.map(type => (
            <option key={type} value={type}>
              {intl.formatMessage({ id: `HeroDrop.firsts.protector.type.${type}` })}
            </option>
          ))}
        </FieldSelect>
        {typeInput.value ? (
          <FieldCurrencyInput
            id={`${formId}.firstsProtectorPrice`}
            name="firstsProtectorPrice"
            className={css.input}
            label={intl.formatMessage({ id: 'HeroDrop.firsts.protector.priceLabel' })}
            placeholder={intl.formatMessage({ id: 'HeroDrop.firsts.protector.pricePlaceholder' })}
            currencyConfig={appSettings.getCurrencyFormatting(currency)}
            validate={priceCheck}
          />
        ) : null}
      </div>
    </fieldset>
  );
};

/**
 * The price step's starting values for these fields.
 */
export const firstsPriceInitialValues = (publicData, currency) => {
  const { retailPrice, releaseYear } = publicData || {};
  const protector = protectorOf(publicData, PROTECTOR_RULES);
  return {
    firstsRetailPrice:
      Number.isInteger(retailPrice) && retailPrice > 0 ? new Money(retailPrice, currency) : null,
    firstsReleaseYear: Number.isInteger(releaseYear) ? `${releaseYear}` : '',
    // Add a Protector (13)
    firstsProtectorType: protector ? protector.type : '',
    firstsProtectorPrice: protector ? new Money(protector.priceCents, currency) : null,
  };
};

/**
 * What the price step saves for these fields: { publicData } to add to the update. A feature
 * that is off changes nothing.
 *
 * @param {Object} values the form's values
 * @param {{ retailCheck: boolean, protector: boolean }} isOn which features are on
 * @returns {Object}
 */
export const firstsPriceUpdate = (values, isOn) => {
  const retailMaybe = () => {
    const amount = values?.firstsRetailPrice?.amount;
    const year = Number(values?.firstsReleaseYear);
    return {
      retailPrice: Number.isInteger(amount) && amount > 0 ? amount : null,
      releaseYear:
        `${values?.firstsReleaseYear || ''}`.trim() !== '' && Number.isInteger(year) ? year : null,
    };
  };
  const protectorMaybe = () => {
    const type = values?.firstsProtectorType;
    const amount = values?.firstsProtectorPrice?.amount;
    const protector = protectorOf({ protectorType: type, protectorPrice: amount }, PROTECTOR_RULES);
    return {
      protectorType: protector ? protector.type : null,
      protectorPrice: protector ? protector.priceCents : null,
    };
  };
  return {
    ...(isOn?.retailCheck ? retailMaybe() : {}),
    ...(isOn?.protector ? protectorMaybe() : {}),
  };
};
