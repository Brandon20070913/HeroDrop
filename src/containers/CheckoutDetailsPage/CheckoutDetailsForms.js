import React, { useState } from 'react';
import { Form as FinalForm } from 'react-final-form';
import arrayMutators from 'final-form-arrays';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import * as validators from '../../util/validators';

import {
  CustomExtendedDataField,
  FieldCheckboxGroup,
  FieldTextInput,
  Form,
  PrimaryButton,
} from '../../components';

// The create account form's own fields, for the guest form (New 12, 2)
import UserFieldDisplayName from '../AuthenticationPage/UserFieldDisplayName';
import UserFieldPhoneNumber from '../AuthenticationPage/UserFieldPhoneNumber';

import css from './CheckoutDetailsPage.module.css';

// A link to one of the policy pages. It opens in a new tab, so the checkout stays open here.
const NewTabLink = ({ href, children, label }) => (
  <a
    className={css.inlineLink}
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={label}
  >
    {children}
  </a>
);

// The terms tick box: the same text, links and rule as on the create account page (the links
// open in a new tab, so the checkout stays open here). Never ticked for the visitor.
const TermsBox = props => {
  const { id, termsHref, privacyHref, intl } = props;
  const newTab = intl.formatMessage({ id: 'HeroDrop.checkoutDetails.opensInNewTab' });
  const termsText = intl.formatMessage({
    id: 'AuthenticationPage.termsAndConditionsTermsLinkText',
  });
  const privacyText = intl.formatMessage({
    id: 'AuthenticationPage.termsAndConditionsPrivacyLinkText',
  });
  const termsLink = (
    <NewTabLink key="terms" href={termsHref} label={`${termsText} ${newTab}`}>
      {termsText}
    </NewTabLink>
  );
  const privacyLink = (
    <NewTabLink key="privacy" href={privacyHref} label={`${privacyText} ${newTab}`}>
      {privacyText}
    </NewTabLink>
  );
  return (
    <FieldCheckboxGroup
      className={css.terms}
      name="terms"
      id={id}
      optionLabelClassName={css.termsText}
      options={[
        {
          key: 'tos-and-privacy',
          label: intl.formatMessage(
            { id: 'AuthenticationPage.termsAndConditionsAcceptText' },
            { termsLink, privacyLink }
          ),
        },
      ]}
      validate={validators.requiredFieldArrayCheckbox(
        intl.formatMessage({ id: 'AuthenticationPage.termsAndConditionsAcceptRequired' })
      )}
    />
  );
};

const useEmailValidators = intl =>
  validators.composeValidators(
    validators.required(intl.formatMessage({ id: 'SignupForm.emailRequired' })),
    validators.emailFormatValid(intl.formatMessage({ id: 'SignupForm.emailInvalid' }))
  );

// The same password rule as on the create account page
const isPasswordUsedMoreThanOnce = values => {
  const pw = values?.password;
  if (pw == null || pw.length < validators.PASSWORD_MIN_LENGTH) {
    return false;
  }
  return [values.email, values.fname, values.lname].includes(pw);
};

/**
 * HeroDrop: the short "create your account" form of the "Your details" step: email, first name,
 * last name, password and the terms tick box (never ticked for the visitor).
 *
 * @component
 * @param {Object} props
 * @param {Function} props.onSubmit called with { email, fname, lname, password, terms }
 * @param {boolean} props.inProgress true while the account is being made
 * @param {Object?} props.initialValues values to start with, e.g. { email }
 * @param {string} props.termsHref the address of the terms of service page
 * @param {string} props.privacyHref the address of the privacy policy page
 * @param {ReactNode?} props.notice a note to show above the button (an error, or the
 * "you already have an account" box)
 * @returns {JSX.Element}
 */
export const YourDetailsForm = props => {
  const { onSubmit, inProgress, initialValues, termsHref, privacyHref, notice } = props;
  const intl = useIntl();
  // Taken once: what the visitor typed stays in the form after an answer comes back
  const [startValues] = useState(initialValues);
  const emailValidators = useEmailValidators(intl);
  const passwordValidators = validators.composeValidators(
    validators.requiredStringNoTrim(intl.formatMessage({ id: 'SignupForm.passwordRequired' })),
    validators.minLength(
      intl.formatMessage(
        { id: 'SignupForm.passwordTooShort' },
        { minLength: validators.PASSWORD_MIN_LENGTH }
      ),
      validators.PASSWORD_MIN_LENGTH
    ),
    validators.maxLength(
      intl.formatMessage(
        { id: 'SignupForm.passwordTooLong' },
        { maxLength: validators.PASSWORD_MAX_LENGTH }
      ),
      validators.PASSWORD_MAX_LENGTH
    )
  );

  return (
    <FinalForm
      onSubmit={onSubmit}
      initialValues={startValues}
      mutators={{ ...arrayMutators }}
      render={({ handleSubmit, invalid, values }) => {
        const passwordRepeated = isPasswordUsedMoreThanOnce(values);
        return (
          <Form className={css.form} onSubmit={handleSubmit} data-testid="your-details-form">
            <FieldTextInput
              className={css.field}
              type="email"
              id="CheckoutDetails.email"
              name="email"
              autoComplete="email"
              label={intl.formatMessage({ id: 'SignupForm.emailLabel' })}
              validate={emailValidators}
            />
            <div className={css.nameRow}>
              <FieldTextInput
                className={css.field}
                type="text"
                id="CheckoutDetails.fname"
                name="fname"
                autoComplete="given-name"
                label={intl.formatMessage({ id: 'SignupForm.firstNameLabel' })}
                validate={validators.required(
                  intl.formatMessage({ id: 'SignupForm.firstNameRequired' })
                )}
              />
              <FieldTextInput
                className={css.field}
                type="text"
                id="CheckoutDetails.lname"
                name="lname"
                autoComplete="family-name"
                label={intl.formatMessage({ id: 'SignupForm.lastNameLabel' })}
                validate={validators.required(
                  intl.formatMessage({ id: 'SignupForm.lastNameRequired' })
                )}
              />
            </div>
            <FieldTextInput
              className={css.field}
              type="password"
              id="CheckoutDetails.password"
              name="password"
              autoComplete="new-password"
              label={intl.formatMessage({ id: 'SignupForm.passwordLabel' })}
              validate={passwordValidators}
            />
            <p className={css.hint}>
              <FormattedMessage
                id="HeroDrop.checkoutDetails.passwordHint"
                values={{ minLength: validators.PASSWORD_MIN_LENGTH }}
              />
            </p>

            <TermsBox
              id="CheckoutDetails.terms"
              termsHref={termsHref}
              privacyHref={privacyHref}
              intl={intl}
            />

            {passwordRepeated ? (
              <p className={css.errorNote} role="alert">
                <FormattedMessage id="SignupForm.passwordRepeatedOnOtherFields" />
              </p>
            ) : null}
            {notice}

            <PrimaryButton
              className={css.submit}
              type="submit"
              inProgress={inProgress}
              disabled={invalid || inProgress || passwordRepeated}
            >
              <FormattedMessage id="HeroDrop.checkoutDetails.submit" />
            </PrimaryButton>
          </Form>
        );
      }}
    />
  );
};

const GUEST_FORM_ID = 'CheckoutDetails.guest';

/**
 * CapeSwap New 12 (2), guest checkout: the "Continue as a guest" form of the "Your details"
 * step. No password: email, first name, last name, the fields Console marks as required at
 * sign-up (see guestExtraFieldsOf) and the terms tick box (never ticked for the visitor).
 *
 * @component
 * @param {Object} props
 * @param {Function} props.onSubmit called with the form's values ({ email, fname, lname, terms,
 * and the extra fields })
 * @param {boolean} props.inProgress true while the account is being made
 * @param {Object?} props.initialValues values to start with, e.g. { email }
 * @param {string} props.termsHref the address of the terms of service page
 * @param {string} props.privacyHref the address of the privacy policy page
 * @param {Object} props.extraFields from guestExtraFieldsOf: { displayName, phoneNumber,
 * userFieldProps, userTypeConfig }
 * @param {ReactNode?} props.notice a note to show above the button (an error, or the
 * "you already have an account" box)
 * @returns {JSX.Element}
 */
export const GuestDetailsForm = props => {
  const {
    onSubmit,
    inProgress,
    initialValues,
    termsHref,
    privacyHref,
    extraFields = {},
    notice,
  } = props;
  const intl = useIntl();
  // Taken once: what the visitor typed stays in the form after an answer comes back
  const [startValues] = useState(initialValues);
  const emailValidators = useEmailValidators(intl);
  const { displayName, phoneNumber, userFieldProps = [], userTypeConfig } = extraFields;

  return (
    <FinalForm
      onSubmit={onSubmit}
      initialValues={startValues}
      mutators={{ ...arrayMutators }}
      render={({ handleSubmit, invalid }) => (
        <Form className={css.form} onSubmit={handleSubmit} data-testid="guest-details-form">
          <FieldTextInput
            className={css.field}
            type="email"
            id={`${GUEST_FORM_ID}.email`}
            name="email"
            autoComplete="email"
            label={intl.formatMessage({ id: 'SignupForm.emailLabel' })}
            validate={emailValidators}
          />
          <p className={css.hint}>
            <FormattedMessage id="HeroDrop.guestCheckout.setPasswordLater" />
          </p>
          <div className={css.nameRow}>
            <FieldTextInput
              className={css.field}
              type="text"
              id={`${GUEST_FORM_ID}.fname`}
              name="fname"
              autoComplete="given-name"
              label={intl.formatMessage({ id: 'SignupForm.firstNameLabel' })}
              validate={validators.required(
                intl.formatMessage({ id: 'SignupForm.firstNameRequired' })
              )}
            />
            <FieldTextInput
              className={css.field}
              type="text"
              id={`${GUEST_FORM_ID}.lname`}
              name="lname"
              autoComplete="family-name"
              label={intl.formatMessage({ id: 'SignupForm.lastNameLabel' })}
              validate={validators.required(
                intl.formatMessage({ id: 'SignupForm.lastNameRequired' })
              )}
            />
          </div>

          {/* Only what the create account form requires, with its own labels and rules */}
          {displayName ? (
            <UserFieldDisplayName
              formId={GUEST_FORM_ID}
              formName="SignupForm"
              className={css.field}
              userTypeConfig={userTypeConfig}
              intl={intl}
            />
          ) : null}
          {phoneNumber ? (
            <UserFieldPhoneNumber
              formId={GUEST_FORM_ID}
              formName="SignupForm"
              className={css.field}
              userTypeConfig={userTypeConfig}
              intl={intl}
            />
          ) : null}
          {userFieldProps.map(({ key, ...fieldProps }) => (
            <div className={css.field} key={key}>
              <CustomExtendedDataField {...fieldProps} formId={GUEST_FORM_ID} />
            </div>
          ))}

          <TermsBox
            id={`${GUEST_FORM_ID}.terms`}
            termsHref={termsHref}
            privacyHref={privacyHref}
            intl={intl}
          />

          {notice}

          <PrimaryButton
            className={css.submit}
            type="submit"
            inProgress={inProgress}
            disabled={invalid || inProgress}
          >
            <FormattedMessage id="HeroDrop.checkoutDetails.submit" />
          </PrimaryButton>
        </Form>
      )}
    />
  );
};

/**
 * HeroDrop: the log-in form of the "Your details" step, for a visitor who has an account.
 *
 * @component
 * @param {Object} props
 * @param {Function} props.onSubmit called with { email, password }
 * @param {boolean} props.inProgress true while logging in
 * @param {Object?} props.initialValues values to start with, e.g. { email }
 * @param {string} props.forgotPasswordHref the address of the forgot password page
 * @param {ReactNode?} props.notice an error to show above the button
 * @returns {JSX.Element}
 */
export const LogInForm = props => {
  const { onSubmit, inProgress, initialValues, forgotPasswordHref, notice } = props;
  const intl = useIntl();
  // Taken once: what the visitor typed stays in the form after an answer comes back
  const [startValues] = useState(initialValues);
  const emailValidators = useEmailValidators(intl);
  const passwordRequired = validators.requiredStringNoTrim(
    intl.formatMessage({ id: 'LoginForm.passwordRequired' })
  );

  return (
    <FinalForm
      onSubmit={onSubmit}
      initialValues={startValues}
      render={({ handleSubmit, invalid }) => (
        <Form className={css.form} onSubmit={handleSubmit} data-testid="log-in-form">
          <FieldTextInput
            className={css.field}
            type="email"
            id="CheckoutDetails.loginEmail"
            name="email"
            autoComplete="email"
            label={intl.formatMessage({ id: 'LoginForm.emailLabel' })}
            validate={emailValidators}
          />
          <FieldTextInput
            className={css.field}
            type="password"
            id="CheckoutDetails.loginPassword"
            name="password"
            autoComplete="current-password"
            label={intl.formatMessage({ id: 'LoginForm.passwordLabel' })}
            validate={passwordRequired}
          />
          <p className={css.hint}>
            <a
              className={css.inlineLink}
              href={forgotPasswordHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={intl.formatMessage({
                id: 'HeroDrop.checkoutDetails.forgotPasswordLabel',
              })}
            >
              <FormattedMessage id="HeroDrop.checkoutDetails.forgotPassword" />
            </a>
          </p>

          {notice}

          <PrimaryButton
            className={css.submit}
            type="submit"
            inProgress={inProgress}
            disabled={invalid || inProgress}
          >
            <FormattedMessage id="HeroDrop.checkoutDetails.logInSubmit" />
          </PrimaryButton>
        </Form>
      )}
    />
  );
};
