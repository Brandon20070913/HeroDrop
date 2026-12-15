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
  it('asks for a state in the United States, and not for another country', () => {
    render(<FormWith initialValues={{ capeswapShipsFromCountry: 'US' }} />, {
      initialState: { capeswapNew12: { switches: { shipsFrom: true } } },
    });
    expect(screen.getByLabelText('HeroDrop.new12.shipsFrom.state')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('HeroDrop.new12.shipsFrom.country'), {
      target: { value: 'CA' },
    });
    expect(screen.queryByLabelText('HeroDrop.new12.shipsFrom.state')).not.toBeInTheDocument();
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
