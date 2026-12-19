import React, { act } from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, fakeIntl } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { PasswordChangePageComponent } from './PasswordChangePage';

const { screen, userEvent } = testingLibrary;

const noop = () => null;

describe('PasswordChangePageComponent', () => {
  it('Check that newPassword input shows error and submit is enabled if form is filled', async () => {
    const user = userEvent.setup();
    render(
      <PasswordChangePageComponent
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
        onSubmitChangePassword={noop}
        changePasswordInProgress={false}
        passwordChanged={false}
        intl={fakeIntl}
      />
    );

    const newPasswordLabel = 'PasswordChangeForm.newPasswordLabel';
    expect(await screen.findByText(newPasswordLabel)).toBeInTheDocument();

    // Save button is disabled
    expect(screen.getByRole('button', { name: 'PasswordChangeForm.saveChanges' })).toBeDisabled();

    // There's a too short password, there is error text visible
    const newPasswordInput = screen.getByLabelText(newPasswordLabel);

    await user.type(newPasswordInput, 'short');
    await act(async () => {
      newPasswordInput.blur();
    });
    const passwordTooShort = 'PasswordChangeForm.passwordTooShort';
    expect(screen.getByText(passwordTooShort)).toBeInTheDocument();

    // There's a long enough password => there is no error text visible
    await user.type(newPasswordInput, 'morethan8characters');
    await act(async () => {
      newPasswordInput.blur();
    });

    expect(screen.queryByText(passwordTooShort)).not.toBeInTheDocument();
    const passwordLabel = 'PasswordChangeForm.passwordLabel';
    const passwordInput = screen.getByText(passwordLabel);
    expect(passwordInput).toBeInTheDocument();

    // Save button is enabled
    await user.type(passwordInput, 'somepasswordasoldpassword');

    expect(screen.queryByText(passwordTooShort)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PasswordChangeForm.saveChanges' })).toBeEnabled();
  });

  it('"Send reset instructions" can be reached with Tab and used with Enter and Space', async () => {
    const user = userEvent.setup();
    const onResetPassword = jest.fn();
    render(
      <PasswordChangePageComponent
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
        onSubmitChangePassword={noop}
        onResetPassword={onResetPassword}
        changePasswordInProgress={false}
        passwordChanged={false}
        intl={fakeIntl}
      />,
      {
        messages: {
          'PasswordChangeForm.resetPasswordInfo': 'Forgot your password? {resetPasswordLink}',
        },
      }
    );

    // While no new password is typed, the confirm section is invisible: Tab skips the link.
    const hiddenLink = await screen.findByRole('button', {
      name: 'PasswordChangeForm.resetPasswordLinkText',
      hidden: true,
    });
    expect(hiddenLink).toHaveAttribute('tabindex', '-1');

    // Once a new password is typed, Tab from that field reaches the link.
    await user.type(screen.getByLabelText('PasswordChangeForm.newPasswordLabel'), 'newpassword1');
    const sendLink = screen.getByRole('button', {
      name: 'PasswordChangeForm.resetPasswordLinkText',
    });
    await user.tab();
    expect(sendLink).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(onResetPassword).toHaveBeenCalledTimes(1);
    expect(onResetPassword).toHaveBeenCalledWith('user1@example.com');

    const resendLink = screen.getByRole('button', {
      name: 'PasswordChangeForm.resendPasswordLinkText',
    });
    expect(resendLink).toHaveAttribute('tabindex', '0');
    resendLink.focus();
    await user.keyboard(' ');
    expect(onResetPassword).toHaveBeenCalledTimes(2);
  });
});
