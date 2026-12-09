import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import StripeConnectAccountStatusBox from '../StripeConnectAccountStatusBox/StripeConnectAccountStatusBox';
import StripeSetupExplainer from './StripeSetupExplainer';

describe('StripeSetupExplainer (fix #30)', () => {
  it('says what Stripe will ask for, and how long it takes', () => {
    const { getByRole, getByText } = render(<StripeSetupExplainer />, { messages });
    expect(getByRole('region', { name: 'Before you set up payouts' })).toBeInTheDocument();
    expect(getByText('Your home address and date of birth')).toBeInTheDocument();
    expect(getByText(/last 4 digits of your Social Security number/)).toBeInTheDocument();
    expect(getByText('It takes about 5 minutes.')).toBeInTheDocument();
  });

  it('shows before "Get verified" sends the seller to Stripe, not once it is done', () => {
    const noop = () => null;
    const needed = render(
      <StripeConnectAccountStatusBox
        type="verificationNeeded"
        onGetStripeConnectAccountLink={noop}
      />,
      { messages }
    );
    expect(needed.getByText('Before you set up payouts')).toBeInTheDocument();
    expect(needed.getByRole('button', { name: 'Get verified' })).toBeInTheDocument();
    needed.unmount();

    const done = render(
      <StripeConnectAccountStatusBox
        type="verificationSuccess"
        onGetStripeConnectAccountLink={noop}
      />,
      { messages }
    );
    expect(done.queryByText('Before you set up payouts')).toBeNull();
  });
});
