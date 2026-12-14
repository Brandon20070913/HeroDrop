import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import messages from '../../../translations/en.json';

import PhotosByEmail from './PhotosByEmail';

const { screen } = testingLibrary;

// User friction #47: "email us the photos" had no address
describe('where to send the photos of a problem', () => {
  const words = {
    'HeroDrop.dispute.photosByEmail': messages['HeroDrop.dispute.photosByEmail'],
  };

  it('gives the support address and the order number', () => {
    render(
      <PhotosByEmail
        messageId="HeroDrop.dispute.photosByEmail"
        orderId="6b1267bb-d33b-4a46-ac2d-8db595742081"
      />,
      { messages: words }
    );
    const link = screen.getByRole('link', { name: 'support@capeswap.com' });
    expect(link).toHaveAttribute('href', 'mailto:support@capeswap.com?subject=Order%206B1267BB');
    expect(link.closest('p, div')).toHaveTextContent(
      "This form can't take photos. After you send it, email the photos to support@capeswap.com with your order number, 6B1267BB."
    );
  });

  it('leaves the number out when there is none', () => {
    const { container } = render(<PhotosByEmail messageId="HeroDrop.dispute.photosByEmail" />, {
      messages: words,
    });
    expect(container).toHaveTextContent(
      "This form can't take photos. After you send it, email the photos to support@capeswap.com."
    );
  });
});
