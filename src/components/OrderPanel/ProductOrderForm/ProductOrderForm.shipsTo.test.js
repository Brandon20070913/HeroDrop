import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import messages from '../../../translations/en.json';

import ProductOrderForm from './ProductOrderForm';

const { Money, UUID } = sdkTypes;
const { screen } = testingLibrary;

const props = extra => ({
  formId: 'ShipsToTest',
  onSubmit: jest.fn(),
  price: new Money(10500, 'USD'),
  currentStock: 1,
  listingId: new UUID('listing-1'),
  isOwnListing: false,
  marketplaceName: 'CapeSwap',
  shippingEnabled: true,
  pickupEnabled: false,
  displayDeliveryMethod: true,
  lineItems: null,
  fetchLineItemsInProgress: false,
  fetchLineItemsError: null,
  onFetchTransactionLineItems: jest.fn(),
  ...extra,
});

describe('ProductOrderForm, Ships to line (launch basics, Build 1)', () => {
  it('shows the line right above the Buy button', () => {
    render(<ProductOrderForm {...props({ shipsToLine: 'Ships to: United States only' })} />, {
      messages,
    });
    const line = screen.getByText('Ships to: United States only');
    const button = screen.getByRole('button', { name: 'Buy now' });
    // The line comes first, and nothing else sits between it and the button's box
    expect(line.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.nextElementSibling).toContainElement(button);
  });

  it('shows nothing without a line (Build 1 off, or the item is not shipped)', () => {
    render(<ProductOrderForm {...props()} />, { messages });
    expect(screen.queryByText(/Ships to:/)).not.toBeInTheDocument();
  });

  it('shows nothing when the item is out of stock', () => {
    render(
      <ProductOrderForm
        {...props({ currentStock: 0, shipsToLine: 'Ships to: United States only' })}
      />,
      { messages }
    );
    expect(screen.queryByText(/Ships to:/)).not.toBeInTheDocument();
  });
});
