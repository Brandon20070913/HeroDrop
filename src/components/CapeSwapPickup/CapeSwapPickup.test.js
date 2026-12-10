import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import {
  createCurrentUser,
  createListing,
  createTransaction,
  createUser,
  fakeIntl,
} from '../../util/testData';
import { getProcess } from '../../transactions/transaction';
import messages from '../../translations/en.json';
import {
  pickupInitialValues,
  pickupProblem,
  pickupUpdate,
  spacedCode,
  withLocalPickup,
} from '../../util/capeswapPickup';
import { getStateData } from '../../containers/TransactionPage/TransactionPage.stateData';
import PickupPanel from '../../containers/TransactionPage/TransactionPanel/PickupPanel';
import EditListingDeliveryForm from '../../containers/EditListingPage/EditListingWizard/EditListingDeliveryPanel/EditListingDeliveryForm';

import { PickupCheckoutNote, PickupChoiceNote, PickupListingNote } from './PickupNotes';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
const off = { initialState: { capeswapFeatures22: { switches: { localPickup: false } } } };
const noop = () => null;

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

afterEach(() => {
  delete window.fetch;
});

describe('Local pickup (22 features, 9): the settings and what is saved', () => {
  const config = {
    listing: {
      listingTypes: [
        {
          listingType: 'sell-new-products',
          transactionType: { process: 'default-purchase', unitType: 'item' },
          defaultListingFields: { shipping: true, pickup: false },
        },
        {
          listingType: 'rent',
          transactionType: { process: 'default-booking', unitType: 'day' },
          defaultListingFields: { pickup: false },
        },
      ],
    },
  };

  it('offers pickup on item listings only while the feature is on', () => {
    const on = withLocalPickup(config, true);
    expect(on.listing.listingTypes[0].defaultListingFields).toEqual({
      shipping: true,
      pickup: true,
    });
    expect(on.listing.listingTypes[1].defaultListingFields).toEqual({ pickup: false });
    // Off: the settings are untouched, so the Console's own setting decides
    expect(withLocalPickup(config, false)).toBe(config);
    expect(withLocalPickup(null, true)).toBe(null);
  });

  it('saves the area in public and the address in private, and neither without pickup', () => {
    const values = { pickupArea: '  Austin,  TX ', pickupAddress: ' Cafe Uno, 1 Main St ' };
    expect(pickupUpdate(values, true)).toEqual({
      publicData: { location: null, pickupArea: 'Austin, TX' },
      privateData: { pickupAddress: 'Cafe Uno, 1 Main St' },
    });
    expect(pickupUpdate(values, false)).toEqual({
      publicData: { location: null, pickupArea: null },
      privateData: { pickupAddress: null },
    });
    expect(pickupProblem(values)).toBe(null);
    expect(pickupProblem({ pickupArea: 'A', pickupAddress: 'Cafe Uno' })).toBe('area');
    expect(pickupProblem({ pickupArea: 'Austin', pickupAddress: 'Cafe' })).toBe('address');
  });

  it('reads a listing’s saved place for the form, and spaces a code for reading out', () => {
    const listing = {
      attributes: {
        publicData: { pickupArea: 'Austin, TX' },
        privateData: { pickupAddress: 'Cafe Uno, 1 Main St' },
      },
    };
    expect(pickupInitialValues(listing)).toEqual({
      pickupArea: 'Austin, TX',
      pickupAddress: 'Cafe Uno, 1 Main St',
    });
    expect(pickupInitialValues(null)).toEqual({ pickupArea: '', pickupAddress: '' });
    expect(spacedCode('042917')).toBe('042 917');
    expect(spacedCode('42')).toBe('');
  });
});

describe('Local pickup: the notes a buyer reads before paying', () => {
  const pickupListing = createListing('pickup-1', {
    publicData: { pickupEnabled: true, pickupArea: 'Austin, TX' },
  });

  it('says where, and to meet in a busy public place, on a pickup listing', () => {
    render(<PickupListingNote listing={pickupListing} />, { messages });
    expect(screen.getByTestId('pickup-listing-note')).toHaveTextContent(
      'Local pickup in Austin, TX. Meet in a busy public place. The pickup address shows after you buy.'
    );
  });

  it('shows nothing on a listing without pickup, or while the feature is off', () => {
    const shipped = createListing('ship-1', { publicData: { shippingEnabled: true } });
    render(<PickupListingNote listing={shipped} />, { messages });
    expect(screen.queryByTestId('pickup-listing-note')).not.toBeInTheDocument();
    render(<PickupListingNote listing={pickupListing} />, { messages, ...off });
    expect(screen.queryByTestId('pickup-listing-note')).not.toBeInTheDocument();
    render(<PickupChoiceNote />, { messages, ...off });
    expect(screen.queryByTestId('pickup-choice-note')).not.toBeInTheDocument();
  });

  it('tells the buyer at checkout that the address and the code come after paying', () => {
    render(
      <PickupCheckoutNote area="Austin, TX">
        <p>1 Home Street</p>
      </PickupCheckoutNote>,
      { messages }
    );
    const note = screen.getByTestId('pickup-checkout-note');
    expect(note).toHaveTextContent('Pickup area: Austin, TX');
    expect(note).toHaveTextContent('Meet in a busy public place.');
    expect(note).toHaveTextContent('6-digit handoff code');
    // The template's own box, with the listing's public address, is not drawn
    expect(screen.queryByText('1 Home Street')).not.toBeInTheDocument();
  });

  it('leaves the template’s own checkout box alone while the feature is off', () => {
    render(
      <PickupCheckoutNote area="Austin, TX">
        <p>1 Home Street</p>
      </PickupCheckoutNote>,
      { messages, ...off }
    );
    expect(screen.getByText('1 Home Street')).toBeInTheDocument();
    expect(screen.queryByTestId('pickup-checkout-note')).not.toBeInTheDocument();
  });
});

describe('Local pickup: the pickup card on the order page', () => {
  const waiting = { role: 'customer', state: 'waiting', locked: false, minutesLeft: 0 };

  it('shows the buyer the address, the safety line and their 6-digit code', async () => {
    window.fetch = jest.fn(() =>
      answer({ ...waiting, code: '042917', area: 'Austin, TX', address: 'Cafe Uno, 1 Main St' })
    );
    render(<PickupPanel transactionId={TX} transactionRole="customer" />, { messages });
    expect(await screen.findByTestId('pickup-code')).toHaveTextContent('042 917');
    expect(screen.getByTestId('pickup-address')).toHaveTextContent('Cafe Uno, 1 Main St');
    expect(screen.getByText('Meet in a busy public place.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finish handoff' })).not.toBeInTheDocument();
    expect(window.fetch.mock.calls[0][0]).toContain(`/api/capeswap/pickup/${TX}`);
  });

  it('lets the seller type the code: a wrong one says how many tries are left', async () => {
    const user = userEvent.setup();
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() =>
        answer({ ...waiting, role: 'provider', triesLeft: 5, address: 'Cafe Uno, 1 Main St' })
      )
      .mockImplementationOnce(() =>
        answer({ error: 'bad-request', reason: 'wrong', triesLeft: 4 }, 400)
      )
      .mockImplementationOnce(() => answer({}));
    render(<PickupPanel transactionId={TX} transactionRole="provider" />, { messages });

    const box = await screen.findByLabelText('The buyer’s 6-digit code');
    expect(screen.queryByTestId('pickup-code')).not.toBeInTheDocument();
    await user.type(box, '111 111');
    await user.click(screen.getByRole('button', { name: 'Finish handoff' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That code is not right. 4 tries left.'
    );
    expect(JSON.parse(window.fetch.mock.calls[1][1].body)).toEqual({ code: '111111' });

    await user.type(screen.getByLabelText('The buyer’s 6-digit code'), '042917');
    await user.click(screen.getByRole('button', { name: 'Finish handoff' }));
    expect(await screen.findByTestId('pickup-done')).toHaveTextContent(
      'Handed over. The buyer’s code was confirmed.'
    );
    expect(screen.queryByRole('button', { name: 'Finish handoff' })).not.toBeInTheDocument();
  });

  it('asks for 6 digits before sending anything', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ ...waiting, role: 'provider', triesLeft: 5 }));
    render(<PickupPanel transactionId={TX} transactionRole="provider" />, { messages });
    await user.type(await screen.findByLabelText('The buyer’s 6-digit code'), '12');
    await user.click(screen.getByRole('button', { name: 'Finish handoff' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Type the 6 digits of the buyer’s code.'
    );
    expect(window.fetch).toHaveBeenCalledTimes(1);
  });

  it('locks the code box for the seller after too many wrong tries', async () => {
    window.fetch = jest.fn(() =>
      answer({ ...waiting, role: 'provider', locked: true, minutesLeft: 42, triesLeft: 0 })
    );
    render(<PickupPanel transactionId={TX} transactionRole="provider" />, { messages });
    expect(await screen.findByTestId('pickup-locked')).toHaveTextContent(
      'Too many wrong tries. The code box is locked. Try again in 42 minutes.'
    );
    expect(screen.getByLabelText('The buyer’s 6-digit code')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Finish handoff' })).toBeDisabled();
  });

  it('keeps the address back until the order is paid, and shows nothing while off', async () => {
    window.fetch = jest.fn(() => answer({ ...waiting, state: 'unpaid' }));
    render(<PickupPanel transactionId={TX} transactionRole="customer" />, { messages });
    expect(
      await screen.findByText('The pickup address shows here once the payment has gone through.')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('pickup-code')).not.toBeInTheDocument();

    window.fetch = jest.fn();
    render(<PickupPanel transactionId={TX} transactionRole="customer" />, { messages, ...off });
    await waitFor(() => expect(screen.getAllByTestId('pickup-panel')).toHaveLength(1));
    expect(window.fetch).not.toHaveBeenCalled();
  });
});

describe('Local pickup: the seller’s plain "mark delivered" button', () => {
  const process = getProcess('default-purchase');
  // The test helper makes an order without its delivery method: added here
  const order = deliveryMethod => {
    const tx = createTransaction({
      id: 'order-1',
      customer: createUser('buyer-1'),
      provider: createUser('seller-1'),
      listing: createListing('item-1'),
      processName: 'default-purchase',
      lastTransition: 'transition/confirm-payment',
    });
    return { ...tx, attributes: { ...tx.attributes, protectedData: { deliveryMethod } } };
  };
  const stateOf = (deliveryMethod, pickupCodeOn) =>
    getStateData(
      {
        transaction: order(deliveryMethod),
        transactionRole: 'provider',
        intl: fakeIntl,
        transitionInProgress: false,
        transitionError: null,
        onTransition: noop,
        sendReviewInProgress: false,
        sendReviewError: null,
        onOpenReviewModal: noop,
        pickupCodeOn,
      },
      process
    );

  it('is not offered on a pickup order: the handoff is finished with the code', () => {
    const state = stateOf('pickup', true);
    expect(state.processState).toBe('purchased');
    expect(state.showActionButtons).toBeFalsy();
    expect(state.primaryButtonProps).toBeUndefined();
  });

  it('stays on shipped orders, and on pickup orders while the feature is off', () => {
    expect(stateOf('shipping', true).primaryButtonProps).toBeTruthy();
    expect(stateOf('pickup', false).primaryButtonProps).toBeTruthy();
  });
});

describe('Local pickup: the seller’s listing form', () => {
  const formProps = {
    intl: fakeIntl,
    dispatch: noop,
    saveActionMsg: 'Save',
    marketplaceCurrency: 'USD',
    allowOrdersOfMultipleItems: false,
    updated: false,
    updateInProgress: false,
    disabled: false,
    ready: false,
  };

  it('asks for a public area and a private address, not for the template’s map address', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(
      <EditListingDeliveryForm
        {...formProps}
        onSubmit={onSubmit}
        pickupCodeOn
        initialValues={{ deliveryOptions: [], pickupArea: '', pickupAddress: '' }}
      />,
      { messages }
    );
    expect(screen.queryByText('Pickup address')).not.toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();

    await user.click(screen.getByLabelText('Local pickup'));
    // Ticked, but no place yet: not ready to save
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText('Pickup area (everyone sees this)'), 'Austin, TX');
    await user.type(
      screen.getByLabelText('Pickup address (shown only after purchase)'),
      'Cafe Uno, 1 Main St'
    );
    expect(save).toBeEnabled();
    await user.click(save);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      deliveryOptions: ['pickup'],
      pickupArea: 'Austin, TX',
      pickupAddress: 'Cafe Uno, 1 Main St',
    });
    expect(
      screen.getByText(/the buyer pays on CapeSwap and gets a 6-digit code/)
    ).toBeInTheDocument();
  });

  it('keeps the template’s own pickup boxes while the feature is off', () => {
    render(<EditListingDeliveryForm {...formProps} onSubmit={noop} />, { messages });
    expect(screen.queryByLabelText('Pickup area (everyone sees this)')).not.toBeInTheDocument();
    expect(screen.queryByText(/6-digit code/)).not.toBeInTheDocument();
  });
});
