import React from 'react';
import '@testing-library/jest-dom';

import { IntlProvider } from '../../../util/reactIntl';
import { testingLibrary } from '../../../util/testHelpers';
import messages from '../../../translations/en.json';

import EmailVerificationForm from './EmailVerificationForm';

const { render, screen, userEvent } = testingLibrary;

const user = {
  id: { uuid: 'user-1' },
  type: 'currentUser',
  attributes: {
    email: 'fan@example.com',
    emailVerified: false,
    pendingEmail: null,
    profile: { firstName: 'Fan' },
  },
};

const renderForm = props =>
  render(
    <IntlProvider locale="en" messages={messages}>
      <EmailVerificationForm
        onSubmit={jest.fn()}
        currentUser={user}
        initialValues={{ verificationToken: 'old' }}
        {...props}
      />
    </IntlProvider>
  );

// User friction #35: a used-up or expired link offers a new one, instead of a dead end
describe('EmailVerificationForm with a link that no longer works', () => {
  it('offers to email a new link when Sharetribe refuses the link', async () => {
    const onResendVerificationEmail = jest.fn();
    renderForm({
      verificationError: { type: 'error', status: 403, apiErrors: [] },
      onResendVerificationEmail,
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      "This link has expired or was already used, so your email address isn't confirmed yet."
    );
    expect(screen.queryByRole('button', { name: 'Verify my email address' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Email me a new link' }));
    expect(onResendVerificationEmail).toHaveBeenCalled();
  });

  it('says where the new link went', () => {
    renderForm({
      verificationError: { type: 'error', status: 403, apiErrors: [] },
      onResendVerificationEmail: jest.fn(),
      newLink: { sent: true },
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Done! We sent a new link to fan@example.com.'
    );
  });

  it('keeps the Verify button when only the connection failed', () => {
    renderForm({
      verificationError: { type: 'error', message: 'Failed to fetch', apiErrors: [] },
      onResendVerificationEmail: jest.fn(),
    });
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't reach CapeSwap just now.");
    expect(screen.getByRole('button', { name: 'Verify my email address' })).toBeInTheDocument();
  });
});
