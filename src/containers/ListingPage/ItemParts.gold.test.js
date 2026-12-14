import React from 'react';
import '@testing-library/jest-dom';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

import { types as sdkTypes } from '../../util/sdkLoader';
import {
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
} from '../../util/testHelpers';
import configHeroDropGold from '../../config/configHeroDropGold';
import configHeroDropPremium from '../../config/configHeroDropPremium';

import { ItemGoldNote, ItemPrice } from './ItemParts';

// The item page with Gold switched on, whichever way the real switch stands.
jest.mock('../../config/configHeroDropGold', () => ({
  goldOn: true,
  goldDiscountPercent: 3,
  joinUrl: '',
  manageUrl: '',
  yearlyPriceUsd: 300,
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

// The money rules these tests use, whatever the real file says
jest.mock('../../config/configMoney', () => ({
  sellerFeePercent: 10,
  minimumSellerFeeInCents: 0,
  buyerFeePercent: 0,
  goldDiscountPercent: 3,
  goldYearlyPriceUsd: 300,
  premiumRewardsPercent: 2,
  freeAccountRewardsPercent: 0,
  grandOpeningPercentOff: 10,
  grandOpeningMaxDiscountInCents: 4000,
  grandOpeningEndDate: '2027-07-31',
}));

const { Money } = sdkTypes;
const { act, screen, within } = testingLibrary;

// The sentence as the site writes it, so the numbers can be read in the test
const messages = {
  'HeroDrop.gold.item.note': 'Gold members get {percent}% off this item and save {saving}.',
  'HeroDrop.money.item.allFeesIncluded': 'All fees included',
  'HeroDrop.money.item.shipping': '+ {price} shipping',
  'HeroDrop.money.item.freeShipping': 'Free shipping',
  'HeroDrop.money.item.goldPrice': 'Your Gold price: {price}',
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
    expect(note(container)).toHaveTextContent('Gold members get 3% off this item and save $150.');
  });

  it('shows from $1,000 and not below', () => {
    const at = render(<ItemGoldNote price={new Money(100000, 'USD')} isAuthenticated />, {
      messages,
    });
    // 3% of $1,000
    expect(note(at.container)).toHaveTextContent('save $30.');
    at.unmount();

    const below = render(<ItemGoldNote price={new Money(99999, 'USD')} isAuthenticated />, {
      messages,
    });
    expect(below.container).toBeEmptyDOMElement();
  });

  it('keeps the cents of a saving that has them', () => {
    // $1,234.56: 3% is $37.0368, rounded to the nearest cent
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
    expect(note(container)).toHaveTextContent('Gold members get 3% off this item and save $150.');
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

  // The server draws every page as signed out. A signed-in browser already knows the visitor on
  // its first draw, and that draw must be the same as the server's, or React throws the server's
  // page away and draws it again (errors 418 and 423 in the browser console).
  describe('when the page wakes up in the browser', () => {
    const price = new Money(500000, 'USD');
    const member = { attributes: { profile: { metadata: { gold: true } } } };
    const priceProps = {
      publicData: { listingType: 'sell-new-products' },
      validListingTypes: [
        { listingType: 'sell-new-products', defaultListingFields: { price: true } },
      ],
      marketplaceCurrency: 'USD',
      price,
    };
    const inPage = ui => <TestProvider messages={messages}>{ui}</TestProvider>;
    const drawn = ui => renderToString(inPage(ui));

    // The test set-up's own wrappers warn about drawing on the server ("useLayoutEffect does
    // nothing on the server"). That is not about the sentence, so it is kept out of the test
    // output. Anything else React complains about is kept, and every test here expects none.
    let complaints;
    let consoleError;
    beforeEach(() => {
      complaints = [];
      consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
        if (!String(args[0]).includes('useLayoutEffect does nothing on the server')) {
          complaints.push(args);
        }
      });
    });
    afterEach(() => {
      consoleError.mockRestore();
    });

    // The browser takes over the page the server drew for a signed-out visitor
    const wakeUp = async ui => {
      const container = document.createElement('div');
      container.innerHTML = drawn(<ItemGoldNote price={price} isAuthenticated={false} />);
      document.body.appendChild(container);
      const serverNote = note(container);
      const recoverableErrors = [];
      let root;
      await act(async () => {
        root = hydrateRoot(container, inPage(ui), {
          onRecoverableError: e => recoverableErrors.push(e),
        });
      });
      const close = () => {
        act(() => root.unmount());
        container.remove();
      };
      return { container, serverNote, recoverableErrors, close };
    };

    it('first draws the sentence for a signed-in visitor exactly as the server drew it', () => {
      const onServer = drawn(<ItemGoldNote price={price} isAuthenticated={false} />);
      expect(onServer).toContain('Create account to join Gold');
      expect(drawn(<ItemGoldNote price={price} isAuthenticated />)).toEqual(onServer);
      expect(complaints).toEqual([]);
    });

    it('first draws the whole price block the same for everyone, a Gold member too', () => {
      const onServer = drawn(<ItemPrice {...priceProps} />);
      expect(onServer).toContain('save ');
      expect(drawn(<ItemPrice {...priceProps} isAuthenticated />)).toEqual(onServer);
      expect(drawn(<ItemPrice {...priceProps} isAuthenticated currentUser={member} />)).toEqual(
        onServer
      );
      expect(complaints).toEqual([]);
    });

    it('keeps the server’s page for a signed-in visitor, then links to the Gold card', async () => {
      const page = await wakeUp(<ItemGoldNote price={price} isAuthenticated />);
      expect(page.recoverableErrors).toEqual([]);
      // The very sentence the server drew is still on the page: nothing was drawn again
      expect(note(page.container)).toBe(page.serverNote);
      expect(page.serverNote).toHaveTextContent('Gold members get 3% off this item and save $150.');
      const link = within(page.container).getByRole('link', { name: 'See HeroDrop Gold' });
      expect(link).toHaveAttribute('href', '/premium#gold');
      expect(within(page.container).queryByRole('link', { name: /Create account/ })).toBeNull();
      expect(complaints).toEqual([]);
      page.close();
    });

    it('keeps the server’s page for a signed-out visitor, with the create account link', async () => {
      const page = await wakeUp(<ItemGoldNote price={price} isAuthenticated={false} />);
      expect(page.recoverableErrors).toEqual([]);
      expect(note(page.container)).toBe(page.serverNote);
      const link = within(page.container).getByRole('link', {
        name: 'Create account to join Gold',
      });
      expect(link).toHaveAttribute('href', '/signup');
      expect(complaints).toEqual([]);
      page.close();
    });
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

    it('says "All fees included" and the shipping under the price', () => {
      const shipping = render(
        <ItemPrice
          {...props}
          publicData={{
            ...props.publicData,
            shippingEnabled: true,
            shippingPriceInSubunitsOneItem: 800,
          }}
          price={new Money(10500, 'USD')}
        />,
        { messages }
      );
      expect(screen.getByText('All fees included')).toBeInTheDocument();
      expect(screen.getByText('+ $8.00 shipping')).toBeInTheDocument();
      shipping.unmount();

      const free = render(
        <ItemPrice
          {...props}
          publicData={{
            ...props.publicData,
            shippingEnabled: true,
            shippingPriceInSubunitsOneItem: 0,
          }}
          price={new Money(50000, 'USD')}
        />,
        { messages }
      );
      expect(screen.getByText('Free shipping')).toBeInTheDocument();
      free.unmount();

      // Pickup only: no shipping to name
      render(<ItemPrice {...props} price={new Money(10500, 'USD')} />, { messages });
      expect(screen.getByText('All fees included')).toBeInTheDocument();
      expect(screen.queryByText(/shipping/i)).toBeNull();
    });

    it('shows a signed-in Gold member their Gold price, in place of the Gold sentence', () => {
      const member = { attributes: { profile: { metadata: { gold: true } } } };
      const { container } = render(
        <ItemPrice
          {...props}
          price={new Money(10500, 'USD')}
          isAuthenticated
          currentUser={member}
        />,
        { messages }
      );
      // $105.00 less 3% ($3.15)
      expect(screen.getByText('$101.85')).toBeInTheDocument();
      expect(container).toHaveTextContent('Your Gold price: $101.85');
      expect(note(container)).toBeNull();
    });

    it('shows no Gold price to someone who is not a member, or is signed out', () => {
      const notMember = { attributes: { profile: { metadata: {}, publicData: { gold: true } } } };
      const one = render(
        <ItemPrice
          {...props}
          price={new Money(10500, 'USD')}
          isAuthenticated
          currentUser={notMember}
        />,
        { messages }
      );
      expect(screen.queryByText(/Your Gold price/)).toBeNull();
      one.unmount();
      const member = { attributes: { profile: { metadata: { gold: true } } } };
      render(
        <ItemPrice
          {...props}
          price={new Money(10500, 'USD')}
          isAuthenticated={false}
          currentUser={member}
        />,
        { messages }
      );
      expect(screen.queryByText(/Your Gold price/)).toBeNull();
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

    // User friction #22: a sold item can't be bought, so nothing about buying it for less
    it('is not there on a sold item, and neither is the grand opening price', () => {
      const sold = render(
        <ItemPrice
          {...props}
          price={new Money(500000, 'USD')}
          isAuthenticated
          showPromoNote
          isSold
        />,
        { messages }
      );
      expect(sold.getByText('$5,000')).toBeInTheDocument();
      expect(note(sold.container)).toBeNull();
      expect(sold.queryByText('HeroDrop.promo.item.withCode')).toBeNull();
      sold.unmount();

      // The same item still for sale has both
      const live = render(
        <ItemPrice {...props} price={new Money(500000, 'USD')} isAuthenticated showPromoNote />,
        { messages }
      );
      expect(note(live.container)).toHaveTextContent('save $150.');
      expect(live.getByText('HeroDrop.promo.item.withCode')).toBeInTheDocument();
    });
  });
});
