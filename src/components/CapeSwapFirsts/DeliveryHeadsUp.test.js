import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import DeliveryHeadsUp from './DeliveryHeadsUp';

const { screen } = testingLibrary;
const { Money } = sdkTypes;

const box = { boxWeightLb: 28, boxLengthIn: 30, boxWidthIn: 20, boxHeightIn: 18 };
const listingWith = (publicData, cents = 27000) => ({
  id: { uuid: 'listing-1' },
  attributes: {
    price: new Money(cents, 'USD'),
    publicData: { shippingEnabled: true, ...publicData },
  },
});

describe('DeliveryHeadsUp', () => {
  it('writes the box in both units', () => {
    const { container } = render(<DeliveryHeadsUp listing={listingWith(box)} />, { messages });
    expect(container.textContent).toBe(
      'Arrives in a 28 lb box, 30 × 20 × 18 in (12.7 kg, 76 × 51 × 46 cm).'
    );
  });

  it('adds "2-person lift" and "Signature needed"', () => {
    render(<DeliveryHeadsUp listing={listingWith({ ...box, boxWeightLb: 40 }, 60000)} />, {
      messages,
    });
    expect(screen.getByText('2-person lift')).toBeInTheDocument();
    expect(screen.getByText('Signature needed')).toBeInTheDocument();
  });

  it('is hidden without the whole box, without shipping, or while off', () => {
    const partial = render(
      <DeliveryHeadsUp listing={listingWith({ ...box, boxHeightIn: null })} />,
      { messages }
    );
    expect(partial.container).toBeEmptyDOMElement();
    const pickup = render(
      <DeliveryHeadsUp listing={listingWith({ ...box, shippingEnabled: false })} />,
      { messages }
    );
    expect(pickup.container).toBeEmptyDOMElement();
    const off = render(<DeliveryHeadsUp listing={listingWith(box)} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { deliveryHeadsUp: false }, familyMode: false } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });
});
