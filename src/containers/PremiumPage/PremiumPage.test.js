import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  TestProvider,
  testingLibrary,
} from '../../util/testHelpers';

import { PremiumPageComponent } from './PremiumPage';
import { PremiumWelcomePageComponent } from './PremiumWelcomePage';

// Premium is switched on for these tests, whichever way the real switch stands, so the two
// Premium addresses exist. Each test passes its own settings to the page.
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

// HeroDrop Gold is switched off for these tests, whichever way the real switch stands. The
// Gold card has its own tests in PremiumPage.gold.test.js.
jest.mock('../../config/configHeroDropGold', () => ({ goldOn: false }));

const { screen, within, act } = testingLibrary;

const MONTHLY = 'https://buy.stripe.com/test_monthly';
const YEARLY = 'https://buy.stripe.com/test_yearly';
const MANAGE = 'https://billing.stripe.com/p/login/test_manage';

const settings = overrides => ({
  premiumOn: true,
  monthlyJoinUrl: MONTHLY,
  yearlyJoinUrl: YEARLY,
  manageUrl: MANAGE,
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

// The header loads parts of itself a moment later, so each render waits for that.
const renderPage = async (premiumConfig, initialState) => {
  let result;
  await act(async () => {
    result = render(<PremiumPageComponent premiumConfig={premiumConfig} />, { initialState });
  });
  return result;
};

const renderWelcome = async (premiumConfig, initialState) => {
  let result;
  await act(async () => {
    result = render(<PremiumWelcomePageComponent premiumConfig={premiumConfig} />, {
      initialState,
    });
  });
  return result;
};

const getPlans = () => {
  const list = screen
    .getByRole('heading', { level: 3, name: 'HeroDrop.premium.page.plan.monthly.name' })
    .closest('ul');
  return within(list).getAllByRole('listitem');
};

const linkTo = href =>
  screen.queryAllByRole('link').filter(link => (link.getAttribute('href') || '').startsWith(href));

// In tests every text is shown as its own key
describe('PremiumPage', () => {
  describe('for every visitor', () => {
    it('has the title, two price cards with their renewal terms, the perks and the notes', async () => {
      await renderPage(settings());

      expect(
        screen.getByRole('heading', { level: 1, name: 'HeroDrop.premium.page.title' })
      ).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.premium.page.intro')).toBeInTheDocument();

      const [monthly, yearly] = getPlans();
      expect(within(monthly).getByText('$10')).toBeInTheDocument();
      expect(within(monthly).getByText('HeroDrop.premium.page.plan.monthly.per')).toBeVisible();
      expect(within(monthly).getByText('HeroDrop.premium.page.plan.monthly.terms')).toBeVisible();
      expect(within(yearly).getByText('$100')).toBeInTheDocument();
      expect(within(yearly).getByText('HeroDrop.premium.page.plan.yearly.per')).toBeVisible();
      expect(within(yearly).getByText('HeroDrop.premium.page.plan.yearly.terms')).toBeVisible();

      // "2 months free" only on the yearly card
      expect(within(yearly).getByText('HeroDrop.premium.page.monthsFree')).toBeInTheDocument();
      expect(within(monthly).queryByText('HeroDrop.premium.page.monthsFree')).toBeNull();

      ['badge', 'featured'].forEach(perk => {
        expect(
          screen.getByRole('heading', { level: 3, name: `HeroDrop.premium.perk.${perk}.title` })
        ).toBeInTheDocument();
        expect(screen.getByText(`HeroDrop.premium.page.perk.${perk}.text`)).toBeInTheDocument();
      });
      // User friction Q8: the members' email isn't sent yet, so it isn't named
      expect(screen.queryByText('HeroDrop.premium.page.perk.firstLook.text')).toBeNull();

      ['price', 'renewal', 'cancelOnline', 'payment', 'badgeSoon'].forEach(term => {
        expect(screen.getByText(`HeroDrop.premium.page.terms.${term}`)).toBeInTheDocument();
      });
      // The older sentence named the "Manage or cancel membership" link, which is gone
      expect(screen.queryByText('HeroDrop.premium.page.terms.cancel')).toBeNull();
      // With the manage link set, the webhook marks the account: minutes, not "24 hours"
      expect(screen.queryByText('HeroDrop.premium.page.terms.badge')).toBeNull();
    });

    it('says nothing about rewards while the Rewards switch is off', async () => {
      const { container } = await renderPage(settings({ rewardsOn: false }));

      expect(container.textContent).not.toMatch(/rewards/i);
    });

    it('only the new 12 Rewards switch turns the rewards wording on', async () => {
      // A settings file that still says rewardsOn: true changes nothing while the switch is off
      const { container } = await renderPage(settings({ rewardsOn: true }), {
        capeswapNew12: { switches: { rewards: false } },
      });

      expect(container.textContent).not.toMatch(/rewards/i);
    });

    it('names the first-look email once its switch is on', async () => {
      await renderPage(settings({ firstLookEmailOn: true }));

      expect(screen.getByText('HeroDrop.premium.page.perk.firstLook.text')).toBeInTheDocument();
    });

    it('names the rewards perk once the Rewards switch is on', async () => {
      await renderPage(settings(), { capeswapNew12: { switches: { rewards: true } } });

      expect(screen.getByText('HeroDrop.premium.page.perk.rewards.text')).toBeInTheDocument();
    });

    it('leaves the "months free" tag out when the yearly price is not a saving', async () => {
      await renderPage(settings({ yearlyPriceUsd: 120 }));

      expect(screen.queryByText('HeroDrop.premium.page.monthsFree')).toBeNull();
    });

    it('fills the real prices into the sentences', async () => {
      const messages = {
        'HeroDrop.premium.page.intro': 'Intro: {monthly} a month or {yearly} a year.',
        'HeroDrop.premium.page.monthsFree': '{count} months free',
      };
      let result;
      await act(async () => {
        result = render(<PremiumPageComponent premiumConfig={settings()} />, { messages });
      });

      expect(screen.getByText('Intro: $10 a month or $100 a year.')).toBeInTheDocument();
      expect(screen.getByText('2 months free')).toBeInTheDocument();
      expect(result.container.textContent).not.toMatch(/\{monthly\}|\{yearly\}/);
    });

    it('is not there at all while Premium is switched off', async () => {
      await renderPage(settings({ premiumOn: false }));

      expect(screen.queryByText('HeroDrop.premium.page.title')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.page.plansTitle')).toBeNull();
      expect(linkTo('https://buy.stripe.com')).toHaveLength(0);
      expect(screen.getByText('NotFoundPage.heading')).toBeInTheDocument();
    });
  });

  describe('for a visitor who is not signed in', () => {
    it('asks them to create an account first, and never links to Stripe', async () => {
      await renderPage(settings());

      const [monthly, yearly] = getPlans();
      [monthly, yearly].forEach(plan => {
        const button = within(plan).getByRole('link', {
          name: 'HeroDrop.premium.panel.joinSignedOut',
        });
        expect(button).toHaveAttribute('href', '/signup');
      });
      expect(linkTo('https://buy.stripe.com')).toHaveLength(0);
      expect(
        screen.getByRole('link', { name: 'HeroDrop.premium.page.signInLink' })
      ).toHaveAttribute('href', '/login');
    });

    it("shows the Manage membership button without anybody's email in it", async () => {
      await renderPage(settings());

      const manage = screen.getByRole('link', { name: 'HeroDrop.premium.manageMembership' });
      expect(manage.getAttribute('href')).toBe(MANAGE);
      expect(screen.queryByText('HeroDrop.premium.page.manage')).toBeNull();
    });
  });

  describe('for a signed-in user who is not a member', () => {
    it('links each join button to its Stripe link with the user ID and the locked email', async () => {
      await renderPage(settings(), signedIn());

      const [monthly, yearly] = getPlans();
      const monthlyLink = within(monthly).getByRole('link', {
        name: 'HeroDrop.premium.page.plan.monthly.join',
      });
      const yearlyLink = within(yearly).getByRole('link', {
        name: 'HeroDrop.premium.page.plan.yearly.join',
      });

      const monthlyUrl = new URL(monthlyLink.getAttribute('href'));
      expect(monthlyUrl.origin + monthlyUrl.pathname).toBe(MONTHLY);
      expect(monthlyUrl.searchParams.get('client_reference_id')).toBe(USER_ID);
      expect(monthlyUrl.searchParams.get('locked_prefilled_email')).toBe(USER_EMAIL);
      expect(monthlyUrl.searchParams.get('prefilled_email')).toBeNull();

      const yearlyUrl = new URL(yearlyLink.getAttribute('href'));
      expect(yearlyUrl.origin + yearlyUrl.pathname).toBe(YEARLY);
      expect(yearlyUrl.searchParams.get('client_reference_id')).toBe(USER_ID);
      expect(yearlyUrl.searchParams.get('locked_prefilled_email')).toBe(USER_EMAIL);

      // Stripe's page opens in the same tab, so Stripe can send the member back afterwards
      expect(monthlyLink).not.toHaveAttribute('target');
      expect(screen.queryByText('HeroDrop.premium.panel.joinSignedOut')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.page.signInLink')).toBeNull();
    });

    it('lets the buyer change the email on Stripe when the lock is switched off', async () => {
      await renderPage(settings({ lockEmailAtStripe: false }), signedIn());

      const link = screen.getByRole('link', { name: 'HeroDrop.premium.page.plan.monthly.join' });
      const url = new URL(link.getAttribute('href'));
      expect(url.searchParams.get('prefilled_email')).toBe(USER_EMAIL);
      expect(url.searchParams.get('locked_prefilled_email')).toBeNull();
    });

    it('hides a join button whose link is empty', async () => {
      await renderPage(settings({ yearlyJoinUrl: '' }), signedIn());

      const [monthly, yearly] = getPlans();
      expect(within(monthly).getAllByRole('link')).toHaveLength(1);
      expect(within(yearly).queryByRole('link')).toBeNull();
      // The yearly price and its renewal terms are still shown
      expect(within(yearly).getByText('$100')).toBeInTheDocument();
    });

    it('says joining is not open while both links are empty', async () => {
      await renderPage(settings({ monthlyJoinUrl: '', yearlyJoinUrl: '' }), signedIn());

      expect(linkTo('https://buy.stripe.com')).toHaveLength(0);
      expect(screen.getByText('HeroDrop.premium.page.notOpen')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.premium.page.pricesTitle')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.premium.page.plansTitle')).toBeNull();
    });

    it('hides every join button with the one switch, and keeps the rest of the page', async () => {
      await renderPage(settings({ showJoinButtons: false }), signedIn());

      expect(linkTo('https://buy.stripe.com')).toHaveLength(0);
      expect(screen.queryByText('HeroDrop.premium.page.plan.monthly.join')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.page.notOpen')).toBeNull();
      expect(screen.getByText('HeroDrop.premium.page.perksTitle')).toBeInTheDocument();
      expect(screen.getByText('$10')).toBeInTheDocument();
    });

    it('never links to an address that is not a web address', async () => {
      await renderPage(
        settings({ monthlyJoinUrl: 'javascript:alert(1)', yearlyJoinUrl: 'not a link' }),
        signedIn()
      );

      const [monthly, yearly] = getPlans();
      expect(within(monthly).queryByRole('link')).toBeNull();
      expect(within(yearly).queryByRole('link')).toBeNull();
    });

    it('puts the email into the Manage membership button', async () => {
      await renderPage(settings(), signedIn());
      const manage = screen.getByRole('link', { name: 'HeroDrop.premium.manageMembership' });
      const url = new URL(manage.getAttribute('href'));
      expect(url.origin + url.pathname).toBe(MANAGE);
      expect(url.searchParams.get('prefilled_email')).toBe(USER_EMAIL);
      expect(manage).toHaveAttribute('target', '_blank');
    });

    it('hides the manage link and the sentence about it when that link is empty', async () => {
      await renderPage(settings({ manageUrl: '' }), signedIn());

      expect(screen.queryByText('HeroDrop.premium.page.manage')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.manageMembership')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.page.manageNote')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.page.terms.cancel')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.page.terms.cancelOnline')).toBeNull();
      // Without the manage link the owner marks accounts by hand, so "within 24 hours" stays
      expect(screen.getByText('HeroDrop.premium.page.terms.badge')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.premium.page.terms.badgeSoon')).toBeNull();
    });
  });

  describe('for a member', () => {
    it('says so, offers the manage link, and shows no join button', async () => {
      await renderPage(settings(), signedIn({ metadata: { premium: true } }));

      expect(screen.getByText('HeroDrop.premium.panel.member')).toBeInTheDocument();
      expect(linkTo('https://buy.stripe.com')).toHaveLength(0);
      expect(screen.queryByText('HeroDrop.premium.page.plan.monthly.join')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.page.payNote')).toBeNull();
      expect(screen.getByText('HeroDrop.premium.page.pricesTitle')).toBeInTheDocument();
      expect(linkTo(MANAGE).length).toBeGreaterThan(0);
    });

    it('does not take the word of anything a user can write themselves', async () => {
      await renderPage(
        settings(),
        signedIn({
          publicData: { premium: true },
          protectedData: { premium: true },
          privateData: { premium: true },
        })
      );

      expect(screen.queryByText('HeroDrop.premium.panel.member')).toBeNull();
      expect(linkTo('https://buy.stripe.com')).toHaveLength(2);
    });
  });

  describe('Manage membership', () => {
    const memberState = () => signedIn({ metadata: { premium: true } });

    it("is a button in the member's box and under Good to know, with the email line", async () => {
      await renderPage(settings(), memberState());

      const buttons = screen.getAllByRole('link', { name: 'HeroDrop.premium.manageMembership' });
      expect(buttons).toHaveLength(2);
      buttons.forEach(button => {
        const url = new URL(button.getAttribute('href'));
        expect(url.origin + url.pathname).toBe(MANAGE);
        expect(url.searchParams.get('prefilled_email')).toBe(USER_EMAIL);
        expect(button).toHaveAttribute('target', '_blank');
      });
      // The support email stays as a second way, next to each button
      expect(screen.getAllByText('HeroDrop.premium.manageByEmail')).toHaveLength(2);
      expect(screen.queryByText('HeroDrop.premium.cancelByEmail')).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.page.manage')).toBeNull();
      // "Opens Stripe's page for your membership." stays under Good to know
      expect(screen.getByText('HeroDrop.premium.page.manageNote')).toBeInTheDocument();
    });

    it('says to email support in the words of the site, with a ready email link', async () => {
      const messages = {
        'HeroDrop.premium.manageByEmail': 'You can also email {email} to change or cancel.',
      };
      await act(async () => {
        render(<PremiumPageComponent premiumConfig={settings()} />, { messages });
      });

      expect(
        screen.getAllByText(
          (_, element) =>
            element?.tagName === 'P' &&
            element.textContent === 'You can also email support@capeswap.com to change or cancel.'
        ).length
      ).toBeGreaterThan(0);
      screen.getAllByRole('link', { name: 'support@capeswap.com' }).forEach(link => {
        expect(link).toHaveAttribute(
          'href',
          'mailto:support@capeswap.com?subject=Change%20or%20cancel%20my%20membership'
        );
      });
    });

    it('keeps the email line from before while the manage link is empty', async () => {
      await renderPage(settings({ manageUrl: '' }), memberState());

      expect(screen.queryByRole('link', { name: 'HeroDrop.premium.manageMembership' })).toBeNull();
      expect(screen.queryByText('HeroDrop.premium.manageByEmail')).toBeNull();
      expect(screen.getByText('HeroDrop.premium.cancelByEmail')).toBeInTheDocument();
    });

    it('keeps the email line under the plans for everyone else while the link is empty', async () => {
      await renderPage(settings({ manageUrl: '' }), signedIn());

      expect(screen.getByText('HeroDrop.premium.cancelByEmail')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.premium.manageByEmail')).toBeNull();
    });
  });

  describe('"Cancel anytime online" under the join buttons', () => {
    it('shows under each join button while the manage link is set', async () => {
      await renderPage(settings(), signedIn());

      getPlans().forEach(plan => {
        expect(within(plan).getByText('HeroDrop.premium.page.cancelOnline')).toBeVisible();
      });
    });

    it('shows under the create account buttons too', async () => {
      await renderPage(settings());

      getPlans().forEach(plan => {
        expect(within(plan).getByText('HeroDrop.premium.page.cancelOnline')).toBeVisible();
      });
    });

    it('is not there without a manage link', async () => {
      await renderPage(settings({ manageUrl: '' }), signedIn());

      expect(screen.queryByText('HeroDrop.premium.page.cancelOnline')).toBeNull();
      // The renewal line stays
      expect(screen.getByText('HeroDrop.premium.page.plan.monthly.terms')).toBeInTheDocument();
    });

    it('is only next to a join button', async () => {
      await renderPage(settings({ yearlyJoinUrl: '' }), signedIn());
      const [monthly, yearly] = getPlans();
      expect(within(monthly).getByText('HeroDrop.premium.page.cancelOnline')).toBeVisible();
      expect(within(yearly).queryByText('HeroDrop.premium.page.cancelOnline')).toBeNull();
    });

    it('is not shown to a member, who has no join button', async () => {
      await renderPage(settings(), signedIn({ metadata: { premium: true } }));

      expect(screen.queryByText('HeroDrop.premium.page.cancelOnline')).toBeNull();
    });
  });

  describe('when the rewards start', () => {
    const CLOSED = { mode: 'sellers_only', buyingOpens: '2027-01-20' };
    const stateWith = (launch, rewards = true) => ({
      capeswapLaunchMode: { launch },
      capeswapNew12: { switches: { rewards } },
    });
    const messages = {
      'HeroDrop.premium.page.rewardsStart': '{percent}% back starts {date}, when buying opens.',
      'HeroDrop.premium.page.rewardsStartNoDate': '{percent}% back starts when buying opens.',
    };
    const renderWith = async initialState => {
      await act(async () => {
        render(<PremiumPageComponent premiumConfig={settings()} />, { initialState, messages });
      });
    };

    it('says the day under the plans while buying is closed and Rewards is on', async () => {
      await renderWith(stateWith(CLOSED));

      expect(screen.getByText('5% back starts January 20, when buying opens.')).toBeInTheDocument();
    });

    it('leaves the day out when it is not known', async () => {
      await renderWith(stateWith({ mode: 'sellers_only', buyingOpens: null }));

      expect(screen.getByText('5% back starts when buying opens.')).toBeInTheDocument();
    });

    it('says nothing once buying is open', async () => {
      const { container } = await renderPage(
        settings(),
        stateWith({ mode: 'open', buyingOpens: '2027-01-20' })
      );

      expect(container.textContent).not.toMatch(/rewardsStart/);
    });

    it("says nothing without the server's answer (buying counts as open)", async () => {
      const { container } = await renderPage(settings(), {
        capeswapNew12: { switches: { rewards: true } },
      });

      expect(container.textContent).not.toMatch(/rewardsStart/);
    });

    it('says nothing while the Rewards switch is off', async () => {
      const { container } = await renderPage(settings(), stateWith(CLOSED, false));

      expect(container.textContent).not.toMatch(/rewardsStart/);
      expect(container.textContent).not.toMatch(/rewards/i);
    });
  });

  describe('the ways to the page', () => {
    // The footer link and the phone menu link have their own tests, next to those parts
    it('is linked from the profile menu', async () => {
      await renderPage(settings(), signedIn());

      const links = screen.getAllByText('HeroDrop.premium.link').map(text => text.closest('a'));
      expect(links.length).toBeGreaterThan(0);
      links.forEach(link => expect(link).toHaveAttribute('href', '/premium'));
    });
  });

  // The server does not look up who is signed in: it draws every visitor as signed out. The
  // browser knows before the page wakes up, so its first drawing must not depend on the visitor,
  // or React finds a difference and redraws the whole page.
  describe('on the server, where nobody is known yet', () => {
    const signedOut = { auth: { isAuthenticated: false }, user: { currentUser: null } };
    const pageFor = state => (
      <TestProvider initialState={state} routeConfiguration={getRouteConfiguration()}>
        <PremiumPageComponent premiumConfig={settings()} />
      </TestProvider>
    );
    const serverHtml = state => {
      const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const html = ReactDOMServer.renderToString(pageFor(state));
      spy.mockRestore();
      return html;
    };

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
      return { container, recoverableErrors, cleanUp };
    };

    it('draws no Stripe join link, no email and no member line for a signed-in visitor', () => {
      const html = serverHtml(signedIn({ metadata: { premium: true } }));

      expect(html).toContain('HeroDrop.premium.page.title');
      expect(html).not.toContain('buy.stripe.com');
      expect(html).not.toContain(USER_EMAIL);
      expect(html).not.toContain(USER_ID);
      expect(html).not.toContain('HeroDrop.premium.panel.member');
    });

    it('draws the same page for every visitor, with the buttons not drawn yet', () => {
      const html = serverHtml(signedOut);
      expect(serverHtml(signedIn())).toBe(html);
      expect(serverHtml(signedIn({ metadata: { premium: true } }))).toBe(html);
      expect(html).not.toContain('HeroDrop.premium.panel.joinSignedOut');
    });

    it('wakes up in a signed-in browser without React redrawing it', async () => {
      const { container, recoverableErrors, cleanUp } = await wakeUpAs(signedIn());

      expect(recoverableErrors).toEqual([]);
      const join = within(container).getByRole('link', {
        name: 'HeroDrop.premium.page.plan.monthly.join',
      });
      expect(join.getAttribute('href').startsWith(MONTHLY)).toBe(true);
      cleanUp();
    });

    it("wakes up in a member's browser without React redrawing it", async () => {
      const { container, recoverableErrors, cleanUp } = await wakeUpAs(
        signedIn({ metadata: { premium: true } })
      );

      expect(recoverableErrors).toEqual([]);
      expect(within(container).getByText('HeroDrop.premium.panel.member')).toBeInTheDocument();
      cleanUp();
    });

    it('wakes up in a signed-out browser with the create account buttons', async () => {
      const { container, recoverableErrors, cleanUp } = await wakeUpAs(signedOut);

      expect(recoverableErrors).toEqual([]);
      const buttons = within(container).getAllByRole('link', {
        name: 'HeroDrop.premium.panel.joinSignedOut',
      });
      expect(buttons).toHaveLength(2);
      buttons.forEach(button => expect(button).toHaveAttribute('href', '/signup'));
      cleanUp();
    });
  });
});

describe('PremiumWelcomePage', () => {
  it('thanks the new member and says when the badge shows', async () => {
    await renderWelcome(settings());

    expect(
      screen.getByRole('heading', { level: 1, name: 'HeroDrop.premium.welcome.title' })
    ).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.premium.welcome.text')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'HeroDrop.premium.welcome.home' })).toHaveAttribute(
      'href',
      '/'
    );
    expect(screen.getByRole('link', { name: 'HeroDrop.premium.welcome.premium' })).toHaveAttribute(
      'href',
      '/premium'
    );
    expect(linkTo(MANAGE)).toHaveLength(1);
  });

  it('leaves the manage link out when it is empty', async () => {
    await renderWelcome(settings({ manageUrl: '' }));

    expect(screen.queryByText('HeroDrop.premium.page.manage')).toBeNull();
  });

  it('is not there at all while Premium is switched off', async () => {
    await renderWelcome(settings({ premiumOn: false }));

    expect(screen.queryByText('HeroDrop.premium.welcome.title')).toBeNull();
    expect(screen.getByText('NotFoundPage.heading')).toBeInTheDocument();
  });
});
