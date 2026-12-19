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
});
