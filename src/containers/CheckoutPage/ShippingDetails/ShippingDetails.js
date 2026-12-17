import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, intlShape } from '../../../util/reactIntl';
import * as validators from '../../../util/validators';
import getCountryCodes from '../../../translations/countryCodes';
import { countriesOf, isInternational } from '../../../util/capeswapShipsToCore';
import shipsToCss from '../../../components/CapeSwapShipsTo/CapeSwapShipsTo.module.css';

import { FieldSelect, FieldTextInput, Heading } from '../../../components';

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
        label={intl.formatMessage({ id: 'ShippingDetails.recipientNameLabel' })}
        placeholder={intl.formatMessage({
          id: 'ShippingDetails.recipientNamePlaceholder',
        })}
        validate={validators.required(
          intl.formatMessage({ id: 'ShippingDetails.recipientNameRequired' })
        )}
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
        label={intl.formatMessage(
          { id: 'ShippingDetails.recipientPhoneNumberLabel' },
          { optionalText: optionalText }
        )}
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
          label={intl.formatMessage({ id: 'ShippingDetails.addressLine1Label' })}
          placeholder={intl.formatMessage({ id: 'HeroDrop.address.line1Placeholder' })}
          validate={validators.required(
            intl.formatMessage({ id: 'ShippingDetails.addressLine1Required' })
          )}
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
          label={intl.formatMessage(
            { id: 'ShippingDetails.addressLine2Label' },
            { optionalText: optionalText }
          )}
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
          label={intl.formatMessage({ id: 'ShippingDetails.postalCodeLabel' })}
          placeholder={intl.formatMessage({ id: 'HeroDrop.address.postalCodePlaceholder' })}
          validate={validators.required(
            intl.formatMessage({ id: 'ShippingDetails.postalCodeRequired' })
          )}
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
          label={intl.formatMessage({ id: 'ShippingDetails.cityLabel' })}
          placeholder={intl.formatMessage({ id: 'HeroDrop.address.cityPlaceholder' })}
          validate={validators.required(intl.formatMessage({ id: 'ShippingDetails.cityRequired' }))}
          onUnmount={() => formApi.change('recipientCity', undefined)}
        />
      </div>
      <div className={css.formRow}>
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

        <FieldSelect
          id={`${fieldId}.recipientCountry`}
          name="recipientCountry"
          // User friction #32: lets the browser fill in the country with the rest of the address
          autoComplete="shipping country"
          disabled={disabled}
          className={css.field}
          label={intl.formatMessage({ id: 'ShippingDetails.countryLabel' })}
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
