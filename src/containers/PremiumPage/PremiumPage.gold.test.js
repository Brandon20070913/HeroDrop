import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import {
  renderWithProviders as render,
  TestProvider,
  testingLibrary,
} from '../../util/testHelpers';

import { PremiumPageComponent } from './PremiumPage';

// Premium and Gold are switched on for these tests, whichever way the real switches stand.
// Each test passes its own settings to the page.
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
    rewardsRatePercent: { premium: 5, free: 0 },
    rewardsMonthlyCapUsd: 25,
    lockEmailAtStripe: true,
    pagePath: '/premium',
    welcomePath: '/premium/welcome',
    memberMetadataKey: 'premium',
  },
}));
jest.mock('../../config/configHeroDropGold', () => ({
  goldOn: true,
  goldDiscountPercent: 3,
  joinUrl: '',
  manageUrl: '',
  yearlyPriceUsd: 300,
  itemNoteFromPriceUsd: 1000,
  examplePriceUsd: 5000,
  memberMetadataKey: 'gold',
  lockEmailAtStripe: true,
}));

// The money rules these tests use: a 10% seller fee, 3% off for Gold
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

const { screen, within, act } = testingLibrary;

const JOIN = 'https://buy.stripe.com/test_gold';
const MANAGE = 'https://billing.stripe.com/p/login/test_gold_manage';

const premium = overrides => ({
  premiumOn: true,
  monthlyJoinUrl: '',
  yearlyJoinUrl: '',
  manageUrl: '',
  monthlyPriceUsd: 10,
  yearlyPriceUsd: 100,
  showJoinButtons: true,
  rewardsOn: false,
  rewardsRatePercent: { premium: 5, free: 0 },
  rewardsMonthlyCapUsd: 25,
  lockEmailAtStripe: true,
  pagePath: '/premium',
  welcomePath: '/premium/welcome',
  memberMetadataKey: 'premium',
  ...overrides,
});

const gold = overrides => ({
  goldOn: true,
  goldDiscountPercent: 3,
  joinUrl: JOIN,
  manageUrl: MANAGE,
  yearlyPriceUsd: 300,
  itemNoteFromPriceUsd: 1000,
  examplePriceUsd: 5000,
  memberMetadataKey: 'gold',
  lockEmailAtStripe: true,
  ...overrides,
});

const USER_ID = '5a1c7f2e-0000-4000-8000-00000000abcd';
const USER_EMAIL = 'fan@example.com';

const signedIn = profile => ({
  auth: { isAuthenticated: true },
  user: {
    currentUser: createCurrentUser(USER_ID, {
      email: USER_EMAIL,
      profile: {
        firstName: 'Fan',
        lastName: 'Example',
        displayName: 'Fan E',
        abbreviatedName: 'FE',
        ...profile,
      },
    }),
  },
});

// The Gold card's sentences as the site writes them, so the numbers can be read in the tests
const messages = {
  'HeroDrop.gold.page.discount.title': '{percent}% off every item',
  'HeroDrop.gold.page.discount.text':
    'Gold members get {percent}% off the item price on every order. Shipping is not discounted.',
  'HeroDrop.gold.page.example.title': 'Example: a {price} item',
  'HeroDrop.gold.page.yearlyLine': '{yearly} a year, paid once a year.',
  'HeroDrop.gold.page.perMonth': 'a month, billed yearly',
  'HeroDrop.gold.page.perYear': 'a year',
  'HeroDrop.gold.page.terms': 'Renews every year until you cancel',
};

// The header loads parts of itself a moment later, so each render waits for that.
const renderPage = async (goldConfig, initialState, premiumConfig = premium()) => {
  let result;
  await act(async () => {
    result = render(
      <PremiumPageComponent premiumConfig={premiumConfig} goldConfig={goldConfig} />,
      { initialState, messages }
    );
  });
  return result;
};

const goldCard = container => container.querySelector('#gold');

describe('The membership page and HeroDrop Gold', () => {
  describe('the Gold card', () => {
    it('shows the price as $25 a month, billed yearly, and $300 a year', async () => {
      const { container } = await renderPage(gold());
      const card = goldCard(container);
      expect(card).toBeInTheDocument();
      expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent(
        'HeroDrop.gold.page.title'
      );
      expect(within(card).getByText('$25')).toBeInTheDocument();
      expect(within(card).getByText('a month, billed yearly')).toBeInTheDocument();
      expect(within(card).getByText('$300 a year, paid once a year.')).toBeInTheDocument();
    });

    it('names 3% off every item, and no fee', async () => {
      const { container } = await renderPage(gold());
      const card = goldCard(container);
      expect(within(card).getByText('3% off every item')).toBeInTheDocument();
      expect(card).toHaveTextContent(
        'Gold members get 3% off the item price on every order. Shipping is not discounted.'
      );
      expect(card).not.toHaveTextContent(/buyer fee|service fee/i);
    });

    it('shows the example with a $5,000 item: save $150, Gold price $4,850', async () => {
      const { container } = await renderPage(gold());
      const card = goldCard(container);
      expect(within(card).getByText('Example: a $5,000 item')).toBeInTheDocument();
      const rows = [...card.querySelectorAll('dl > div')].map(row => row.textContent);
      expect(rows).toEqual([
        'HeroDrop.gold.page.example.itemPrice$5,000',
        'HeroDrop.gold.page.example.saving−$150',
        'HeroDrop.gold.page.example.goldPrice$4,850',
      ]);
    });

    it('says "Renews every year until you cancel"', async () => {
      const { container } = await renderPage(gold());
      expect(
        within(goldCard(container)).getByText('Renews every year until you cancel')
      ).toBeInTheDocument();
    });

    it('sits under the Premium price cards and above the perks', async () => {
      const { container } = await renderPage(gold());
      const titles = [...container.querySelectorAll('h2')].map(h => h.textContent);
      expect(titles).toEqual([
        'HeroDrop.premium.page.pricesTitle',
        'HeroDrop.gold.page.title',
        'HeroDrop.premium.page.perksTitle',
        'HeroDrop.premium.page.termsTitle',
      ]);
    });

    it('shows only the yearly price when it does not divide into whole cents a month', async () => {
      const { container } = await renderPage(gold({ yearlyPriceUsd: 299 }));
      const card = goldCard(container);
      expect(within(card).getByText('$299')).toBeInTheDocument();
      expect(within(card).getByText('a year')).toBeInTheDocument();
      expect(within(card).queryByText('a month, billed yearly')).toBeNull();
    });

    it('no longer calls Premium "one paid membership" in the page\'s first line', async () => {
      await renderPage(gold());
      expect(screen.getByText('HeroDrop.gold.page.premiumIntro')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.premium.page.intro')).toBeNull();
    });
  });

  describe('for a visitor who is signed out', () => {
    it('asks them to create an account first, and comes back to the Gold card', async () => {
      const { container } = await renderPage(gold());
      const card = goldCard(container);
      const button = within(card).getByRole('link', { name: 'HeroDrop.gold.page.joinSignedOut' });
      expect(button).toHaveAttribute('href', '/signup');
      expect(within(card).queryByRole('link', { name: 'HeroDrop.gold.page.join' })).toBeNull();
      // No link to Stripe's payment page for somebody without an account
      expect(card.querySelector(`a[href^="${JOIN}"]`)).toBeNull();
    });

    it('shows the Manage membership button as the owner pasted it, with the email line', async () => {
      const { container } = await renderPage(gold());
      const card = goldCard(container);
      const link = within(card).getByRole('link', {
        name: 'HeroDrop.premium.manageMembership',
      });
      expect(link).toHaveAttribute('href', MANAGE);
      expect(within(card).getByText('HeroDrop.premium.manageByEmail')).toBeInTheDocument();
      expect(within(card).queryByText('HeroDrop.gold.page.manage')).toBeNull();
    });
  });

  describe('for a signed-in user who is not a member', () => {
    it('links the join button to Stripe with their user ID and email', async () => {
      const { container } = await renderPage(gold(), signedIn({ metadata: {} }));
      const button = within(goldCard(container)).getByRole('link', {
        name: 'HeroDrop.gold.page.join',
      });
      const url = new URL(button.getAttribute('href'));
      expect(url.origin + url.pathname).toBe(JOIN);
      expect(url.searchParams.get('client_reference_id')).toBe(USER_ID);
      expect(url.searchParams.get('locked_prefilled_email')).toBe(USER_EMAIL);
    });

    it('is not a member because of something they can edit themselves', async () => {
      const { container } = await renderPage(
        gold(),
        signedIn({ metadata: {}, publicData: { gold: true }, protectedData: { gold: true } })
      );
      const card = goldCard(container);
      expect(within(card).queryByText('HeroDrop.gold.page.member')).toBeNull();
      expect(within(card).getByRole('link', { name: 'HeroDrop.gold.page.join' })).toBeVisible();
    });
  });

  describe('for a Gold member', () => {
    it('shows "You\'re a Gold member" in place of the join button', async () => {
      const { container } = await renderPage(gold(), signedIn({ metadata: { gold: true } }));
      const card = goldCard(container);
      expect(within(card).getByText('HeroDrop.gold.page.member')).toBeInTheDocument();
      expect(within(card).queryByRole('link', { name: 'HeroDrop.gold.page.join' })).toBeNull();
      expect(within(card).queryByText('HeroDrop.gold.page.notOpen')).toBeNull();
    });

    it('fills their email in on the Manage membership button', async () => {
      const { container } = await renderPage(gold(), signedIn({ metadata: { gold: true } }));
      const link = within(goldCard(container)).getByRole('link', {
        name: 'HeroDrop.premium.manageMembership',
      });
      const url = new URL(link.getAttribute('href'));
      expect(url.origin + url.pathname).toBe(MANAGE);
      expect(url.searchParams.get('prefilled_email')).toBe(USER_EMAIL);
    });

    it('is not shown as a Premium member because of Gold', async () => {
      await renderPage(gold(), signedIn({ metadata: { gold: true } }));
      expect(screen.queryByText('HeroDrop.premium.panel.member')).toBeNull();
    });
  });

  describe('while the Stripe links are empty', () => {
    it('hides the join button and the manage link, and says joining is not open yet', async () => {
      const { container } = await renderPage(gold({ joinUrl: '', manageUrl: '' }));
      const card = goldCard(container);
      expect(within(card).queryByRole('link')).toBeNull();
      expect(within(card).getByText('HeroDrop.gold.page.notOpen')).toBeInTheDocument();
      expect(within(card).queryByText('HeroDrop.gold.page.note.cancel')).toBeNull();
      expect(within(card).queryByText('HeroDrop.gold.page.note.cancelOnline')).toBeNull();
      expect(within(card).queryByText('HeroDrop.premium.page.cancelOnline')).toBeNull();
    });

    it('hides the same for a signed-in user', async () => {
      const { container } = await renderPage(
        gold({ joinUrl: '', manageUrl: '' }),
        signedIn({ metadata: {} })
      );
      const card = goldCard(container);
      expect(within(card).queryByRole('link')).toBeNull();
      expect(within(card).getByText('HeroDrop.gold.page.notOpen')).toBeInTheDocument();
    });

    it('hides only the button whose link is empty', async () => {
      const { container } = await renderPage(gold({ joinUrl: '' }));
      const card = goldCard(container);
      expect(
        within(card).queryByRole('link', { name: 'HeroDrop.gold.page.joinSignedOut' })
      ).toBeNull();
      expect(
        within(card).getByRole('link', { name: 'HeroDrop.premium.manageMembership' })
      ).toBeVisible();
    });
  });

  describe('Manage membership on the Gold card', () => {
    it('keeps the email line for a Gold member while the manage link is empty', async () => {
      const { container } = await renderPage(
        gold({ manageUrl: '' }),
        signedIn({ metadata: { gold: true } })
      );
      const card = goldCard(container);
      expect(within(card).getByText('HeroDrop.premium.cancelByEmail')).toBeInTheDocument();
      expect(
        within(card).queryByRole('link', { name: 'HeroDrop.premium.manageMembership' })
      ).toBeNull();
    });

    it('says "Cancel anytime online" under the join button while the manage link is set', async () => {
      const { container } = await renderPage(gold(), signedIn({ metadata: {} }));
      expect(
        within(goldCard(container)).getByText('HeroDrop.premium.page.cancelOnline')
      ).toBeVisible();
    });

    it('says it under the create account button too', async () => {
      const { container } = await renderPage(gold());
      expect(
        within(goldCard(container)).getByText('HeroDrop.premium.page.cancelOnline')
      ).toBeVisible();
    });

    it('leaves it out without a manage link, and for a member', async () => {
      const noLink = await renderPage(gold({ manageUrl: '' }), signedIn({ metadata: {} }));
      expect(
        within(goldCard(noLink.container)).queryByText('HeroDrop.premium.page.cancelOnline')
      ).toBeNull();
      // Without the manage link the owner marks accounts by hand, so "within 24 hours" stays
      expect(
        within(goldCard(noLink.container)).getByText('HeroDrop.gold.page.note.start')
      ).toBeInTheDocument();
      noLink.unmount();

      const member = await renderPage(gold(), signedIn({ metadata: { gold: true } }));
      expect(
        within(goldCard(member.container)).queryByText('HeroDrop.premium.page.cancelOnline')
      ).toBeNull();
    });
  });

  describe('while buying is closed (LAUNCH_MODE)', () => {
    const launch = (mode, buyingOpens = '2027-01-20') => ({
      capeswapLaunchMode: { launch: { mode, buyingOpens } },
    });
    const opensMessages = {
      ...messages,
      'HeroDrop.gold.page.opensWithBuying': 'Joining Gold opens {date}, when buying opens.',
      'HeroDrop.gold.page.opensWithBuyingNoDate': 'Joining Gold opens when buying opens.',
    };
    const renderClosed = async (initialState, goldConfig = gold()) => {
      let result;
      await act(async () => {
        result = render(
          <PremiumPageComponent premiumConfig={premium()} goldConfig={goldConfig} />,
          { initialState, messages: opensMessages }
        );
      });
      return result;
    };

    it('hides the join button and says joining opens the day buying opens', async () => {
      const { container } = await renderClosed({
        ...signedIn({ metadata: {} }),
        ...launch('sellers_only'),
      });
      const card = goldCard(container);
      expect(within(card).queryByRole('link', { name: 'HeroDrop.gold.page.join' })).toBeNull();
      expect(card.querySelector(`a[href^="${JOIN}"]`)).toBeNull();
      expect(
        within(card).getByText('Joining Gold opens January 20, when buying opens.')
      ).toBeInTheDocument();
      expect(within(card).queryByText('HeroDrop.gold.page.notOpen')).toBeNull();
      expect(within(card).queryByText('HeroDrop.premium.page.cancelOnline')).toBeNull();
    });

    it('hides the create account button too', async () => {
      const { container } = await renderClosed(launch('sellers_only'));
      const card = goldCard(container);
      expect(
        within(card).queryByRole('link', { name: 'HeroDrop.gold.page.joinSignedOut' })
      ).toBeNull();
      expect(
        within(card).getByText('Joining Gold opens January 20, when buying opens.')
      ).toBeInTheDocument();
    });

    it('leaves the day out when it is not known', async () => {
      const { container } = await renderClosed(launch('sellers_only', null));
      expect(
        within(goldCard(container)).getByText('Joining Gold opens when buying opens.')
      ).toBeInTheDocument();
    });

    it('still tells a Gold member they are a member, and offers Manage membership', async () => {
      const { container } = await renderClosed({
        ...signedIn({ metadata: { gold: true } }),
        ...launch('sellers_only'),
      });
      const card = goldCard(container);
      expect(within(card).getByText('HeroDrop.gold.page.member')).toBeInTheDocument();
      expect(within(card).queryByText(/Joining Gold opens/)).toBeNull();
      expect(
        within(card).getByRole('link', { name: 'HeroDrop.premium.manageMembership' })
      ).toBeVisible();
    });

    it('shows the join button again once buying is open', async () => {
      const { container } = await renderClosed({
        ...signedIn({ metadata: {} }),
        ...launch('open'),
      });
      const card = goldCard(container);
      const button = within(card).getByRole('link', { name: 'HeroDrop.gold.page.join' });
      expect(button.getAttribute('href').startsWith(JOIN)).toBe(true);
      expect(within(card).queryByText(/Joining Gold opens/)).toBeNull();
    });

    it('keeps "not open yet" once buying is open and the join link is empty', async () => {
      const { container } = await renderClosed(launch('open'), gold({ joinUrl: '' }));
      const card = goldCard(container);
      expect(within(card).getByText('HeroDrop.gold.page.notOpen')).toBeInTheDocument();
      expect(within(card).queryByText(/Joining Gold opens/)).toBeNull();
    });
  });

  describe('the small print', () => {
    it('says nothing about Rewards while Rewards is switched off', async () => {
      const { container } = await renderPage(gold());
      const card = goldCard(container);
      expect(within(card).queryByText('HeroDrop.gold.page.note.rewards')).toBeNull();
      // User friction Q6: the note names every kind of discount
      expect(within(card).getByText('HeroDrop.gold.page.note.oneDiscountAny')).toBeInTheDocument();
      expect(within(card).getByText('HeroDrop.gold.page.note.sellerFee')).toBeInTheDocument();
      // With the manage link set, the webhook marks the account: minutes, not "24 hours"
      expect(within(card).getByText('HeroDrop.gold.page.note.startSoon')).toBeInTheDocument();
      expect(within(card).queryByText('HeroDrop.gold.page.note.start')).toBeNull();
      // It names the "Manage membership" button; the older note named the old link
      expect(within(card).getByText('HeroDrop.gold.page.note.cancelOnline')).toBeInTheDocument();
      expect(within(card).queryByText('HeroDrop.gold.page.note.cancel')).toBeNull();
    });

    it('says Gold members earn no Rewards once Rewards is switched on', async () => {
      const { container } = await renderPage(gold(), {
        capeswapNew12: { switches: { rewards: true } },
      });
      expect(
        within(goldCard(container)).getByText('HeroDrop.gold.page.note.rewards')
      ).toBeInTheDocument();
    });
  });

  describe('the switch for buttons that lead to a payment', () => {
    it('hides the Gold join button too', async () => {
      const { container } = await renderPage(
        gold(),
        signedIn({ metadata: {} }),
        premium({ showJoinButtons: false })
      );
      const card = goldCard(container);
      expect(within(card).queryByRole('link', { name: 'HeroDrop.gold.page.join' })).toBeNull();
      expect(within(card).queryByText('HeroDrop.gold.page.notOpen')).toBeNull();
    });
  });

  describe('while Gold is switched off', () => {
    it('shows no Gold card and keeps the page as it was', async () => {
      const { container } = await renderPage(gold({ goldOn: false }));
      expect(goldCard(container)).toBeNull();
      expect(container.textContent).not.toMatch(/HeroDrop\.gold\./);
      expect(screen.getByText('HeroDrop.premium.page.intro')).toBeInTheDocument();
      const titles = [...container.querySelectorAll('h2')].map(h => h.textContent);
      expect(titles).toEqual([
        'HeroDrop.premium.page.pricesTitle',
        'HeroDrop.premium.page.perksTitle',
        'HeroDrop.premium.page.termsTitle',
      ]);
    });

    it('shows no Gold card to a user marked as Gold either', async () => {
      const { container } = await renderPage(
        gold({ goldOn: false }),
        signedIn({ metadata: { gold: true } })
      );
      expect(goldCard(container)).toBeNull();
      expect(container.textContent).not.toMatch(/HeroDrop\.gold\./);
    });
  });

  // The server does not look up who is signed in: it draws every visitor as signed out. The
  // browser knows before the page wakes up, so its first drawing must not depend on the visitor.
  describe('on the server', () => {
    const signedOut = { auth: { isAuthenticated: false }, user: { currentUser: null } };
    const pageFor = state => (
      <TestProvider initialState={state} messages={messages}>
        <PremiumPageComponent premiumConfig={premium()} goldConfig={gold()} />
      </TestProvider>
    );
    const serverHtml = state => ReactDOMServer.renderToString(pageFor(state));

    // What the server sends (drawn signed out), woken up by a browser that knows the visitor
    const wakeUpAs = async state => {
      const container = document.createElement('div');
      container.innerHTML = serverHtml(signedOut);
      document.body.appendChild(container);
      const recoverableErrors = [];
      let root;
      await act(async () => {
        root = hydrateRoot(container, pageFor(state), {
          onRecoverableError: e => recoverableErrors.push(e),
        });
      });
      const cleanUp = () => {
        act(() => root.unmount());
        container.remove();
      };
      return { card: goldCard(container), recoverableErrors, cleanUp };
    };

    it("keeps the button's place empty for every visitor until the page runs in the browser", () => {
      [signedOut, signedIn({ metadata: {} }), signedIn({ metadata: { gold: true } })].forEach(
        state => {
          const html = serverHtml(state);
          expect(html).toContain('id="gold"');
          expect(html).not.toContain('HeroDrop.gold.page.member');
          expect(html).not.toContain('HeroDrop.gold.page.join"');
          expect(html).not.toContain('HeroDrop.gold.page.joinSignedOut');
          expect(html).not.toContain(JOIN);
        }
      );
    });

    it('wakes up in a signed-in browser without React redrawing it', async () => {
      const { card, recoverableErrors, cleanUp } = await wakeUpAs(signedIn({ metadata: {} }));
      expect(recoverableErrors).toEqual([]);
      const button = within(card).getByRole('link', { name: 'HeroDrop.gold.page.join' });
      expect(button.getAttribute('href').startsWith(JOIN)).toBe(true);
      cleanUp();
    });

    it("wakes up in a Gold member's browser without React redrawing it", async () => {
      const { card, recoverableErrors, cleanUp } = await wakeUpAs(
        signedIn({ metadata: { gold: true } })
      );
      expect(recoverableErrors).toEqual([]);
      expect(within(card).getByText('HeroDrop.gold.page.member')).toBeInTheDocument();
      cleanUp();
    });

    it('wakes up in a signed-out browser with the create account button', async () => {
      const { card, recoverableErrors, cleanUp } = await wakeUpAs(signedOut);
      expect(recoverableErrors).toEqual([]);
      const button = within(card).getByRole('link', { name: 'HeroDrop.gold.page.joinSignedOut' });
      expect(button).toHaveAttribute('href', '/signup');
      cleanUp();
    });
  });
});
