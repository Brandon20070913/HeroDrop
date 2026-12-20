import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import ManageMembership from './ManageMembership';

const { screen } = testingLibrary;

const MANAGE = 'https://billing.stripe.com/p/login/test_manage?prefilled_email=fan%40example.com';
const words = {
  'HeroDrop.premium.manageMembership': messages['HeroDrop.premium.manageMembership'],
  'HeroDrop.premium.manageByEmail': messages['HeroDrop.premium.manageByEmail'],
};

describe('ManageMembership', () => {
  it("opens Stripe's page in a new tab, and keeps the email as a second way", () => {
    const { container } = render(<ManageMembership manageUrl={MANAGE} />, { messages: words });

    const button = screen.getByRole('link', { name: 'Manage membership' });
    expect(button).toHaveAttribute('href', MANAGE);
    expect(button).toHaveAttribute('target', '_blank');
    expect(button).toHaveAttribute('rel', 'noopener noreferrer');
    expect(container).toHaveTextContent(
      'You can also email support@capeswap.com to change or cancel.'
    );
    expect(screen.getByRole('link', { name: 'support@capeswap.com' })).toHaveAttribute(
      'href',
      'mailto:support@capeswap.com?subject=Change%20or%20cancel%20my%20membership'
    );
  });

  it('shows a note between the button and the email line', () => {
    render(<ManageMembership manageUrl={MANAGE} note="Opens Stripe's page." />, {
      messages: words,
    });
    expect(screen.getByText("Opens Stripe's page.")).toBeInTheDocument();
  });

  it('shows nothing without a link', () => {
    const { container } = render(<ManageMembership manageUrl={null} />, { messages: words });
    expect(container).toBeEmptyDOMElement();
  });
});
