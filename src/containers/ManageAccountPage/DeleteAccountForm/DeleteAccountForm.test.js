import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, fakeIntl } from '../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import DeleteAccountForm from './DeleteAccountForm';

const { screen, userEvent } = testingLibrary;

describe('DeleteAccountForm', () => {
  it('"Send reset instructions" can be reached with Tab and used with Enter and Space', async () => {
    const user = userEvent.setup();
    const onResetPassword = jest.fn();
    render(
      <DeleteAccountForm
        intl={fakeIntl}
        marketplaceName="Test marketplace"
        currentUser={createCurrentUser('user1')}
        onSubmitDeleteAccount={() => Promise.resolve()}
        onResetPassword={onResetPassword}
      />,
      {
        messages: {
          'DeleteAccountForm.resetPasswordInfo': 'Forgot your password? {resetPasswordLink}',
          'DeleteAccountForm.resetPasswordLinkSent':
            'Instructions sent to {email}. {resendPasswordLink}',
        },
      }
    );

    // While the delete box is not ticked, the confirm section is invisible: Tab skips the link.
    const hiddenLink = screen.getByRole('button', {
      name: 'DeleteAccountForm.resetPasswordLinkText',
      hidden: true,
    });
    expect(hiddenLink).toHaveAttribute('tabindex', '-1');

    // Once it is ticked, Tab from the box reaches the link.
    await user.click(screen.getByRole('checkbox'));
    const sendLink = screen.getByRole('button', {
      name: 'DeleteAccountForm.resetPasswordLinkText',
    });
    await user.tab();
    expect(sendLink).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(onResetPassword).toHaveBeenCalledTimes(1);
    expect(onResetPassword).toHaveBeenCalledWith('user1@example.com');

    const resendLink = screen.getByRole('button', {
      name: 'DeleteAccountForm.resendPasswordLinkText',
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
    const props = {
      intl: fakeIntl,
      marketplaceName: 'Test marketplace',
      currentUser: createCurrentUser('user1'),
      onSubmitDeleteAccount: () => Promise.resolve(),
      onResetPassword,
    };
    const messages = {
      'DeleteAccountForm.resetPasswordInfo': 'Forgot your password? {resetPasswordLink}',
      'DeleteAccountForm.resetPasswordLinkSent':
        'Instructions sent to {email}. {resendPasswordLink}',
      'HeroDrop.resetPassword.failed': "We couldn't send the instructions just now. {tryAgainLink}",
    };
    const { rerender } = render(<DeleteAccountForm {...props} />, { messages });

    await user.click(screen.getByRole('checkbox'));
    await user.click(
      screen.getByRole('button', { name: 'DeleteAccountForm.resetPasswordLinkText' })
    );
    const line = screen.getByText(/Instructions sent to/).closest('[aria-live]');
    expect(line).toHaveAttribute('aria-live', 'polite');

    // The page's data has the error once the request fails
    rerender(<DeleteAccountForm {...props} resetPasswordError={{ status: 500 }} />);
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
});
