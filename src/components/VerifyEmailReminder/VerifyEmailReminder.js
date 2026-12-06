import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { isTooManyEmailVerificationRequestsError } from '../../util/errors';
import { sendVerificationEmail } from '../../ducks/user.duck';

import { NamedLink } from '../../components';

import css from './VerifyEmailReminder.module.css';

const SENT = 'sent';
const FAILED = 'failed';
const TOO_MANY = 'too-many';

/**
 * HeroDrop: a soft note on the order page for a buyer who has not confirmed their email yet,
 * for example right after buying with an account made in checkout.
 *
 * Sharetribe lets such a buyer pay, but sends no emails about the order until the email is
 * confirmed, and does not send the missed ones later. The note says so, and offers to send
 * the confirmation link again. It never blocks anything.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules for the note
 * @param {string} props.email the buyer's email address
 * @returns {JSX.Element}
 */
const VerifyEmailReminder = props => {
  const { className, email } = props;
  const dispatch = useDispatch();
  const inProgress = useSelector(state => !!state.user.sendVerificationEmailInProgress);
  const [status, setStatus] = useState(null);

  const onResend = () => {
    setStatus(null);
    dispatch(sendVerificationEmail())
      .then(() => setStatus(SENT))
      .catch(e => setStatus(isTooManyEmailVerificationRequestsError(e) ? TOO_MANY : FAILED));
  };

  return (
    <section
      className={classNames(css.root, className)}
      aria-labelledby="verify-email-reminder-title"
      data-testid="verify-email-reminder"
    >
      <svg
        className={css.icon}
        width="22"
        height="22"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3.5 6.5l8.5 6.5 8.5-6.5" />
      </svg>
      <div className={css.body}>
        <h2 id="verify-email-reminder-title" className={css.title}>
          <FormattedMessage id="HeroDrop.verifyEmailReminder.title" />
        </h2>
        <p className={css.text}>
          <FormattedMessage
            id="HeroDrop.verifyEmailReminder.text"
            values={{ email: <strong className={css.email}>{email}</strong> }}
          />
        </p>
        <div className={css.actions}>
          <button type="button" className={css.resend} onClick={onResend} disabled={inProgress}>
            {inProgress ? (
              <FormattedMessage id="HeroDrop.verifyEmailReminder.sending" />
            ) : (
              <FormattedMessage id="HeroDrop.verifyEmailReminder.resend" />
            )}
          </button>
          <NamedLink className={css.link} name="ContactDetailsPage">
            <FormattedMessage id="HeroDrop.verifyEmailReminder.changeEmail" />
          </NamedLink>
        </div>
        {status ? (
          <p
            className={classNames(css.status, { [css.statusError]: status !== SENT })}
            role="status"
          >
            {status === SENT ? (
              <FormattedMessage id="HeroDrop.verifyEmailReminder.sent" />
            ) : status === TOO_MANY ? (
              <FormattedMessage id="HeroDrop.verifyEmailReminder.tooMany" />
            ) : (
              <FormattedMessage id="HeroDrop.verifyEmailReminder.failed" />
            )}
          </p>
        ) : null}
      </div>
    </section>
  );
};

export default VerifyEmailReminder;
