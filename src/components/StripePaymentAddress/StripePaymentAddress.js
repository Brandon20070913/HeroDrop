import React from 'react';
import { useField } from 'react-final-form';

import { intlShape } from '../../util/reactIntl';
import * as validators from '../../util/validators';
import getCountryCodes from '../../translations/countryCodes';
import { usesUsStates, usZipOk } from '../../util/capeswapUsStates';
import { FieldTextInput, FieldSelect } from '../../components';
// CapeSwap: the same state dropdown and list of states as the shipping address
import FieldUsState from '../FieldUsState/FieldUsState';

import css from './StripePaymentAddress.module.css';

/**
 * A component that renders a Stripe payment address.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {intlShape} props.intl - The intl object
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {Object} props.form - The form object
 * @param {string} props.fieldId - The field id
 * @param {Object} props.card - The card object
 * @param {string} props.locale - The locale
 * @returns {JSX.Element}
 *
 * CapeSwap: a card can come from any country, so the billing address keeps every country. A US
 * billing address (or one with no country picked yet) picks its state from the dropdown of the
 * shipping address, and the state is required. Its ZIP code needs 5 digits. Another country keeps
 * the free text state box, which may stay empty, and any postal code. The labels are the ones of Account settings > Addresses.
 */
const StripePaymentAddress = props => {
  const { className, intl, disabled, form, fieldId, card, locale } = props;
  // The billing country picked right now
  const {
    input: { value: billingCountry },
  } = useField('country', { subscription: { value: true } });
  const usAddress = usesUsStates(billingCountry);
  // The words of Account settings > Addresses
  const addressText = id => intl.formatMessage({ id: `HeroDrop.addresses.${id}` });

  const optionalText = intl.formatMessage({
    id: 'StripePaymentAddress.optionalText',
  });

  const addressLine1Label = addressText('line1Label');
  // User friction #32: US examples. New names, because Console holds the old ones.
  const addressLine1Placeholder = intl.formatMessage({ id: 'HeroDrop.address.line1Placeholder' });
  const addressLine1Required = validators.required(addressText('line1Required'));

  const addressLine2Label = addressText('line2Label');

  const addressLine2Placeholder = intl.formatMessage({ id: 'HeroDrop.address.line2Placeholder' });

  const postalCodeLabel = usAddress
    ? addressText('zipLabel')
    : intl.formatMessage({ id: 'StripePaymentAddress.postalCodeLabel' });
  const postalCodePlaceholder = intl.formatMessage({
    id: 'HeroDrop.address.postalCodePlaceholder',
  });
  // A US billing address needs a 5-digit ZIP code (or ZIP+4), like the shipping address.
  // Another country only needs a postal code. The country is read from the form as it is now,
  // so a change of country is checked with the right rule at once.
  const otherPostalRequired = validators.required(
    intl.formatMessage({
      id: 'StripePaymentAddress.postalCodeRequired',
    })
  );
  const postalCodeRequired = (value, allValues) =>
    usesUsStates(allValues?.country)
      ? usZipOk(value)
        ? undefined
        : addressText('zipRequired')
      : otherPostalRequired(value);

  const cityLabel = addressText('cityLabel');
  const cityPlaceholder = intl.formatMessage({ id: 'HeroDrop.address.cityPlaceholder' });
  const cityRequired = validators.required(addressText('cityRequired'));

  const stateLabel = intl.formatMessage(
    { id: 'StripePaymentAddress.stateLabel' },
    { optionalText: optionalText }
  );
  const statePlaceholder = intl.formatMessage({ id: 'StripePaymentAddress.statePlaceholder' });

  const countryLabel = addressText('countryLabel');
  const countryPlaceholder = intl.formatMessage({ id: 'StripePaymentAddress.countryPlaceholder' });
  const countryRequired = validators.required(
    intl.formatMessage({
      id: 'StripePaymentAddress.countryRequired',
    })
  );

  const handleOnChange = event => {
    const value = event.target.value;
    form.change('postal', value);
    // Card Element may be absent (e.g. some Stripe push payment flows); only sync to Stripe then.
    if (card) {
      card.update({ value: { postalCode: value } });
    }
  };

  // Use the language set in config.localization.locale to get the correct translations of the country names
  const countryCodes = getCountryCodes(locale);

  return (
    <div className={className ? className : css.root}>
      <div className={css.formRow}>
        <FieldTextInput
          id={`${fieldId}.addressLine1`}
          name="addressLine1"
          disabled={disabled}
          className={css.field}
          type="text"
          autoComplete="billing address-line1"
          label={addressLine1Label}
          placeholder={addressLine1Placeholder}
          validate={addressLine1Required}
          onUnmount={() => form.change('addressLine1', undefined)}
        />

        <FieldTextInput
          id={`${fieldId}.addressLine2`}
          name="addressLine2"
          disabled={disabled}
          className={css.field}
          type="text"
          autoComplete="billing address-line2"
          label={addressLine2Label}
          placeholder={addressLine2Placeholder}
          onUnmount={() => form.change('addressLine2', undefined)}
        />
      </div>
      <div className={css.formRow}>
        <FieldTextInput
          id={`${fieldId}.postalCode`}
          name="postal"
          disabled={disabled}
          className={css.field}
          type="text"
          autoComplete="billing postal-code"
          label={postalCodeLabel}
          placeholder={postalCodePlaceholder}
          validate={postalCodeRequired}
          onUnmount={() => form.change('postal', undefined)}
          onChange={event => handleOnChange(event)}
        />

        <FieldTextInput
          id={`${fieldId}.city`}
          name="city"
          disabled={disabled}
          className={css.field}
          type="text"
          autoComplete="billing address-level2"
          label={cityLabel}
          placeholder={cityPlaceholder}
          validate={cityRequired}
          onUnmount={() => form.change('city', undefined)}
        />
      </div>
      <div className={css.formRow}>
        {usAddress ? (
          <FieldUsState
            id={`${fieldId}.state`}
            name="state"
            disabled={disabled}
            className={css.field}
            autoComplete="billing address-level1"
            label={addressText('stateLabel')}
            placeholder={addressText('statePlaceholder')}
            requiredMessage={addressText('stateRequired')}
          />
        ) : (
          <FieldTextInput
            id={`${fieldId}.state`}
            name="state"
            disabled={disabled}
            className={css.field}
            type="text"
            autoComplete="billing address-level1"
            label={stateLabel}
            placeholder={statePlaceholder}
            onUnmount={() => form.change('state', undefined)}
          />
        )}

        <FieldSelect
          id={`${fieldId}.country`}
          name="country"
          autoComplete="billing country"
          disabled={disabled}
          className={css.field}
          label={countryLabel}
          validate={countryRequired}
        >
          <option disabled value="">
            {countryPlaceholder}
          </option>
          {countryCodes.map(country => {
            return (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            );
          })}
        </FieldSelect>
      </div>
    </div>
  );
};

export default StripePaymentAddress;
