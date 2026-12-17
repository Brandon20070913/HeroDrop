/**
 * CapeSwap offers (Build 6, OFFERS): the price step's "Allow offers" switch and the seller's
 * two hidden amounts. Every listing and amount here is made up for the test only.
 */
import React from 'react';
import '@testing-library/jest-dom';
import { Form as FinalForm } from 'react-final-form';

import { types as sdkTypes } from '../../../../util/sdkLoader';
import { createOwnListing } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import messages from '../../../../translations/en.json';

import OfferFields, { offerInitialValues, offerUpdate } from './OfferFields';

const { screen, userEvent } = testingLibrary;
const { Money } = sdkTypes;

const stateWith = on => ({
  messages,
  initialState: { capeswapBuying: { switches: { offers: on } } },
});

const formWith = (initialValues, options, currency = 'USD') =>
  render(
    <FinalForm
      onSubmit={() => {}}
      initialValues={{ price: new Money(10000, 'USD'), ...initialValues }}
      render={({ handleSubmit }) => (
        <form onSubmit={handleSubmit}>
          <OfferFields formId="TestForm" currency={currency} />
        </form>
      )}
    />,
    options
  );

describe('offerInitialValues', () => {
  it('has offers on and no hidden amounts for a listing that never said otherwise', () => {
    expect(offerInitialValues(createOwnListing('l1'), 'USD')).toEqual({
      capeswapOffersAllowed: true,
      capeswapOfferAccept: null,
      capeswapOfferDecline: null,
    });
  });

  it('reads the switch from public data and the amounts from private data', () => {
    const listing = createOwnListing('l1', {
      publicData: { capeswapOffersOff: true },
      privateData: { capeswapOfferAuto: { acceptInCents: 9000, declineInCents: 7000 } },
    });
    const values = offerInitialValues(listing, 'USD');
    expect(values.capeswapOffersAllowed).toBe(false);
    expect(values.capeswapOfferAccept).toEqual(new Money(9000, 'USD'));
    expect(values.capeswapOfferDecline).toEqual(new Money(7000, 'USD'));
  });
});

describe('offerUpdate', () => {
  it('keeps the amounts out of public data: they go in private data only', () => {
    const update = offerUpdate({
      capeswapOffersAllowed: true,
      capeswapOfferAccept: new Money(9000, 'USD'),
      capeswapOfferDecline: new Money(7000, 'USD'),
    });
    expect(update.publicData).toEqual({ capeswapOffersOff: null });
    expect(update.privateData).toEqual({
      capeswapOfferAuto: { acceptInCents: 9000, declineInCents: 7000 },
    });
    expect(JSON.stringify(update.publicData)).not.toMatch(/9000|7000/);
  });

  it('saves one amount without the other', () => {
    expect(
      offerUpdate({ capeswapOffersAllowed: true, capeswapOfferAccept: new Money(9000, 'USD') })
        .privateData
    ).toEqual({ capeswapOfferAuto: { acceptInCents: 9000, declineInCents: null } });
  });

  it('marks the listing and drops the amounts when the seller turns offers off', () => {
    const update = offerUpdate({
      capeswapOffersAllowed: false,
      capeswapOfferAccept: new Money(9000, 'USD'),
    });
    expect(update.publicData).toEqual({ capeswapOffersOff: true });
    expect(update.privateData).toEqual({ capeswapOfferAuto: null });
  });

  it('clears what was saved when nothing is typed', () => {
    expect(offerUpdate({ capeswapOffersAllowed: true })).toEqual({
      publicData: { capeswapOffersOff: null },
      privateData: { capeswapOfferAuto: null },
    });
  });
});

describe('OfferFields', () => {
  it('shows nothing while the switch is off', () => {
    const { container } = formWith({ capeswapOffersAllowed: true }, stateWith(false));
    expect(container.querySelector('fieldset')).toBeNull();
  });

  it('shows nothing for a price that is not in US dollars', () => {
    const { container } = formWith({ capeswapOffersAllowed: true }, stateWith(true), 'EUR');
    expect(container.querySelector('fieldset')).toBeNull();
  });

  it('has "Allow offers" checked and the two optional amounts, said to be hidden', () => {
    formWith({ capeswapOffersAllowed: true }, stateWith(true));
    expect(screen.getByRole('checkbox', { name: 'Allow offers' })).toBeChecked();
    expect(screen.getByLabelText('Accept right away at or above (optional)')).toBeVisible();
    expect(screen.getByLabelText('Decline right away below (optional)')).toBeVisible();
    expect(screen.getByText('Only you see these two amounts. Buyers never do.')).toBeVisible();
  });

  it('hides the two amounts when the seller turns offers off', async () => {
    const user = userEvent.setup();
    formWith({ capeswapOffersAllowed: true }, stateWith(true));
    await user.click(screen.getByRole('checkbox', { name: 'Allow offers' }));
    expect(screen.getByRole('checkbox', { name: 'Allow offers' })).not.toBeChecked();
    expect(screen.queryByLabelText('Accept right away at or above (optional)')).toBeNull();
  });

  it('wants both amounts below the price, and the decline amount not above the accept one', async () => {
    const user = userEvent.setup();
    formWith({ capeswapOffersAllowed: true }, stateWith(true));
    const accept = screen.getByLabelText('Accept right away at or above (optional)');
    const decline = screen.getByLabelText('Decline right away below (optional)');
    await user.type(accept, '100');
    await user.tab();
    expect(await screen.findByText('It has to be less than your price.')).toBeVisible();
    await user.clear(accept);
    await user.type(accept, '90');
    await user.type(decline, '95');
    await user.tab();
    expect(await screen.findByText("It can't be more than your accept amount.")).toBeVisible();
  });
});
