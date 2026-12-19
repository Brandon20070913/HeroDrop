/**
 * Note: This form is using card from Stripe Elements https://stripe.com/docs/stripe-js#elements
 * Card is not a Final Form field so it's not available trough Final Form.
 * It's also handled separately in handleSubmit function.
 *
 * HeroDrop: the card is asked with Stripe's three separate secure fields (card number, expiry
 * date, security code) instead of the one combined card box. See util/stripeCardFields.js.
 * Nothing about saving the card is different: the card number field is handed on as "card".
 */
import React, { Component } from 'react';
import { Form as FinalForm } from 'react-final-form';
import classNames from 'classnames';

import { useConfiguration } from '../../../context/configurationContext';
import { STRIPE_JS_LOADED_EVENT } from '../../../util/includeScripts';
import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { createCardFields, noCardErrors, CARD_FIELD_KEYS } from '../../../util/stripeCardFields';

import {
  Form,
  PrimaryButton,
  FieldTextInput,
  StripeCardFields,
  StripePaymentAddress,
  H4,
} from '../../../components';

import css from './PaymentMethodsForm.module.css';

/**
 * Translate a Stripe API error object.
 *
 * To keep up with possible keys from the Stripe API, see:
 *
 * https://stripe.com/docs/api#errors
 *
 * Note that at least at moment, the above link doesn't list all the
 * error codes that the API returns.
 *
 * @param {Object} intl - react-intl object from injectIntl
 * @param {Object} stripeError - error object from Stripe API
 *
 * @return {String} translation message for the specific Stripe error,
 * or the given error message (not translated) if the specific error
 * type/code is not defined in the translations
 *
 */
const stripeErrorTranslation = (intl, stripeError) => {
  const { message, code, type } = stripeError;

  if (!code || !type) {
    // Not a proper Stripe error object
    return intl.formatMessage({ id: 'PaymentMethodsForm.genericError' });
  }

  const translationId =
    type === 'validation_error'
      ? `PaymentMethodsForm.stripe.validation_error.${code}`
      : `PaymentMethodsForm.stripe.${type}`;

  return intl.formatMessage({
    id: translationId,
    defaultMessage: message,
  });
};

const initialState = {
  // HeroDrop: the message under each of the three card fields, or null
  cardErrors: noCardErrors(),
  cardValueValid: false,
};

/**
 * Payment methods form that asks for credit card info using Stripe Elements.
 *
 * When the card is valid and the user submits the form, a request is
 * sent to the Stripe API to handle card setup. `stripe.handleCardSetup`
 * may ask more details from cardholder if 3D security steps are needed.
 *
 * See: https://stripe.com/docs/payments/payment-intents
 *      https://stripe.com/docs/elements
 */
class PaymentMethodsForm extends Component {
  constructor(props) {
    super(props);
    this.state = initialState;
    this.handleCardValueChange = this.handleCardValueChange.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
    this.paymentForm = this.paymentForm.bind(this);
    this.handleStripeJsLoadedEvent = this.handleStripeJsLoadedEvent.bind(this);
    this.handleCardFieldsRef = this.handleCardFieldsRef.bind(this);
    this.finalFormAPI = null;
    this.stripe = null;
    // HeroDrop: Stripe's three card fields, and the one of them that is handed on as "card"
    this.cardFields = null;
    this.card = null;
  }

  // The part of the form that holds the three marked places for the card fields
  handleCardFieldsRef(el) {
    this.cardContainer = el;
  }

  handleStripeJsLoadedEvent() {
    if (this.stripe || typeof window === 'undefined' || !window.Stripe) {
      return;
    }
    const publishableKey = this.props.config?.stripe?.publishableKey;
    if (!publishableKey) {
      return;
    }

    window.removeEventListener(STRIPE_JS_LOADED_EVENT, this.handleStripeJsLoadedEvent);

    this.stripe = window.Stripe(publishableKey);

    // HeroDrop: three separate Stripe fields, put into the three marked places of the form
    // (see the StripeCardFields component).
    this.cardFields = createCardFields(this.stripe, this.handleCardValueChange);
    this.cardFields.mount(this.cardContainer);
    // The card number field stands for the whole card when it is saved.
    // Stripe reads the expiry date and the security code from the two fields made with it.
    this.card = this.cardFields.cardNumber;
  }

  componentDidMount() {
    const publishableKey = this.props.config?.stripe?.publishableKey;
    if (!publishableKey) {
      return;
    }

    window.addEventListener(STRIPE_JS_LOADED_EVENT, this.handleStripeJsLoadedEvent);
    this.handleStripeJsLoadedEvent();
  }
  componentWillUnmount() {
    window.removeEventListener(STRIPE_JS_LOADED_EVENT, this.handleStripeJsLoadedEvent);
    if (this.cardFields) {
      this.cardFields.unmount();
    }
    this.cardFields = null;
    this.card = null;
  }
  // HeroDrop: called when any of the three card fields changes. "complete" is true when all
  // three are filled in correctly. "errors" has Stripe's error (or null) for each field.
  // The separate fields do not ask for a postal code: it comes from the billing address.
  handleCardValueChange({ complete, errors }) {
    const { intl } = this.props;
    const cardErrors = CARD_FIELD_KEYS.reduce(
      (messages, key) => ({
        ...messages,
        [key]: errors?.[key] ? stripeErrorTranslation(intl, errors[key]) : null,
      }),
      {}
    );

    this.setState({ cardErrors, cardValueValid: !!complete });
  }
  handleSubmit(values) {
    const { onSubmit, inProgress, formId } = this.props;
    const cardInputNeedsAttention = !this.state.cardValueValid;

    if (inProgress || cardInputNeedsAttention) {
      // Already submitting or card value incomplete/invalid
      return;
    }

    const params = {
      stripe: this.stripe,
      card: this.card,
      formId,
      formValues: values,
    };

    onSubmit(params);
  }

  paymentForm(formRenderProps) {
    const {
      className,
      rootClassName,
      inProgress: submitInProgress,
      formId,
      intl,
      invalid,
      handleSubmit,
      addPaymentMethodError,
      deletePaymentMethodError,
      createStripeCustomerError,
      handleCardSetupError,
      form,
      config,
    } = formRenderProps;

    this.finalFormAPI = form;
    const cardInputNeedsAttention = !this.state.cardValueValid;
    const submitDisabled = invalid || cardInputNeedsAttention || submitInProgress;
    // As before, card field messages are hidden while the card is being saved
    const cardErrors = submitInProgress ? noCardErrors() : this.state.cardErrors;
    const classes = classNames(rootClassName || css.root, className);

    const hasErrors =
      addPaymentMethodError ||
      deletePaymentMethodError ||
      createStripeCustomerError ||
      handleCardSetupError;

    const errorMessage = intl.formatMessage({ id: 'PaymentMethodsForm.genericError' });

    const billingDetailsNameLabel = intl.formatMessage({
      id: 'PaymentMethodsForm.billingDetailsNameLabel',
    });

    const billingDetailsNamePlaceholder = intl.formatMessage({
      id: 'PaymentMethodsForm.billingDetailsNamePlaceholder',
    });

    // Fix round 3: US spelling ("authorize"), the same words as at checkout
    const infoText = intl.formatMessage(
      {
        id: 'HeroDrop.payment.cardAuthorization',
      },
      { marketplaceName: config.marketplaceName }
    );

    // Stripe recommends asking billing address.
    // In PaymentMethodsForm, we send name and email as billing details, but address only if it exists.
    // HeroDrop: no "card" is passed. The combined card box had its own postal code inside that
    // was kept in step with this address. The separate card fields have none.
    const billingAddress = (
      <StripePaymentAddress
        intl={intl}
        form={form}
        fieldId={formId}
        locale={config.localization.locale}
      />
    );

    // HeroDrop: the name is asked first in the "Credit card" part
    const cardholderNameField = (
      <FieldTextInput
        type="text"
        id="name"
        name="name"
        autoComplete="cc-name"
        label={billingDetailsNameLabel}
        placeholder={billingDetailsNamePlaceholder}
      />
    );

    const hasStripeKey = config.stripe.publishableKey;

    return hasStripeKey ? (
      <Form className={classes} onSubmit={handleSubmit}>
        <StripeCardFields
          formId={formId}
          fieldsRef={this.handleCardFieldsRef}
          errors={cardErrors}
          nameField={cardholderNameField}
          headingAs="h2"
        />
        <div className={css.infoText}>{infoText}</div>
        <div className={css.paymentAddressField}>
          <H4 as="h3" className={css.billingHeading}>
            <FormattedMessage id="PaymentMethodsForm.billingDetails" />
          </H4>

          {billingAddress}
        </div>

        <div className={css.submitContainer}>
          {hasErrors ? (
            <span className={css.errorMessage}>
              {hasErrors.message ? hasErrors.message : errorMessage}
            </span>
          ) : null}
          <PrimaryButton
            className={css.submitButton}
            type="submit"
            inProgress={submitInProgress}
            disabled={submitDisabled}
          >
            <FormattedMessage id="PaymentMethodsForm.submitPaymentInfo" />
          </PrimaryButton>
        </div>
      </Form>
    ) : (
      <div className={css.missingStripeKey}>
        <FormattedMessage id="PaymentMethodsForm.missingStripeKey" />
      </div>
    );
  }

  render() {
    const { onSubmit, ...rest } = this.props;
    return <FinalForm onSubmit={this.handleSubmit} {...rest} render={this.paymentForm} />;
  }
}

/**
 * PaymentMethodsForm
 *
 * @component
 * @param {Object} props
 * @param {string} [props.formId] - The form ID
 * @param {Function} props.onSubmit - The function to handle form submission
 * @param {propTypes.error} props.addPaymentMethodError - The add payment method error
 * @param {propTypes.error} props.deletePaymentMethodError - The delete payment method error
 * @param {propTypes.error} props.createStripeCustomerError - The create stripe customer error
 * @param {propTypes.error} props.handleCardSetupError - The handle card setup error
 * @returns {JSX.Element} EnhancedPaymentMethodsForm component
 */
const EnhancedPaymentMethodsForm = props => {
  const config = useConfiguration();
  const intl = useIntl();
  return <PaymentMethodsForm config={config} intl={intl} {...props} />;
};

export default EnhancedPaymentMethodsForm;
