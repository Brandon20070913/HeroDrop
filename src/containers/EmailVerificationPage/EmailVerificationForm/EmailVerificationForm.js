import React from 'react';
import { Form as FinalForm, Field } from 'react-final-form';

import { FormattedMessage } from '../../../util/reactIntl';
import { propTypes } from '../../../util/types';
import { authFailureKind } from '../../../util/errors';
import {
  Heading,
  Form,
  NamedLink,
  IconEmailAttention,
  IconEmailSuccess,
  PrimaryButton,
} from '../../../components';

import css from './EmailVerificationForm.module.css';

/**
 * The EmailVerificationForm component.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.currentUser - The current user
 * @param {boolean} props.inProgress - Whether the form is in progress
 * @param {Function} props.handleSubmit - The handle submit function
 * @param {propTypes.error} props.verificationError - The verification error
 * @returns {JSX.Element} email verification form component
 */
const EmailVerificationForm = props => (
  <FinalForm
    {...props}
    render={formRenderProps => {
      const {
        currentUser,
        inProgress = false,
        handleSubmit,
        verificationError,
        onResendVerificationEmail,
        newLink = {},
      } = formRenderProps;

      const { email, emailVerified, pendingEmail, profile } = currentUser.attributes;
      const emailToVerify = <strong>{pendingEmail || email}</strong>;
      const name = profile.firstName;

      // User friction #35: a refused link is used up or expired, so offer a new one at once.
      // A connection problem keeps the Verify button, to try again.
      const failure = verificationError ? authFailureKind(verificationError) : null;
      const linkIsUsedUp = failure === 'rejected' && !!onResendVerificationEmail;
      const errorMessageId =
        failure === 'tooManyTries'
          ? 'AuthenticationPage.tooManyTries'
          : failure === 'notReached'
          ? 'AuthenticationPage.notReached'
          : linkIsUsedUp
          ? 'HeroDrop.emailVerify.linkUsedUp'
          : 'EmailVerificationForm.verificationFailed';
      const errorMessage = (
        <div className={css.error} role="alert">
          <FormattedMessage id={errorMessageId} />
        </div>
      );

      const newLinkBox = newLink.sent ? (
        <p className={css.modalMessage} role="status">
          <FormattedMessage id="HeroDrop.newLink.sent" values={{ email: emailToVerify }} />
        </p>
      ) : (
        <div className={css.bottomWrapper}>
          {newLink.failed ? (
            <p className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.newLink.failed" />
            </p>
          ) : null}
          <PrimaryButton
            type="button"
            inProgress={!!newLink.inProgress}
            disabled={!!newLink.inProgress}
            onClick={onResendVerificationEmail}
          >
            <FormattedMessage id="HeroDrop.newLink.send" />
          </PrimaryButton>
        </div>
      );

      const submitInProgress = inProgress;
      const submitDisabled = submitInProgress;

      const verifyEmail = (
        <div className={css.root}>
          <div>
            <IconEmailAttention className={css.modalIcon} />
            <Heading as="h1" rootClassName={css.modalTitle}>
              <FormattedMessage id="EmailVerificationForm.verifyEmailAddress" />
            </Heading>

            <p className={css.modalMessage}>
              <FormattedMessage
                id="EmailVerificationForm.finishAccountSetup"
                values={{ email: emailToVerify }}
              />
            </p>

            {verificationError ? errorMessage : null}
          </div>

          {linkIsUsedUp ? (
            newLinkBox
          ) : (
            <Form onSubmit={handleSubmit}>
              <Field component="input" type="hidden" name="verificationToken" />

              <div className={css.bottomWrapper}>
                <PrimaryButton
                  type="submit"
                  inProgress={submitInProgress}
                  disabled={submitDisabled}
                >
                  {inProgress ? (
                    <FormattedMessage id="EmailVerificationForm.verifying" />
                  ) : (
                    <FormattedMessage id="EmailVerificationForm.verify" />
                  )}
                </PrimaryButton>
              </div>
            </Form>
          )}
        </div>
      );

      const alreadyVerified = (
        <div className={css.root}>
          <div>
            <IconEmailSuccess className={css.modalIcon} />
            <Heading as="h1" rootClassName={css.modalTitle}>
              <FormattedMessage id="EmailVerificationForm.successTitle" values={{ name }} />
            </Heading>

            <p className={css.modalMessage}>
              <FormattedMessage id="EmailVerificationForm.successText" />
            </p>
          </div>

          <div className={css.bottomWrapper}>
            <NamedLink className={css.submitButton} name="LandingPage">
              <FormattedMessage id="EmailVerificationForm.successButtonText" />
            </NamedLink>
          </div>
        </div>
      );

      const currentEmail = <strong>{email}</strong>;
      const alreadyVerifiedButErrorReturned = (
        <div className={css.root}>
          <div>
            <IconEmailSuccess className={css.modalIcon} />
            <Heading as="h1" rootClassName={css.modalTitle}>
              <FormattedMessage id="EmailVerificationForm.noPendingTitle" values={{ name }} />
            </Heading>

            <p className={css.modalMessage}>
              <FormattedMessage
                id="EmailVerificationForm.noPendingText"
                values={{ email: currentEmail, lineBreak: <br /> }}
              />
            </p>
          </div>

          <div className={css.bottomWrapper}>
            <NamedLink className={css.submitButton} name="LandingPage">
              <FormattedMessage id="EmailVerificationForm.successButtonText" />
            </NamedLink>
          </div>
        </div>
      );

      const anyPendingEmailHasBeenVerifiedForCurrentUser = emailVerified && !pendingEmail;
      return anyPendingEmailHasBeenVerifiedForCurrentUser && verificationError
        ? alreadyVerifiedButErrorReturned
        : anyPendingEmailHasBeenVerifiedForCurrentUser
        ? alreadyVerified
        : verifyEmail;
    }}
  />
);

export default EmailVerificationForm;
