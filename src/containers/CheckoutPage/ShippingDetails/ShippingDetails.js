import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, intlShape } from '../../../util/reactIntl';
import * as validators from '../../../util/validators';
import getCountryCodes from '../../../translations/countryCodes';
import { countriesOf, isInternational } from '../../../util/capeswapShipsToCore';
import { usesUsStates, usZipOk } from '../../../util/capeswapUsStates';
import shipsToCss from '../../../components/CapeSwapShipsTo/CapeSwapShipsTo.module.css';

import { FieldSelect, FieldTextInput, Heading } from '../../../components';
// The same state dropdown and list of states as Account settings > Addresses
import FieldUsState from '../../../components/FieldUsState/FieldUsState';

import css from './ShippingDetails.module.css';

/**
 * A component that displays the shipping details form on the checkout page.
 *
 * @component
 * @param {Object} props
 * @param {string} props.rootClassName - The root class name for the shipping details
 * @param {string} props.className - The class name for the shipping details
 * @param {string} props.locale - The locale
 * @param {intlShape} props.intl - The intl object
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {Object} props.formApi - The form API from React Final Form
 * @param {string} props.fieldId - The field ID
 * @param {boolean} [props.fast] - CapeSwap faster checkout (CHECKOUT_FAST): keyboards and
 *   autofill hints that fit each field
 * @param {boolean} [props.hideHeading] - CapeSwap faster checkout: the heading is drawn by the
 *   address picker around these fields (CheckoutAddress.js)
 * @param {boolean} [props.hidden] - CapeSwap faster checkout: keep the fields in the form but off
 *   the page (a saved address fills them)
 *
 * CapeSwap ships within the United States. A US address (or one with no country picked yet)
 * picks its state from the dropdown, and the state is required. The labels are the ones of
 * Account settings > Addresses (HeroDrop.addresses.*), so the two forms say the same thing.
 * Another country (only offered while "Ships to my country" is off) keeps the template's
 * free text state box, which may stay empty.
 */
const ShippingDetails = props => {
  const {
    rootClassName,
    className,
    locale,
    intl,
    disabled,
    formApi,
    fieldId,
    shipsTo = null,
    country = null,
    fast = false,
    hideHeading = false,
    hidden = false,
  } = props;
  const classes = classNames(rootClassName || css.root, className);
  // CapeSwap faster checkout: names, streets and cities are not "spelling mistakes", and a
  // phone's keyboard starts each word of a name with a capital letter
  const wordsMaybe = fast ? { autoCapitalize: 'words', spellCheck: false } : {};
  const plainMaybe = fast ? { spellCheck: false } : {};

  const optionalText = intl.formatMessage({
    id: 'ShippingDetails.optionalText',
  });
  // The words of Account settings > Addresses
  const addressText = id => intl.formatMessage({ id: `HeroDrop.addresses.${id}` });
  const usAddress = usesUsStates(country);

  // Use the language set in config.localization.locale to get the correct translations of the country names
  const allCountryCodes = getCountryCodes(locale);
  // CapeSwap Ships to my country (22 features, 12): only the countries this listing ships to
  // can be picked (the server checks the country again). shipsTo is null while the feature
  // is off, and then every country is offered.
  const shipsToCountries = shipsTo ? countriesOf(shipsTo) : null;
  const countryCodes = shipsToCountries
    ? allCountryCodes.filter(c => shipsToCountries.includes(c.code))
    : allCountryCodes;

  return (
    <div className={classes} hidden={hidden}>
      {hideHeading ? null : (
        <Heading as="h3" rootClassName={css.heading}>
          <FormattedMessage id="ShippingDetails.title" />
        </Heading>
      )}
      <FieldTextInput
        id={`${fieldId}.recipientName`}
        name="recipientName"
        disabled={disabled}
        className={css.fieldFullWidth}
        type="text"
        autoComplete="shipping name"
        {...wordsMaybe}
        label={addressText('nameLabel')}
        placeholder={intl.formatMessage({
          id: 'ShippingDetails.recipientNamePlaceholder',
        })}
        validate={validators.required(addressText('nameRequired'))}
        onUnmount={() => formApi.change('recipientName', undefined)}
      />
      <FieldTextInput
        id={`${fieldId}.recipientPhoneNumber`}
        name="recipientPhoneNumber"
        disabled={disabled}
        className={css.fieldFullWidth}
        // User friction #32: the phone keypad, not the letters keyboard
        type="tel"
        inputMode="tel"
        // "tel" is the autofill word browsers know for a phone number (fix #50)
        autoComplete="shipping tel"
        label={addressText('phoneLabel')}
        placeholder={intl.formatMessage({ id: 'HeroDrop.address.phonePlaceholder' })}
        onUnmount={() => formApi.change('recipientPhoneNumber', undefined)}
      />
      <div className={css.formRow}>
        <FieldTextInput
          id={`${fieldId}.recipientAddressLine1`}
          name="recipientAddressLine1"
          disabled={disabled}
          className={css.field}
          type="text"
          autoComplete="shipping address-line1"
          {...wordsMaybe}
          label={addressText('line1Label')}
          placeholder={intl.formatMessage({ id: 'HeroDrop.address.line1Placeholder' })}
          validate={validators.required(addressText('line1Required'))}
          onUnmount={() => formApi.change('recipientAddressLine1', undefined)}
        />

        <FieldTextInput
          id={`${fieldId}.recipientAddressLine2`}
          name="recipientAddressLine2"
          disabled={disabled}
          className={css.field}
          type="text"
          autoComplete="shipping address-line2"
          {...plainMaybe}
          label={addressText('line2Label')}
          placeholder={intl.formatMessage({ id: 'HeroDrop.address.line2Placeholder' })}
          onUnmount={() => formApi.change('recipientAddressLine2', undefined)}
        />
      </div>
      <div className={css.formRow}>
        <FieldTextInput
          id={`${fieldId}.recipientPostalCode`}
          name="recipientPostal"
          disabled={disabled}
          className={css.field}
          type="text"
          autoComplete="shipping postal-code"
          // CapeSwap faster checkout: the number keypad for a US ZIP code
          {...(fast && country === 'US' ? { inputMode: 'numeric' } : {})}
          {...(fast ? { autoCapitalize: 'characters', spellCheck: false } : {})}
          label={
            usAddress
              ? addressText('zipLabel')
              : intl.formatMessage({ id: 'ShippingDetails.postalCodeLabel' })
          }
          placeholder={intl.formatMessage({ id: 'HeroDrop.address.postalCodePlaceholder' })}
          // A US address needs a 5-digit ZIP code (or ZIP+4). Another country only needs one.
          // The country is read from the form as it is now, so a change of country is checked
          // with the right rule at once.
          validate={(value, allValues) =>
            usesUsStates(allValues?.recipientCountry)
              ? usZipOk(value)
                ? undefined
                : addressText('zipRequired')
              : validators.required(
                  intl.formatMessage({ id: 'ShippingDetails.postalCodeRequired' })
                )(value)
          }
          onUnmount={() => formApi.change('recipientPostal', undefined)}
        />

        <FieldTextInput
          id={`${fieldId}.recipientCity`}
          name="recipientCity"
          disabled={disabled}
          className={css.field}
          type="text"
          autoComplete="shipping address-level2"
          {...wordsMaybe}
          label={addressText('cityLabel')}
          placeholder={intl.formatMessage({ id: 'HeroDrop.address.cityPlaceholder' })}
          validate={validators.required(addressText('cityRequired'))}
          onUnmount={() => formApi.change('recipientCity', undefined)}
        />
      </div>
      <div className={css.formRow}>
        {usAddress ? (
          <FieldUsState
            id={`${fieldId}.recipientState`}
            name="recipientState"
            disabled={disabled}
            className={css.field}
            autoComplete="shipping address-level1"
            label={addressText('stateLabel')}
            placeholder={addressText('statePlaceholder')}
            requiredMessage={addressText('stateRequired')}
          />
        ) : (
          <FieldTextInput
            id={`${fieldId}.recipientState`}
            name="recipientState"
            disabled={disabled}
            className={css.field}
            type="text"
            autoComplete="shipping address-level1"
            {...(fast ? { autoCapitalize: 'characters', spellCheck: false } : {})}
            label={intl.formatMessage(
              { id: 'ShippingDetails.stateLabel' },
              { optionalText: optionalText }
            )}
            placeholder={intl.formatMessage({ id: 'ShippingDetails.statePlaceholder' })}
            onUnmount={() => formApi.change('recipientState', undefined)}
          />
        )}

        <FieldSelect
          id={`${fieldId}.recipientCountry`}
          name="recipientCountry"
          // User friction #32: lets the browser fill in the country with the rest of the address
          autoComplete="shipping country"
          disabled={disabled}
          className={css.field}
          label={addressText('countryLabel')}
          validate={validators.required(
            intl.formatMessage({ id: 'ShippingDetails.countryRequired' })
          )}
        >
          <option disabled value="">
            {intl.formatMessage({ id: 'ShippingDetails.countryPlaceholder' })}
          </option>
          {countryCodes.map(country => {
            return (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            );
          })}
        </FieldSelect>
        {shipsToCountries ? (
          <p className={shipsToCss.checkoutNote}>
            <FormattedMessage id={`HeroDrop.shipsTo.checkout.only.${shipsTo}`} />
          </p>
        ) : null}
        {shipsTo && isInternational(country) ? (
          <p className={shipsToCss.checkoutNote} role="status">
            <FormattedMessage id="HeroDrop.shipsTo.checkout.customs" />
          </p>
        ) : null}
      </div>
    </div>
  );
};

export default ShippingDetails;
