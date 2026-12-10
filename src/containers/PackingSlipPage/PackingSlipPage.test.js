import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createListing, createTransaction, createUser } from '../../util/testData';
import { types as sdkTypes } from '../../util/sdkLoader';
import messages from '../../translations/en.json';

import { PackingSlipPageComponent, loadPackingSlip, slipOf } from './PackingSlipPage';

const { screen, userEvent } = testingLibrary;
const { UUID } = sdkTypes;

const SELLER = '00000000-0000-4000-8000-0000000000a1';
const ORDER = '00000000-0000-4000-8000-0000000000c1';

const order = (protectedData = {}) => {
  const tx = createTransaction({
    id: ORDER,
    listing: createListing('listing-1', { title: 'Batman premium format statue' }),
    provider: createUser(SELLER),
  });
  return {
    ...tx,
    provider: { ...tx.provider, id: new UUID(SELLER) },
    attributes: {
      ...tx.attributes,
      protectedData: {
        deliveryMethod: 'shipping',
        shippingDetails: {
          name: 'Sam Reader',
          phoneNumber: '555 000 1111',
          address: {
            line1: '12 Main Street',
            line2: 'Apt 4',
            city: 'Austin',
            state: 'TX',
            postalCode: '78701',
            country: 'US',
          },
        },
        ...protectedData,
      },
    },
  };
};

const signedIn = { user: { currentUser: { id: new UUID(SELLER), type: 'currentUser' } } };

const renderSlip = (tx, options = {}) =>
  render(
    <PackingSlipPageComponent
      params={{ id: ORDER }}
      loader={() => () => (tx instanceof Error ? Promise.reject(tx) : Promise.resolve(tx))}
      staticContext={{}}
    />,
    { messages, initialState: signedIn, ...options }
  );

describe('Send as a gift (22 features, 10): the packing slip', () => {
  it('reads what goes on the slip, and never a price', () => {
    const slip = slipOf(order({ gift: true, giftMessage: 'Happy birthday.' }), SELLER);
    expect(slip).toEqual({
      id: ORDER,
      title: 'Batman premium format statue',
      quantity: 1,
      orderedAt: expect.any(Date),
      seller: expect.any(String),
      shipTo: {
        name: 'Sam Reader',
        line1: '12 Main Street, Apt 4',
        line2: 'Austin, TX, 78701',
        countryCode: 'US',
      },
      isGift: true,
      message: 'Happy birthday.',
    });
    expect(JSON.stringify(slip)).not.toMatch(/amount|Money|price|total/i);
  });

  it('gives no slip to anyone but the seller, or for an order with no address', () => {
    expect(slipOf(order(), '00000000-0000-4000-8000-0000000000ff')).toBeNull();
    expect(slipOf(order({ shippingDetails: null }), SELLER)).toBeNull();
    expect(slipOf(null, SELLER)).toBeNull();
  });

  it('asks for the order with its listing and seller', async () => {
    const show = jest.fn(() =>
      Promise.resolve({ data: { data: { id: new UUID(ORDER), type: 'transaction' } } })
    );
    await loadPackingSlip(ORDER)(() => {}, () => ({}), { transactions: { show } });
    expect(show).toHaveBeenCalledWith({ id: new UUID(ORDER), include: ['listing', 'provider'] });
  });

  it('shows the address, the item and the gift message, and no prices', async () => {
    const { container } = renderSlip(order({ gift: true, giftMessage: 'Happy birthday, Sam.' }));
    expect(await screen.findByRole('heading', { name: 'Packing slip' })).toBeInTheDocument();
    expect(screen.getByText('This is a gift, so this slip shows no prices.')).toBeInTheDocument();
    expect(screen.getByText(/Sam Reader/)).toHaveTextContent(
      'Sam Reader12 Main Street, Apt 4Austin, TX, 78701United States'
    );
    expect(screen.getByText('Batman premium format statue')).toBeInTheDocument();
    expect(screen.getByText('Happy birthday, Sam.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the order' })).toHaveAttribute(
      'href',
      `/sale/${ORDER}`
    );
    // No money anywhere on the page, and no phone number
    expect(container.textContent).not.toMatch(/\$|USD|10\.00|555 000 1111/);
  });

  it('prints with the Print button', async () => {
    const user = userEvent.setup();
    window.print = jest.fn();
    renderSlip(order({ gift: true }));
    await user.click(await screen.findByRole('button', { name: 'Print' }));
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  it('works for an order that is not a gift, without the gift lines', async () => {
    renderSlip(order());
    expect(await screen.findByRole('heading', { name: 'Packing slip' })).toBeInTheDocument();
    expect(screen.queryByText(/This is a gift/)).not.toBeInTheDocument();
    expect(screen.queryByText('A message for you')).not.toBeInTheDocument();
  });

  it('says "not found" for an order that is someone else’s', async () => {
    const tx = order({ gift: true });
    const other = { ...tx, provider: { ...tx.provider, id: new UUID(ORDER) } };
    renderSlip(other);
    expect(await screen.findByText(/couldn't find that page/i)).toBeInTheDocument();
    expect(screen.queryByText('Packing slip')).not.toBeInTheDocument();
  });

  it('says "not found" while the feature is off', async () => {
    renderSlip(order({ gift: true }), {
      initialState: { ...signedIn, capeswapFeatures22: { switches: { giftOrders: false } } },
    });
    expect(await screen.findByText(/couldn't find that page/i)).toBeInTheDocument();
  });

  it('says so when the order could not be loaded', async () => {
    renderSlip(new Error('network'));
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load this order.");
  });
});
