import React, { useEffect, useState } from 'react';
import { compose } from 'redux';
import { connect } from 'react-redux';
import { withRouter } from 'react-router-dom';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { forgetAfterPasswordReset, peekAfterPasswordReset } from '../../util/capeswapAuthReturn';
import { propTypes } from '../../util/types';
import { parse } from '../../util/urlHelpers';
import { authFailureKind } from '../../util/errors';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import {
  Heading,
  Page,
  NamedLink,
  IconKeys,
  IconKeysSuccess,
  PrimaryButton,
  ResponsiveBackgroundImageContainer,
  LayoutSingleColumn,
} from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import PasswordResetForm from './PasswordResetForm/PasswordResetForm';

import { resetPassword } from './PasswordResetPage.duck';
import { recoverPassword } from '../PasswordRecoveryPage/PasswordRecoveryPage.duck';
import css from './PasswordResetPage.module.css';

const parseUrlParams = location => {
  const params = parse(location.search);
  const { t: token, e: email } = params;
  return { token, email };
};

const ParamsMissingContent = () => {
  const recoveryLink = (
    <NamedLink name="PasswordRecoveryPage">
      <FormattedMessage id="PasswordResetPage.recoveryLinkText" />
    </NamedLink>
  );
  return (
    <div className={css.content}>
      <p>
        <FormattedMessage id="PasswordResetPage.invalidUrlParams" values={{ recoveryLink }} />
      </p>
    </div>
  );
};

// User friction #35: a reset link that expired or was already used offers a new one at once
const NewLinkBox = props => {
  const { email, onRequestNewLink, newLink } = props;
  const { inProgress, sent, failed } = newLink;
  return sent ? (
    <p className={css.modalMessage} role="status">
      <FormattedMessage id="HeroDrop.newLink.sent" values={{ email: <strong>{email}</strong> }} />
    </p>
  ) : (
    <>
      <PrimaryButton
        type="button"
        className={css.newLinkButton}
        inProgress={inProgress}
        disabled={inProgress}
        onClick={onRequestNewLink}
      >
        <FormattedMessage id="HeroDrop.newLink.send" />
      </PrimaryButton>
      {failed ? (
        <p className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.newLink.failed" />
        </p>
      ) : null}
    </>
  );
};

const ResetFormContent = props => {
  const {
    handleSubmit,
    resetPasswordInProgress,
    resetPasswordError,
    email,
    onRequestNewLink,
    newLink,
  } = props;
  // A refusal (403) means the link is used up; anything else is a connection problem
  const failure = resetPasswordError ? authFailureKind(resetPasswordError) : null;
  const linkIsUsedUp = failure === 'rejected';
  const failureMessageId =
    failure === 'tooManyTries'
      ? 'AuthenticationPage.tooManyTries'
      : failure === 'notReached'
      ? 'AuthenticationPage.notReached'
      : failure
      ? 'HeroDrop.passwordReset.linkUsedUp'
      : null;
  return (
    <div className={css.content}>
      <IconKeys className={css.modalIcon} />
      <Heading as="h1" rootClassName={css.modalTitle}>
        <FormattedMessage id="PasswordResetPage.mainHeading" />
      </Heading>
      {linkIsUsedUp ? null : (
        <p className={css.modalMessage}>
          <FormattedMessage id="PasswordResetPage.helpText" />
        </p>
      )}
      {failureMessageId ? (
        <p className={css.error} role="alert">
          <FormattedMessage id={failureMessageId} />
        </p>
      ) : null}
      {linkIsUsedUp ? (
        <NewLinkBox email={email} onRequestNewLink={onRequestNewLink} newLink={newLink} />
      ) : (
        <PasswordResetForm
          className={css.form}
          onSubmit={handleSubmit}
          inProgress={resetPasswordInProgress}
        />
      )}
    </div>
  );
};

const ResetDoneContent = () => {
  // User friction #48: signing in with the new password goes back to where they were going
  const [returnTo] = useState(() => peekAfterPasswordReset());
  useEffect(() => {
    forgetAfterPasswordReset();
  }, []);
  return (
    <div className={css.content}>
      <IconKeysSuccess className={css.modalIcon} />
      <Heading as="h1" rootClassName={css.modalTitle}>
        <FormattedMessage id="PasswordResetPage.passwordChangedHeading" />
      </Heading>
      <p className={css.modalMessage}>
        <FormattedMessage id="PasswordResetPage.passwordChangedHelpText" />
      </p>
      <NamedLink
        name="LoginPage"
        className={css.submitButton}
        to={returnTo ? { state: { from: returnTo } } : {}}
      >
        <FormattedMessage id="PasswordResetPage.loginButtonText" />
      </NamedLink>
    </div>
  );
};

/**
 * The reset-password page.
 *
 * @param {Object} props
 * @param {boolean} props.scrollingDisabled - Whether the page is scrolling disabled
 * @param {boolean} props.resetPasswordInProgress - Whether the reset password is in progress
 * @param {propTypes.error} props.resetPasswordError - The reset password error
 * @param {function} props.onSubmitPassword - The function to submit the password
 * @param {Object} props.location - The location object
 * @param {string} props.location.search - The search string
 * @returns {JSX.Element} Password reset page component
 */
export const PasswordResetPageComponent = props => {
  const [state, setState] = useState({ newPasswordSubmitted: false });
  const [newLink, setNewLink] = useState({ inProgress: false, sent: false, failed: false });
  const config = useConfiguration();
  const intl = useIntl();
  const {
    scrollingDisabled,
    location,
    resetPasswordInProgress,
    resetPasswordError,
    onSubmitPassword,
    onRequestNewLink,
  } = props;

  const { token, email } = parseUrlParams(location);
  const hasParams = !!(token && email);
  const isPasswordSubmitted = state.newPasswordSubmitted && !resetPasswordError;

  const requestNewLink = () => {
    setNewLink({ inProgress: true, sent: false, failed: false });
    onRequestNewLink(email)
      .then(() => setNewLink({ inProgress: false, sent: true, failed: false }))
      .catch(() => setNewLink({ inProgress: false, sent: false, failed: true }));
  };

  const handleSubmit = values => {
    const { password } = values;
    setState({ newPasswordSubmitted: false });
    onSubmitPassword(email, token, password).then(() => {
      setState({ newPasswordSubmitted: true });
    });
  };

  return (
    <Page
      title={intl.formatMessage({
        id: 'PasswordResetPage.title',
      })}
      scrollingDisabled={scrollingDisabled}
      referrer="origin"
    >
      <LayoutSingleColumn
        mainColumnClassName={css.layoutWrapperMain}
        topbar={<TopbarContainer />}
        footer={<FooterContainer />}
      >
        <ResponsiveBackgroundImageContainer
          className={css.root}
          childrenWrapperClassName={css.contentContainer}
          as="section"
          image={config.branding.brandImage}
          sizes="100%"
          useOverlay
        >
          {!hasParams ? (
            <ParamsMissingContent />
          ) : isPasswordSubmitted ? (
            <ResetDoneContent />
          ) : (
            <ResetFormContent
              handleSubmit={handleSubmit}
              resetPasswordInProgress={resetPasswordInProgress}
              resetPasswordError={resetPasswordError}
              email={email}
              onRequestNewLink={requestNewLink}
              newLink={newLink}
            />
          )}
        </ResponsiveBackgroundImageContainer>
      </LayoutSingleColumn>
    </Page>
  );
};

const mapStateToProps = state => {
  const { resetPasswordInProgress, resetPasswordError } = state.PasswordResetPage;
  return {
    scrollingDisabled: isScrollingDisabled(state),
    resetPasswordInProgress,
    resetPasswordError,
  };
};

const mapDispatchToProps = dispatch => ({
  onSubmitPassword: (email, token, password) => dispatch(resetPassword(email, token, password)),
  onRequestNewLink: email => dispatch(recoverPassword({ email })).unwrap(),
});

// Note: it is important that the withRouter HOC is **outside** the
// connect HOC, otherwise React Router won't rerender any Route
// components since connect implements a shouldComponentUpdate
// lifecycle hook.
//
// See: https://github.com/ReactTraining/react-router/issues/4671
const PasswordResetPage = compose(
  withRouter,
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(PasswordResetPageComponent);

export default PasswordResetPage;
