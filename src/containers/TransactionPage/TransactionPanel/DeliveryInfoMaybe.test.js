import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { getShippingDetailsMaybe } from '../../CheckoutPage/CheckoutPageTransactionHelpers';

import DeliveryInfoMaybe from './DeliveryInfoMaybe';

const { screen } = testingLibrary;

// CapeSwap: the shipping address the seller sees on the sale page includes the state the buyer
// picked at checkout

describe('DeliveryInfoMaybe: the shipping address of a sale', () => {
  // What checkout saves into the order
  const checkoutValues = {
    recipientName: 'Bea Buyer',
    recipientPhoneNumber: '415 555 0100',
    recipientAddressLine1: '215 Clayton St',
    recipientAddressLine2: 'Apt 2',
    recipientPostal: '94117',
    recipientCity: 'San Francisco',
    recipientState: 'CA',
    recipientCountry: 'US',
  };

  it('shows the whole address with its state', () => {
    const protectedData = {
      deliveryMethod: 'shipping',
      ...getShippingDetailsMaybe(checkoutValues),
    };
    render(<DeliveryInfoMaybe protectedData={protectedData} locale="en" />);

    expect(screen.getByText('TransactionPanel.shippingInfoHeading')).toBeInTheDocument();
    const address = screen.getByText(/Bea Buyer/);
    expect(address).toHaveTextContent('215 Clayton St, Apt 2');
    expect(address).toHaveTextContent('94117, San Francisco');
    expect(address).toHaveTextContent('CA, United States');
  });

  it('shows nothing for an order that is not shipped', () => {
    const { container } = render(
      <DeliveryInfoMaybe protectedData={{ deliveryMethod: 'none' }} locale="en" />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
