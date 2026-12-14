import React from 'react';
import '@testing-library/jest-dom';
import { useLocation } from 'react-router-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import {
  forgetAfterPasswordReset,
  peekAfterPasswordReset,
  rememberAfterPasswordReset,
} from '../../../util/capeswapAuthReturn';

import messages from '../../../translations/en.json';

import LoginForm from './LoginForm';

const { screen, userEvent } = testingLibrary;

const Address = () => {
  const location = useLocation();
  return (
    <output data-testid="address">
      {location.pathname}
      {location.state?.from ? ` from ${location.state.from}` : ''}
    </output>
  );
};

// User friction #48: a forgotten password doesn't lose where the person was going
describe('LoginForm Forgot password', () => {
  beforeEach(() => window.localStorage.clear());

  it('takes the page to come back to along', async () => {
    render(
      <>
        <LoginForm onSubmit={() => {}} returnTo="/l/red-cape/123" />
        <Address />
      </>,
      { messages }
    );
    await userEvent.click(screen.getByRole('link', { name: messages['LoginForm.forgotPassword'] }));
    expect(screen.getByTestId('address')).toHaveTextContent(
      '/recover-password from /l/red-cape/123'
    );
  });

  it('is remembered for the emailed link, then forgotten', () => {
    rememberAfterPasswordReset('/l/red-cape/123');
    expect(peekAfterPasswordReset()).toBe('/l/red-cape/123');
    forgetAfterPasswordReset();
    expect(peekAfterPasswordReset()).toBeNull();
  });
});
