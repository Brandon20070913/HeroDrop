import React, { act } from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, fakeIntl } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { ContactDetailsPageComponent } from './ContactDetailsPage';

const { screen, userEvent } = testingLibrary;

const noop = () => null;

describe('ContactDetailsPageComponent', () => {
  it('Check that newPassword input shows error and submit is enabled if form is filled', async () => {
    const user = userEvent.setup();
    render(
      <ContactDetailsPageComponent
        params={{ displayName: 'my-shop' }}
        history={{ push: noop }}
        location={{ search: '' }}
        scrollingDisabled={false}
        authInProgress={false}
        currentUser={createCurrentUser('user1')}
        isAuthenticated={false}
        onChange={noop}
        onLogout={noop}
        onManageDisableScrolling={noop}
        sendVerificationEmailInProgress={false}
        onResendVerificationEmail={noop}
        onSubmitContactDetails={noop}
        saveContactDetailsInProgress={false}
        contactDetailsChanged={false}
        intl={fakeIntl}
      />
    );

    const emailLabel = 'ContactDetailsForm.emailLabel';
    const emailInput = screen.getByText(emailLabel);
    expect(emailInput).toBeInTheDocument();

    // Save button is disabled
    expect(screen.getByRole('button', { name: 'ContactDetailsForm.saveChanges' })).toBeDisabled();

    const phoneLabel = 'ContactDetailsForm.phoneLabel';
    const phoneInput = screen.getByText(phoneLabel);

    await user.type(phoneInput, '+358555555555');
    phoneInput.blur();

    // Save button is enabled
    expect(screen.getByRole('button', { name: 'ContactDetailsForm.saveChanges' })).toBeEnabled();
  });

  const renderPage = (props = {}, options = {}) =>
    render(
      <ContactDetailsPageComponent
        params={{ displayName: 'my-shop' }}
        history={{ push: noop }}
        location={{ search: '' }}
        scrollingDisabled={false}
        authInProgress={false}
        currentUser={createCurrentUser('user1')}
        isAuthenticated={false}
        onChange={noop}
        onLogout={noop}
        onManageDisableScrolling={noop}
        sendVerificationEmailInProgress={false}
        onResendVerificationEmail={noop}
        onSubmitContactDetails={noop}
        onResetPassword={noop}
        saveContactDetailsInProgress={false}
        contactDetailsChanged={false}
        intl={fakeIntl}
        {...props}
      />,
      options
    );

  it('"Send reset instructions" can be reached with Tab and used with Enter and Space', async () => {
    const user = userEvent.setup();
    const onResetPassword = jest.fn();
    renderPage(
      { onResetPassword },
      {
        messages: {
          'ContactDetailsForm.resetPasswordInfo': 'Forgot your password? {resetPasswordLink}',
        },
      }
    );

    // While the email is unchanged, the confirm section is invisible: Tab skips the link.
    const hiddenLink = screen.getByRole('button', {
      name: 'ContactDetailsForm.resetPasswordLinkText',
      hidden: true,
    });
    expect(hiddenLink).toHaveAttribute('tabindex', '-1');

    // Once the email changes, Tab from the phone field reaches the link.
    const emailInput = screen.getByLabelText('ContactDetailsForm.emailLabel');
    await user.clear(emailInput);
    await user.type(emailInput, 'new@example.com');
    const sendLink = screen.getByRole('button', {
      name: 'ContactDetailsForm.resetPasswordLinkText',
    });
    await user.click(screen.getByLabelText('ContactDetailsForm.phoneLabel'));
    await user.tab();
    expect(sendLink).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(onResetPassword).toHaveBeenCalledTimes(1);
    expect(onResetPassword).toHaveBeenCalledWith('user1@example.com');

    const resendLink = screen.getByRole('button', {
      name: 'ContactDetailsForm.resendPasswordLinkText',
    });
    expect(resendLink).toHaveAttribute('tabindex', '0');
    resendLink.focus();
    await user.keyboard(' ');
    expect(onResetPassword).toHaveBeenCalledTimes(2);
  });

  // A failed "Send reset instructions" said "sent" anyway, left an uncaught error in the browser
  // console, and screen readers heard nothing either way
  it('says when the reset instructions could not be sent, and reads the line out', async () => {
    const user = userEvent.setup();
    const unhandled = [];
    const onUnhandled = reason => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    const onResetPassword = jest.fn(() => Promise.reject(new Error('Request failed')));
    const messages = {
      'ContactDetailsForm.resetPasswordInfo': 'Forgot your password? {resetPasswordLink}',
      'ContactDetailsForm.resetPasswordLinkSent': 'Instructions sent to {email}.',
      'HeroDrop.resetPassword.failed': "We couldn't send the instructions just now. {tryAgainLink}",
    };
    const { rerender } = renderPage({ onResetPassword }, { messages });

    const emailInput = screen.getByLabelText('ContactDetailsForm.emailLabel');
    await user.clear(emailInput);
    await user.type(emailInput, 'new@example.com');
    await user.click(
      screen.getByRole('button', { name: 'ContactDetailsForm.resetPasswordLinkText' })
    );
    const line = screen.getByText(/Instructions sent to/).closest('[aria-live]');
    expect(line).toHaveAttribute('aria-live', 'polite');

    // The page's data has the error once the request fails
    rerender(
      <ContactDetailsPageComponent
        params={{ displayName: 'my-shop' }}
        history={{ push: noop }}
        location={{ search: '' }}
        scrollingDisabled={false}
        authInProgress={false}
        currentUser={createCurrentUser('user1')}
        isAuthenticated={false}
        onChange={noop}
        onLogout={noop}
        onManageDisableScrolling={noop}
        sendVerificationEmailInProgress={false}
        onResendVerificationEmail={noop}
        onSubmitContactDetails={noop}
        onResetPassword={onResetPassword}
        resetPasswordError={{ status: 500 }}
        saveContactDetailsInProgress={false}
        contactDetailsChanged={false}
        intl={fakeIntl}
      />
    );
    expect(line).toHaveTextContent("We couldn't send the instructions just now.");
    expect(line).not.toHaveTextContent('Instructions sent to');
    await new Promise(resolve => setTimeout(resolve, 0));
    process.off('unhandledRejection', onUnhandled);
    expect(unhandled).toEqual([]);

    // "Try again" sends once more
    await user.click(screen.getByRole('button', { name: 'HeroDrop.resetPassword.tryAgain' }));
    expect(onResetPassword).toHaveBeenCalledTimes(2);
    expect(onResetPassword).toHaveBeenLastCalledWith('user1@example.com');
  });

  it('"Resend verification email" can be used with the keyboard', async () => {
    const user = userEvent.setup();
    const onResendVerificationEmail = jest.fn(() => Promise.resolve());
    renderPage(
      {
        currentUser: createCurrentUser('user1', { emailVerified: false }),
        onResendVerificationEmail,
      },
      {
        messages: {
          'ContactDetailsForm.emailUnverified': 'Not verified. {resendEmailMessage}',
        },
      }
    );

    const resendLink = screen.getByRole('button', {
      name: 'ContactDetailsForm.resendEmailVerificationText',
    });
    expect(resendLink).toHaveAttribute('tabindex', '0');
    resendLink.focus();
    await act(async () => {
      await user.keyboard('{Enter}');
    });
    expect(onResendVerificationEmail).toHaveBeenCalledTimes(1);
  });
});
