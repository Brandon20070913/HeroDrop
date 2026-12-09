import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { createMessage, createUser, createTransaction } from '../../../util/testData';
import messages from '../../../translations/en.json';
import { Message, OwnMessage } from './Message';

const { screen } = testingLibrary;

const seller = createUser('seller');
const buyer = createUser('buyer');
const transaction = createTransaction({ id: 'tx-1', customer: buyer, provider: seller });

const renderBoth = content => {
  const message = createMessage('m1', { content }, { sender: seller });
  const intl = { formatMessage: ({ id }, values) => `${id} ${JSON.stringify(values)}` };
  const shared = { message, formattedDate: 'Today', transaction, allowFiles: false };
  return [
    render(<Message {...shared} intl={intl} />, { messages }),
    render(<OwnMessage {...shared} intl={intl} />, { messages }),
  ];
};

describe('Message tracking links (fix #26)', () => {
  it('links a tracking number to the carrier, for the buyer and the seller', () => {
    renderBoth('Shipped with UPS: 1Z999AA10123456784. Thanks!');
    const links = screen.getAllByRole('link', { name: /1Z999AA10123456784/ });
    expect(links).toHaveLength(2);
    links.forEach(link => {
      expect(link).toHaveAttribute('href', 'https://www.ups.com/track?tracknum=1Z999AA10123456784');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('aria-label')).toContain('"carrier":"UPS"');
    });
    expect(screen.getAllByText(/Shipped with UPS:/)).toHaveLength(2);
    expect(screen.getAllByText(/Thanks!/)).toHaveLength(2);
  });

  it('leaves a message with no tracking number as it was', () => {
    renderBoth('Call me at 5551234567 about the box.');
    // Only the seller's picture links (to their profile)
    expect(screen.getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(['/u/seller']);
  });
});
