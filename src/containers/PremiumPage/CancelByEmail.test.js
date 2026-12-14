import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import CancelByEmail from './CancelByEmail';

const { screen } = testingLibrary;

// User friction #36: "renews until you cancel" with no way to cancel
describe('CancelByEmail', () => {
  it('says who to write to, with a ready email link', () => {
    const { container } = render(<CancelByEmail />, {
      messages: { 'HeroDrop.premium.cancelByEmail': messages['HeroDrop.premium.cancelByEmail'] },
    });
    expect(container).toHaveTextContent(
      'To change or cancel a membership, email support@capeswap.com.'
    );
    expect(screen.getByRole('link', { name: 'support@capeswap.com' })).toHaveAttribute(
      'href',
      'mailto:support@capeswap.com?subject=Change%20or%20cancel%20my%20membership'
    );
  });
});
