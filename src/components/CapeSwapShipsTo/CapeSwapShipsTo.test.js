import React from 'react';
import { Form as FinalForm } from 'react-final-form';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createListing, createUser } from '../../util/testData';
import { types as sdkTypes } from '../../util/sdkLoader';
import messages from '../../translations/en.json';
import {
  SHIP_COUNTRY_STORAGE_KEY,
  chooseBuyerCountry,
  detectBuyerCountry,
  isHiddenForCountry,
} from '../../util/capeswapShipsTo';
import { guessCountry, searchChoicesFor, shipsToCountry } from '../../util/capeswapShipsToCore';
import { ListingCard } from '../../components';

import {
  ShipsToField,
  shipsToInitialValues,
  shipsToUpdate,
  withoutOlderShipsField,
} from './ShipsToField';
import ShipsToSearchLine from './ShipsToSearchLine';
import ShipsToNote from './ShipsToNote';

const { screen, userEvent, within } = testingLibrary;
const { UUID } = sdkTypes;

const buyerIn = (country, extra = {}) => ({
  capeswapFeatures22: {
    switches: null,
    buyerCountry: country ? { country, source: 'picked' } : null,
  },
  ...extra,
});
const off = { capeswapFeatures22: { switches: { shipsTo: false }, buyerCountry: null } };

const listingThatShips = (shipsTo, authorId = 'seller-1') =>
  createListing(
    'listing-1',
    { publicData: { shippingEnabled: true, ...(shipsTo ? { shipsTo } : {}) } },
    { author: createUser(authorId) }
  );

beforeEach(() => {
  window.localStorage.clear();
});

describe('Ships to my country (22 features, 12): the rules', () => {
  it('knows which choice covers which country', () => {
    expect(shipsToCountry('us-only', 'US')).toBe(true);
    expect(shipsToCountry('us-only', 'CA')).toBe(false);
    expect(shipsToCountry('us-canada', 'CA')).toBe(true);
    expect(shipsToCountry('us-canada', 'GB')).toBe(false);
    expect(shipsToCountry('worldwide', 'GB')).toBe(true);
    // Nobody is turned away on a guess
    expect(shipsToCountry('us-only', null)).toBe(true);
  });

  it('asks a search for only what ships to the visitor', () => {
    expect(searchChoicesFor('US')).toBeNull();
    expect(searchChoicesFor(null)).toBeNull();
    expect(searchChoicesFor('CA')).toEqual(['us-canada', 'worldwide']);
    expect(searchChoicesFor('JP')).toEqual(['worldwide']);
  });

  it('guesses the country from the time zone first, then the language', () => {
    expect(guessCountry({ timeZone: 'America/Toronto', languages: ['en-US'] })).toBe('CA');
    expect(guessCountry({ timeZone: 'America/Chicago', languages: ['en-GB'] })).toBe('US');
    expect(guessCountry({ timeZone: 'Europe/Paris', languages: ['fr-FR', 'fr'] })).toBe('FR');
    expect(guessCountry({ timeZone: 'Europe/Paris', languages: ['fr'] })).toBeNull();
    expect(guessCountry({})).toBeNull();
  });

  it('hides a listing that does not ship to the visitor, never their own', () => {
    expect(isHiddenForCountry(listingThatShips('us-only'), 'CA', null)).toBe(true);
    expect(isHiddenForCountry(listingThatShips(null), 'CA', null)).toBe(true);
    // US-only launch rule: a listing that picked Canada earlier ships within the US only
    expect(isHiddenForCountry(listingThatShips('us-canada'), 'CA', null)).toBe(true);
    expect(isHiddenForCountry(listingThatShips('us-only'), 'US', null)).toBe(false);
    expect(isHiddenForCountry(listingThatShips('us-only'), null, null)).toBe(false);
    expect(isHiddenForCountry(listingThatShips('us-only', 'me'), 'CA', 'me')).toBe(false);
  });

  it('takes the country from the visitor’s pick, then their last address, then the browser', () => {
    const member = { attributes: { profile: { privateData: { capeswapShipCountry: 'GB' } } } };
    expect(detectBuyerCountry(member)).toEqual({ country: 'GB', source: 'address' });
    window.localStorage.setItem(SHIP_COUNTRY_STORAGE_KEY, 'CA');
    expect(detectBuyerCountry(member)).toEqual({ country: 'CA', source: 'picked' });
    window.localStorage.setItem(SHIP_COUNTRY_STORAGE_KEY, 'nonsense');
    expect(detectBuyerCountry(member)).toEqual({ country: 'GB', source: 'address' });
  });

  it('saves a pick in the browser and in a signed-in member’s account', async () => {
    const dispatch = jest.fn();
    const updateProfile = jest.fn(() => Promise.resolve());
    const signedIn = () => ({ user: { currentUser: { id: new UUID('u1') } } });
    await chooseBuyerCountry('CA')(dispatch, signedIn, { currentUser: { updateProfile } });
    expect(window.localStorage.getItem(SHIP_COUNTRY_STORAGE_KEY)).toBe('CA');
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { country: 'CA', source: 'picked' } })
    );
    expect(updateProfile).toHaveBeenCalledWith({ privateData: { capeswapShipCountry: 'CA' } });
  });

  it('remembers an order’s country without replacing the visitor’s own pick', async () => {
    const dispatch = jest.fn();
    const signedOut = () => ({ user: {} });
    await chooseBuyerCountry('GB', 'address')(dispatch, signedOut, {});
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(SHIP_COUNTRY_STORAGE_KEY)).toBeNull();

    window.localStorage.setItem(SHIP_COUNTRY_STORAGE_KEY, 'CA');
    dispatch.mockClear();
    await chooseBuyerCountry('GB', 'address')(dispatch, signedOut, {});
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('Ships to my country (12) in the listing form', () => {
  const renderField = (initialValues, shippingEnabled = true, options = {}) =>
    render(
      <FinalForm
        onSubmit={() => {}}
        initialValues={initialValues}
        render={() => <ShipsToField formId="delivery" shippingEnabled={shippingEnabled} />}
      />,
      { messages, ...options }
    );

  it('says the item ships within the United States only, with no question (US-only launch rule)', () => {
    renderField(shipsToInitialValues({}));
    const group = screen.getByRole('group', { name: 'Ships to' });
    expect(group).toHaveTextContent('Ships within the United States only.');
    expect(within(group).queryAllByRole('radio')).toHaveLength(0);
    expect(group).not.toHaveTextContent('customs');
  });

  it('starts from what the listing says, also the older yes or no answer', () => {
    expect(shipsToInitialValues({ shipsTo: 'us-only' })).toEqual({
      capeswapShipsTo: 'us-only',
    });
    // A choice no longer offered starts as United States only
    expect(shipsToInitialValues({ shipsTo: 'worldwide' })).toEqual({
      capeswapShipsTo: 'us-only',
    });
    expect(shipsToInitialValues({ shipsInternationally: 'yes' })).toEqual({
      capeswapShipsTo: 'us-only',
    });
  });

  it('saves the choice and keeps the older answer in step', () => {
    // A choice no longer offered is saved as United States only
    expect(shipsToUpdate({ capeswapShipsTo: 'us-canada' }, true, true)).toEqual({
      shipsTo: 'us-only',
      shipsInternationally: 'no',
    });
    expect(shipsToUpdate({}, true, true)).toEqual({
      shipsTo: 'us-only',
      shipsInternationally: 'no',
    });
    expect(shipsToUpdate({ capeswapShipsTo: 'worldwide' }, false, true)).toEqual({});
    expect(shipsToUpdate({ capeswapShipsTo: 'worldwide' }, true, false)).toEqual({});
  });

  it('is not shown when the seller offers no shipping, or while the feature is off', () => {
    expect(renderField({}, false).container).toBeEmptyDOMElement();
    expect(renderField({}, true, { initialState: off }).container).toBeEmptyDOMElement();
  });

  it('leaves the older yes or no field out while the feature is on', () => {
    const fields = [{ key: 'universe' }, { key: 'shipsInternationally' }];
    expect(withoutOlderShipsField(fields, true)).toEqual([{ key: 'universe' }]);
    expect(withoutOlderShipsField(fields, false)).toBe(fields);
  });
});

describe('Ships to my country (12) for a visitor outside the United States', () => {
  it('says CapeSwap ships within the US only (US-only launch rule), and lets them change the country', async () => {
    const user = userEvent.setup();
    render(<ShipsToSearchLine />, { messages, initialState: buyerIn('CA') });
    expect(screen.getByRole('status')).toHaveTextContent(
      'CapeSwap ships within the United States only.'
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('Canada');
    await user.click(screen.getByRole('button', { name: 'Change country' }));
    await user.selectOptions(screen.getByLabelText('Shipping to'), 'GB');
    expect(screen.getByRole('status')).toHaveTextContent(
      'CapeSwap ships within the United States only.'
    );
    expect(window.localStorage.getItem(SHIP_COUNTRY_STORAGE_KEY)).toBe('GB');
    // Back to the United States: the picker stays, so the choice can be undone
    await user.selectOptions(screen.getByLabelText('Shipping to'), 'US');
    expect(screen.getByRole('status')).toHaveTextContent('Showing every item.');
  });

  it('shows no line to a visitor in the United States, or one whose country is not known', () => {
    expect(
      render(<ShipsToSearchLine />, { messages, initialState: buyerIn('US') }).container
    ).toBeEmptyDOMElement();
    expect(
      render(<ShipsToSearchLine />, { messages, initialState: buyerIn(null) }).container
    ).toBeEmptyDOMElement();
    expect(
      render(<ShipsToSearchLine />, {
        messages,
        initialState: {
          capeswapFeatures22: {
            switches: { shipsTo: false },
            buyerCountry: { country: 'CA', source: 'picked' },
          },
        },
      }).container
    ).toBeEmptyDOMElement();
  });

  it('says by the Buy button that a listing that picked Canada earlier no longer ships there', () => {
    render(<ShipsToNote listing={listingThatShips('us-canada')} />, {
      messages,
      initialState: buyerIn('CA'),
    });
    expect(screen.getByRole('status')).toHaveTextContent("This item doesn't ship to Canada.");
  });

  it('says by the Buy button when the item does not ship to them', () => {
    render(<ShipsToNote listing={listingThatShips('us-only')} />, {
      messages,
      initialState: buyerIn('CA'),
    });
    expect(screen.getByRole('status')).toHaveTextContent("This item doesn't ship to Canada.");
    expect(screen.getByRole('button', { name: 'Change country' })).toBeInTheDocument();
  });

  it('shows no note to a visitor in the United States', () => {
    const { container } = render(<ShipsToNote listing={listingThatShips('worldwide')} />, {
      messages,
      initialState: buyerIn('US'),
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('takes a listing that does not ship to them out of the lists', () => {
    const hidden = render(<ListingCard listing={listingThatShips('us-only')} />, {
      messages,
      initialState: buyerIn('CA'),
    });
    expect(hidden.container.querySelector('a')).toBeNull();
    hidden.unmount();

    // US-only launch rule: a listing that picked Canada earlier is out of the list too
    const alsoHidden = render(<ListingCard listing={listingThatShips('us-canada')} />, {
      messages,
      initialState: buyerIn('CA'),
    });
    expect(alsoHidden.container.querySelector('a')).toBeNull();
    alsoHidden.unmount();
    const shown = render(<ListingCard listing={listingThatShips('us-only')} />, {
      messages,
      initialState: buyerIn('US'),
    });
    expect(shown.container.querySelector('a')).not.toBeNull();
    shown.unmount();

    // A saved item stays on the favorites list
    const kept = render(<ListingCard listing={listingThatShips('us-only')} keepWhenNotShipped />, {
      messages,
      initialState: buyerIn('CA'),
    });
    expect(kept.container.querySelector('a')).not.toBeNull();
  });
});
