import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configHeroDropGold from '../../config/configHeroDropGold';
import configHeroDropPremium from '../../config/configHeroDropPremium';

import { ItemGoldNote, ItemPrice } from './ItemParts';

// The item page with Gold switched on, whichever way the real switch stands.
jest.mock('../../config/configHeroDropGold', () => ({
  goldOn: true,
  goldBuyerFeePercent: 2,
  joinUrl: '',
  manageUrl: '',
  yearlyPriceUsd: 300,
  regularBuyerFeePercent: 5,
  minimumBuyerFeeInCents: 200,
  itemNoteFromPriceUsd: 1000,
  examplePriceUsd: 5000,
  memberMetadataKey: 'gold',
}));
// The membership page exists (Premium on), so the sentence can link to it
jest.mock('../../config/configHeroDropPremium', () => ({
  __esModule: true,
  default: {
    premiumOn: true,
    monthlyJoinUrl: '',
    yearlyJoinUrl: '',
    manageUrl: '',
    monthlyPriceUsd: 10,
    yearlyPriceUsd: 100,
    showJoinButtons: true,
    rewardsOn: false,
    pagePath: '/premium',
    welcomePath: '/premium/welcome',
    memberMetadataKey: 'premium',
  },
}));

const { Money } = sdkTypes;
const { screen } = testingLibrary;

// The sentence as the site writes it, so the numbers can be read in the test
const messages = {
  'HeroDrop.gold.item.note': 'Gold members pay a {percent}% fee on this item and save {saving}.',
  'HeroDrop.gold.item.link': 'See HeroDrop Gold',
  'HeroDrop.gold.item.linkSignedOut': 'Create account to join Gold',
  'HeroDrop.gold.badge': 'Gold',
};

const note = container => container.querySelector('p');

describe('The item page and HeroDrop Gold', () => {
  afterEach(() => {
    configHeroDropGold.goldOn = true;
    configHeroDropPremium.premiumOn = true;
  });

  it('says what a Gold member saves on a $5,000 item', () => {
    const { container } = render(
      <ItemGoldNote price={new Money(500000, 'USD')} isAuthenticated />,
      {
        messages,
      }
    );
    expect(note(container)).toHaveTextContent(
      'Gold members pay a 2% fee on this item and save $150.'
    );
  });

  it('shows from $1,000 and not below', () => {
    const at = render(<ItemGoldNote price={new Money(100000, 'USD')} isAuthenticated />, {
      messages,
    });
    // $50 against $20
    expect(note(at.container)).toHaveTextContent('save $30.');
    at.unmount();

    const below = render(<ItemGoldNote price={new Money(99999, 'USD')} isAuthenticated />, {
      messages,
    });
    expect(below.container).toBeEmptyDOMElement();
  });

  it('keeps the cents of a saving that has them', () => {
    // $1,234.56: 5% is $61.73, 2% is $24.69
    const { container } = render(
      <ItemGoldNote price={new Money(123456, 'USD')} isAuthenticated />,
      {
        messages,
      }
    );
    expect(note(container)).toHaveTextContent('save $37.04.');
  });

  it('links a signed-in visitor to the Gold card on the membership page', () => {
    render(<ItemGoldNote price={new Money(500000, 'USD')} isAuthenticated />, { messages });
    const link = screen.getByRole('link', { name: 'See HeroDrop Gold' });
    expect(link).toHaveAttribute('href', '/premium#gold');
    expect(screen.queryByRole('link', { name: 'Create account to join Gold' })).toBeNull();
  });

  it('sends a signed-out visitor to the create account page first', () => {
    render(<ItemGoldNote price={new Money(500000, 'USD')} isAuthenticated={false} />, {
      messages,
    });
    const link = screen.getByRole('link', { name: 'Create account to join Gold' });
    expect(link).toHaveAttribute('href', '/signup');
    expect(screen.queryByRole('link', { name: 'See HeroDrop Gold' })).toBeNull();
  });

  it('shows the sentence without a link while the membership page does not exist', () => {
    configHeroDropPremium.premiumOn = false;
    const { container } = render(
      <ItemGoldNote price={new Money(500000, 'USD')} isAuthenticated />,
      {
        messages,
      }
    );
    expect(note(container)).toHaveTextContent(
      'Gold members pay a 2% fee on this item and save $150.'
    );
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows nothing for a price in another currency, or without a price', () => {
    const other = render(<ItemGoldNote price={new Money(500000, 'EUR')} isAuthenticated />, {
      messages,
    });
    expect(other.container).toBeEmptyDOMElement();
    other.unmount();
    const none = render(<ItemGoldNote price={null} isAuthenticated />, { messages });
    expect(none.container).toBeEmptyDOMElement();
  });

  it('shows nothing while Gold is switched off', () => {
    configHeroDropGold.goldOn = false;
    const { container } = render(
      <ItemGoldNote price={new Money(500000, 'USD')} isAuthenticated />,
      {
        messages,
      }
    );
    expect(container).toBeEmptyDOMElement();
  });

  describe('inside the price block', () => {
    const props = {
      publicData: { listingType: 'sell-new-products' },
      validListingTypes: [
        { listingType: 'sell-new-products', defaultListingFields: { price: true } },
      ],
      marketplaceCurrency: 'USD',
    };

    it('sits under the price of a $5,000 item', () => {
      const { container } = render(
        <ItemPrice {...props} price={new Money(500000, 'USD')} isAuthenticated />,
        { messages }
      );
      expect(screen.getByText('$5,000')).toBeInTheDocument();
      expect(note(container)).toHaveTextContent('save $150.');
    });

    it('is not there for a $149 item', () => {
      const { container } = render(
        <ItemPrice {...props} price={new Money(14900, 'USD')} isAuthenticated />,
        { messages }
      );
      expect(screen.getByText('$149')).toBeInTheDocument();
      expect(note(container)).toBeNull();
    });

    it('is not there while Gold is switched off', () => {
      configHeroDropGold.goldOn = false;
      const { container } = render(
        <ItemPrice {...props} price={new Money(500000, 'USD')} isAuthenticated />,
        { messages }
      );
      expect(screen.getByText('$5,000')).toBeInTheDocument();
      expect(note(container)).toBeNull();
    });
  });
});
