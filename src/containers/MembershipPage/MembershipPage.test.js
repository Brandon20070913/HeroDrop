/**
 * CapeSwap Premium and Gold: Account settings > Membership (/account/membership).
 */
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  TestProvider,
  testingLibrary,
} from '../../util/testHelpers';
import en from '../../translations/en.json';

import { MembershipPageComponent } from './MembershipPage';

// Premium and Gold are switched on for these tests, whichever way the real switches stand, so
// the side navigation shows the Membership tab. Each test passes its own settings to the page.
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

const { screen, within, act, waitFor } = testingLibrary;
const BANNED = /authentic|verified|official|licensed|guaranteed/i;

const MANAGE = 'https://billing.stripe.com/p/login/test_manage';

const premium = overrides => ({
  premiumOn: true,
  monthlyJoinUrl: 'https://buy.stripe.com/test_monthly',
  yearlyJoinUrl: 'https://buy.stripe.com/test_yearly',
  manageUrl: MANAGE,
  monthlyPriceUsd: 10,
  yearlyPriceUsd: 100,
  showJoinButtons: true,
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
  joinUrl: 'https://buy.stripe.com/test_gold',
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

const signedIn = metadata => ({
  auth: { isAuthenticated: true },
  user: {
    currentUser: createCurrentUser(USER_ID, {
      email: USER_EMAIL,
      profile: {
        firstName: 'Fan',
        lastName: 'Example',
        displayName: 'Fan E',
        abbreviatedName: 'FE',
        metadata,
      },
    }),
  },
});
const signedOut = { auth: { isAuthenticated: false }, user: { currentUser: null } };

const page = (props, url) => (
  <MemoryRouter initialEntries={[url || '/account/membership']}>
    <MembershipPageComponent premiumConfig={premium()} goldConfig={gold()} {...props} />
  </MemoryRouter>
);

// The header loads parts of itself a moment later, so each render waits for that
const renderPage = async ({ props = {}, url, initialState, messages } = {}) => {
  let result;
  await act(async () => {
    result = render(page(props, url), { initialState, messages });
  });
  return result;
};

const manageButtons = () =>
  screen.queryAllByRole('link', { name: 'HeroDrop.premium.manageMembership' });

afterEach(() => {
  delete window.fetch;
});

describe('MembershipPage', () => {
  it('has the title and the Membership tab in the account side navigation', async () => {
    await renderPage({ initialState: signedIn({}) });

    expect(screen.getByRole('heading', { level: 1, name: 'MembershipPage.title' })).toBeVisible();
    const tabs = screen.getAllByRole('link', {
      name: 'LayoutWrapperAccountSettingsSideNav.membershipTabTitle',
    });
    expect(tabs.length).toBeGreaterThan(0);
    tabs.forEach(tab => expect(tab).toHaveAttribute('href', '/account/membership'));
  });

  describe('for a Premium member', () => {
    it('says so, and offers Manage membership with their email filled in', async () => {
      await renderPage({ initialState: signedIn({ premium: true }) });

      expect(screen.getByText('HeroDrop.premium.panel.member')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.gold.page.member')).toBeNull();
      expect(screen.queryByText('MembershipPage.noMembership')).toBeNull();
      expect(screen.queryByText('MembershipPage.seePlans')).toBeNull();

      const [button] = manageButtons();
      const url = new URL(button.getAttribute('href'));
      expect(url.origin + url.pathname).toBe(MANAGE);
      expect(url.searchParams.get('prefilled_email')).toBe(USER_EMAIL);
      expect(button).toHaveAttribute('target', '_blank');
      expect(screen.getByText('HeroDrop.premium.manageByEmail')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.premium.cancelByEmail')).toBeNull();
    });

    it('asks the server for the renewal date and the charges', async () => {
      window.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, found: false, memberships: [], charges: [] }),
      }));
      await renderPage({
        initialState: {
          ...signedIn({ premium: true }),
          capeswapNew12: { switches: { membershipBilling: true } },
        },
      });

      await waitFor(() =>
        expect(
          window.fetch.mock.calls.some(call =>
            `${call[0]}`.includes('/api/capeswap/membership-billing')
          )
        ).toBe(true)
      );
      // A member Stripe has nothing for yet still sees the billing box
      expect(await screen.findByText('HeroDrop.new12.billing.title')).toBeInTheDocument();
    });
  });

  describe('for a Gold member', () => {
    it("says so with Gold's own line", async () => {
      await renderPage({ initialState: signedIn({ gold: true }) });

      expect(screen.getByText('HeroDrop.gold.page.member')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.premium.panel.member')).toBeNull();
      expect(screen.queryByText('MembershipPage.noMembership')).toBeNull();
      expect(manageButtons()).toHaveLength(1);
    });

    it('shows both lines for a member of both', async () => {
      await renderPage({ initialState: signedIn({ premium: true, gold: true }) });

      expect(screen.getByText('HeroDrop.premium.panel.member')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.gold.page.member')).toBeInTheDocument();
    });

    it('is not a Gold member while Gold is switched off', async () => {
      await renderPage({
        props: { goldConfig: gold({ goldOn: false }) },
        initialState: signedIn({ gold: true }),
      });

      expect(screen.queryByText('HeroDrop.gold.page.member')).toBeNull();
      expect(screen.getByText('MembershipPage.noMembership')).toBeInTheDocument();
    });
  });

  describe('for someone without a membership', () => {
    it('says so and links to the plans', async () => {
      await renderPage({ initialState: signedIn({}) });

      expect(screen.getByText('MembershipPage.noMembership')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'MembershipPage.seePlans' })).toHaveAttribute(
        'href',
        '/premium'
      );
      expect(screen.queryByText('HeroDrop.premium.panel.member')).toBeNull();
      // Manage membership stays, for the invoices of a membership that just ended
      expect(manageButtons()).toHaveLength(1);
    });

    it('does not take the word of anything a user can write themselves', async () => {
      const state = signedIn({});
      state.user.currentUser.attributes.profile.publicData = { premium: true, gold: true };
      state.user.currentUser.attributes.profile.protectedData = { premium: true, gold: true };
      await renderPage({ initialState: state });

      expect(screen.getByText('MembershipPage.noMembership')).toBeInTheDocument();
    });
  });

  describe('right after joining (?joined=...)', () => {
    ['premium-monthly', 'premium-yearly', 'gold'].forEach(value => {
      it(`thanks them for ?joined=${value}`, async () => {
        await renderPage({
          url: `/account/membership?joined=${value}`,
          initialState: signedIn({}),
        });

        expect(screen.getByRole('status')).toHaveTextContent('MembershipPage.joinedNote');
      });
    });

    it('leaves out "no membership" and the link to the plans while it may be on its way', async () => {
      await renderPage({ url: '/account/membership?joined=gold', initialState: signedIn({}) });

      expect(screen.getByText('MembershipPage.joinedNote')).toBeInTheDocument();
      expect(screen.queryByText('MembershipPage.noMembership')).toBeNull();
      expect(screen.queryByRole('link', { name: 'MembershipPage.seePlans' })).toBeNull();
    });

    it('shows the note and the member line together once the membership is there', async () => {
      await renderPage({
        url: '/account/membership?joined=premium-yearly',
        initialState: signedIn({ premium: true }),
      });

      expect(screen.getByText('MembershipPage.joinedNote')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.premium.panel.member')).toBeInTheDocument();
    });

    it('says nothing for any other value', async () => {
      await renderPage({ url: '/account/membership?joined=other', initialState: signedIn({}) });

      expect(screen.queryByText('MembershipPage.joinedNote')).toBeNull();
      expect(screen.getByText('MembershipPage.noMembership')).toBeInTheDocument();
    });
  });

  describe('without a manage link', () => {
    it('says who to email, as before', async () => {
      await renderPage({
        props: { premiumConfig: premium({ manageUrl: '' }), goldConfig: gold({ manageUrl: '' }) },
        initialState: signedIn({ premium: true }),
      });

      expect(manageButtons()).toHaveLength(0);
      expect(screen.queryByText('HeroDrop.premium.manageByEmail')).toBeNull();
      expect(screen.getByText('HeroDrop.premium.cancelByEmail')).toBeInTheDocument();
    });
  });

  it('is "not found" while Premium and Gold are both switched off', async () => {
    await renderPage({
      props: { premiumConfig: premium({ premiumOn: false }), goldConfig: gold({ goldOn: false }) },
      initialState: signedIn({ premium: true }),
    });

    expect(screen.queryByText('MembershipPage.title')).toBeNull();
    expect(screen.getByText('NotFoundPage.heading')).toBeInTheDocument();
  });

  it('uses plain words', () => {
    Object.keys(en)
      .filter(key => key.startsWith('MembershipPage.'))
      .concat([
        'HeroDrop.premium.manageMembership',
        'HeroDrop.premium.manageByEmail',
        'LayoutWrapperAccountSettingsSideNav.membershipTabTitle',
      ])
      .forEach(key => {
        expect([key, typeof en[key]]).toEqual([key, 'string']);
        expect(en[key]).not.toMatch(BANNED);
      });
  });

  it('is at /account/membership, for signed-in members only, as an account settings page', () => {
    const routeConfiguration = require('../../routing/routeConfiguration');
    const route = getRouteConfiguration().find(r => r.name === 'MembershipPage');
    expect(route.path).toBe('/account/membership');
    expect(route.auth).toBe(true);
    expect(route.authPage).toBe('LoginPage');
    expect(routeConfiguration.ACCOUNT_SETTINGS_PAGES).toContain('MembershipPage');
  });

  // The server draws pages signed out. The browser's first drawing must match it, or React
  // redraws the whole page.
  describe('on the server', () => {
    const pageFor = (state, url) => (
      <TestProvider initialState={state} routeConfiguration={getRouteConfiguration()}>
        {page({}, url)}
      </TestProvider>
    );
    const serverHtml = (state, url) => {
      const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const html = ReactDOMServer.renderToString(pageFor(state, url));
      spy.mockRestore();
      return html;
    };

    it("draws the same page for every visitor, with nobody's email in it", () => {
      const html = serverHtml(signedOut);
      expect(serverHtml(signedIn({}))).toBe(html);
      expect(serverHtml(signedIn({ premium: true, gold: true }))).toBe(html);
      expect(html).not.toContain(USER_EMAIL);
      expect(html).not.toContain(encodeURIComponent(USER_EMAIL));
      expect(html).not.toContain('HeroDrop.premium.panel.member');
      expect(html).not.toContain('MembershipPage.noMembership');
      expect(html).toContain('MembershipPage.title');
    });

    it('draws the thank-you note on the server too, from the address', () => {
      expect(serverHtml(signedOut, '/account/membership?joined=gold')).toContain(
        'MembershipPage.joinedNote'
      );
    });

    it("wakes up in a member's browser without React redrawing it", async () => {
      const state = signedIn({ premium: true });
      const url = '/account/membership?joined=premium-monthly';
      const container = document.createElement('div');
      container.innerHTML = serverHtml(signedOut, url);
      document.body.appendChild(container);
      const recoverableErrors = [];
      let root;
      await act(async () => {
        root = hydrateRoot(container, pageFor(state, url), {
          onRecoverableError: e => recoverableErrors.push(e),
        });
      });

      expect(recoverableErrors).toEqual([]);
      expect(within(container).getByText('HeroDrop.premium.panel.member')).toBeInTheDocument();
      const button = within(container).getAllByRole('link', {
        name: 'HeroDrop.premium.manageMembership',
      })[0];
      expect(new URL(button.getAttribute('href')).searchParams.get('prefilled_email')).toBe(
        USER_EMAIL
      );
      act(() => root.unmount());
      container.remove();
    });
  });
});
