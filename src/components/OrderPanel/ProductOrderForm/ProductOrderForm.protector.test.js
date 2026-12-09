import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import messages from '../../../translations/en.json';

import ProductOrderForm from './ProductOrderForm';

const { Money, UUID } = sdkTypes;
const { screen, userEvent, waitFor } = testingLibrary;

const props = extra => ({
  formId: 'ProtectorTest',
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
  protectorOffer: { type: 'pop-protector', price: new Money(400, 'USD') },
  ...extra,
});

describe('ProductOrderForm, Add a Protector (13)', () => {
  it('offers "+ $4.00 Pop protector, shipped with it" and asks the server for that price', async () => {
    const user = userEvent.setup();
    const p = props();
    render(<ProductOrderForm {...p} />, { messages });
    const box = screen.getByRole('checkbox', { name: '+ $4.00 Pop protector, shipped with it' });
    expect(box).not.toBeChecked();
    expect(p.onFetchTransactionLineItems).toHaveBeenLastCalledWith(
      expect.objectContaining({
        orderData: { stockReservationQuantity: 1, deliveryMethod: 'shipping' },
      })
    );

    await user.click(box);
    await waitFor(() =>
      expect(p.onFetchTransactionLineItems).toHaveBeenLastCalledWith(
        expect.objectContaining({
          orderData: { stockReservationQuantity: 1, deliveryMethod: 'shipping', protector: true },
        })
      )
    );

    await user.click(screen.getByRole('button', { name: 'Buy now' }));
    expect(p.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ protector: true, quantity: '1', deliveryMethod: 'shipping' }),
      expect.anything(),
      expect.anything()
    );
  });

  it('shows nothing for a listing without a protector (or while switched off)', () => {
    render(<ProductOrderForm {...props({ protectorOffer: null })} />, { messages });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
