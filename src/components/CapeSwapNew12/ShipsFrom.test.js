import React from 'react';
import '@testing-library/jest-dom';
import { Form as FinalForm } from 'react-final-form';

import { types as sdkTypes } from '../../util/sdkLoader';
import { createListing, createUser } from '../../util/testData';
import {
  getDefaultConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { getListingCardTranslations } from '../ListingCard/ListingCard.helpers';

import ShipsFromField from './ShipsFromField';
import { shipsFromUpdate } from '../../util/capeswapShipsFrom';

const { screen, fireEvent } = testingLibrary;
const { Money } = sdkTypes;

const messages = {
  'HeroDrop.new12.shipsFrom.card': '{shipping} · from {place}',
  'HeroDrop.new12.shipsFrom.cardLabel': '{shipping}, ships from {place}',
  'HeroDrop.money.item.shipping': '+ {price} shipping',
};

const FormWith = ({ initialValues }) => (
  <FinalForm
    onSubmit={() => null}
    initialValues={initialValues}
    render={() => <ShipsFromField formId="test" shippingEnabled />}
  />
);

describe('CapeSwap new 12 (4): the Ships from field', () => {
  it('asks only for a US state: there is no country to pick (US-only launch rule)', () => {
    render(<FormWith initialValues={{ capeswapShipsFromCountry: 'CA' }} />, {
      initialState: { capeswapNew12: { switches: { shipsFrom: true } } },
    });
    const state = screen.getByLabelText('HeroDrop.new12.shipsFrom.state');
    expect(state).toBeInTheDocument();
    expect(screen.queryByLabelText('HeroDrop.new12.shipsFrom.country')).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    // "Pick a state", then the 50 states, DC and Puerto Rico
    expect(state.querySelectorAll('option')).toHaveLength(53);
    fireEvent.change(state, { target: { value: 'TX' } });
    expect(state).toHaveValue('TX');
  });

  it('saves a US state and never another country', () => {
    expect(
      shipsFromUpdate(
        { capeswapShipsFromCountry: 'CA', capeswapShipsFromRegion: 'TX' },
        true,
        true
      )
    ).toEqual({ shipsFrom: { country: 'US', region: 'TX' } });
    expect(shipsFromUpdate({ capeswapShipsFromCountry: 'CA' }, true, true)).toEqual({
      shipsFrom: null,
    });
  });

  it('shows nothing while the switch is off', () => {
    render(<FormWith initialValues={{ capeswapShipsFromCountry: 'US' }} />, {
      initialState: { capeswapNew12: { switches: { shipsFrom: false } } },
    });
    expect(screen.queryByText('HeroDrop.new12.shipsFrom.legend')).not.toBeInTheDocument();
  });
});

describe('CapeSwap new 12 (4): the card line', () => {
  const config = getDefaultConfiguration();
  const intl = {
    formatMessage: ({ id }, values = {}) =>
      Object.entries(values).reduce(
        (text, [k, v]) => text.replace(`{${k}}`, v),
        messages[id] || id
      ),
    formatNumber: n => `${n}`,
  };
  const listing = createListing(
    'l1',
    {
      price: new Money(5000, config.currency),
      publicData: {
        shippingEnabled: true,
        shippingPriceInSubunitsOneItem: 600,
        shipsFrom: { country: 'US', region: 'TX' },
      },
    },
    { author: createUser('seller') }
  );

  it('adds "from TX" to the shipping line, and the full name to the label', () => {
    const t = getListingCardTranslations(listing, config, intl, null, {
      withShipping: true,
      shipsFrom: { long: 'Texas, United States', short: 'TX' },
    });
    expect(t.shippingText).toMatch(/shipping · from TX$/);
    expect(t.cardAriaLabel).toContain('ships from Texas, United States');
  });

  it('leaves the shipping line as it was without it', () => {
    const t = getListingCardTranslations(listing, config, intl, null, { withShipping: true });
    expect(t.shippingText).not.toContain('from');
  });
});
