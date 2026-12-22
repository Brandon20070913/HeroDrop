import React from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

import allWords from '../../../../translations/en.json';
import { createCurrentUser } from '../../../../util/testData';
import {
  TestProvider,
  renderWithProviders as render,
  testingLibrary,
} from '../../../../util/testHelpers';

import SectionPremium from './SectionPremium';

const { screen, within, userEvent } = testingLibrary;

// Settings for these tests: Premium on, Rewards and the members' email off, like the day Premium
// opens.
// The tests never depend on how the switches stand in the real settings file.
const settings = overrides => ({
  premiumOn: true,
  monthlyJoinUrl: '',
  yearlyJoinUrl: '',
  manageUrl: '',
  monthlyPriceUsd: 10,
  yearlyPriceUsd: 100,
  showJoinButtons: true,
  rewardsOn: false,
  firstLookEmailOn: false,
  rewardsRatePercent: { premium: 5, free: 0 },
  rewardsMonthlyCapUsd: 25,
  pagePath: '/premium',
  memberMetadataKey: 'premium',
  ...overrides,
});

// The panel with the wording the site really shows
const premiumWords = Object.fromEntries(
  Object.entries(allWords).filter(([key]) => key.startsWith('HeroDrop.premium.'))
);

const signedOut = { auth: { isAuthenticated: false }, user: { currentUser: null } };
const signedInAs = currentUser => ({ auth: { isAuthenticated: true }, user: { currentUser } });
// CapeSwap Rewards has one switch: the new 12 feature "rewards"
const rewardsOn = { ...signedOut, capeswapNew12: { switches: { rewards: true } } };

const freeUser = createCurrentUser('free-user');
const memberWith = premium =>
  createCurrentUser('member', { profile: { displayName: 'Member', metadata: { premium } } });
const member = memberWith(true);

// Shows where the visitor is, and where the create account page will send them afterwards
const WhereAmI = () => {
  const location = useLocation();
  return (
    <p data-testid="where">
      {location.pathname} then {location.state?.from || 'nowhere'}
    </p>
  );
};

const renderPanel = ({ premiumConfig = settings(), state = signedOut } = {}) =>
  render(
    <>
      <SectionPremium sectionId="premium" premiumConfig={premiumConfig} />
      <WhereAmI />
    </>,
    { initialState: state, messages: premiumWords }
  );

const panel = () => screen.getByRole('region', { name: 'CapeSwap Premium' });
// The Premium half of the section. The Gold card is the other half.
const premiumPart = () => panel().querySelector('.panel');
const perkTitles = () =>
  within(screen.getByRole('list', { name: 'What Premium members get' }))
    .getAllByRole('heading', { level: 3 })
    .map(h => h.textContent);

describe('SectionPremium: the Premium panel on the home page', () => {
  describe('while Premium is switched off', () => {
    it('draws nothing at all, for anyone', () => {
      const off = settings({ premiumOn: false, manageUrl: 'https://billing.stripe.com/p/x' });
      [signedOut, signedInAs(freeUser), signedInAs(member)].forEach(state => {
        const { container, unmount } = render(
          <SectionPremium sectionId="premium" premiumConfig={off} />,
          { initialState: state, messages: premiumWords }
        );
        expect(container).toBeEmptyDOMElement();
        unmount();
      });
    });
  });

  describe('what everyone sees', () => {
    it('is one section with the heading "CapeSwap Premium" and the ID it was given', () => {
      renderPanel();
      expect(panel()).toHaveAttribute('id', 'premium');
      expect(
        within(panel()).getByRole('heading', { level: 2, name: 'CapeSwap Premium' })
      ).toBeInTheDocument();
    });

    it('writes the price line', () => {
      renderPanel();
      expect(within(panel()).getByText('$10 a month or $100 a year')).toBeInTheDocument();
    });

    it('takes the prices from the settings', () => {
      renderPanel({ premiumConfig: settings({ monthlyPriceUsd: 12, yearlyPriceUsd: 120 }) });
      expect(within(panel()).getByText('$12 a month or $120 a year')).toBeInTheDocument();
    });

    it('shows the yellow PREMIUM sticker as decoration: a screen reader skips it', () => {
      renderPanel();
      const sticker = within(panel()).getByText('Premium');
      expect(sticker.closest('[aria-hidden="true"]')).not.toBeNull();
    });

    // User friction Q8: no "first look" email until it is sent
    it("while Rewards and the members' email are off, shows two perk cards and names neither", () => {
      renderPanel();
      expect(perkTitles()).toEqual(['Premium badge', 'Featured listings']);
      expect(panel()).not.toHaveTextContent(/reward/i);
      expect(panel()).not.toHaveTextContent('%');
      expect(panel()).not.toHaveTextContent(/first look|email/i);
    });

    it("shows the first-look card once the members' email is switched on", () => {
      renderPanel({ premiumConfig: settings({ firstLookEmailOn: true }) });
      expect(perkTitles()).toEqual([
        'First look at new listings',
        'Premium badge',
        'Featured listings',
      ]);
    });

    it('once Rewards is on, shows the rewards card first, with the rate and cap from the settings', () => {
      renderPanel({ premiumConfig: settings({ firstLookEmailOn: true }), state: rewardsOn });
      expect(perkTitles()).toEqual([
        '5% back on every purchase',
        'First look at new listings',
        'Premium badge',
        'Featured listings',
      ]);
      expect(
        within(panel()).getByText('Paid as CapeSwap Rewards, up to $25 a month.')
      ).toBeInTheDocument();
    });

    it('shows no rewards card while the Rewards switch is off, whatever the settings say', () => {
      renderPanel({ premiumConfig: settings({ rewardsOn: true, firstLookEmailOn: true }) });
      expect(perkTitles()).not.toContain('5% back on every purchase');
      expect(panel().textContent).not.toMatch(/rewards/i);
    });

    it('tells the style how many cards there are, so two to four sit side by side', () => {
      const first = renderPanel();
      expect(screen.getByRole('list', { name: 'What Premium members get' })).toHaveAttribute(
        'data-count',
        '2'
      );
      first.unmount();

      const second = renderPanel({ premiumConfig: settings({ firstLookEmailOn: true }) });
      expect(screen.getByRole('list', { name: 'What Premium members get' })).toHaveAttribute(
        'data-count',
        '3'
      );
      second.unmount();

      renderPanel({ premiumConfig: settings({ firstLookEmailOn: true }), state: rewardsOn });
      expect(screen.getByRole('list', { name: 'What Premium members get' })).toHaveAttribute(
        'data-count',
        '4'
      );
    });

    it('gives every card a line of plain words under its title', () => {
      renderPanel({ premiumConfig: settings({ firstLookEmailOn: true }), state: rewardsOn });
      const cards = within(
        screen.getByRole('list', { name: 'What Premium members get' })
      ).getAllByRole('listitem');
      expect(cards).toHaveLength(4);
      cards.forEach(card => {
        expect(card.querySelector('p')).not.toBeEmptyDOMElement();
      });
    });
  });

  describe('a visitor who is signed out', () => {
    it('sees "Create account to join", and no "Join Premium"', () => {
      renderPanel();
      expect(within(panel()).getByRole('link', { name: 'Create account to join' })).toHaveAttribute(
        'href',
        '/signup'
      );
      expect(screen.queryByRole('link', { name: 'Join Premium' })).not.toBeInTheDocument();
      expect(panel()).not.toHaveTextContent("You're a Premium member");
    });

    it('goes to the create account page, which then sends them on to the Premium page', async () => {
      renderPanel();
      expect(screen.getByTestId('where')).toHaveTextContent('/ then nowhere');

      await userEvent.click(screen.getByRole('link', { name: 'Create account to join' }));

      expect(screen.getByTestId('where')).toHaveTextContent('/signup then /premium');
    });

    it('is sent on to the address in the settings', async () => {
      renderPanel({ premiumConfig: settings({ pagePath: '/membership' }) });
      await userEvent.click(screen.getByRole('link', { name: 'Create account to join' }));
      expect(screen.getByTestId('where')).toHaveTextContent('/signup then /membership');
    });
  });

  describe('a signed-in user who is not a member', () => {
    it('sees "Join Premium", which opens the Premium page', async () => {
      renderPanel({ state: signedInAs(freeUser) });
      const join = within(panel()).getByRole('link', { name: 'Join Premium' });
      expect(join).toHaveAttribute('href', '/premium');
      expect(screen.queryByRole('link', { name: 'Create account to join' })).toBeNull();

      await userEvent.click(join);
      expect(screen.getByTestId('where')).toHaveTextContent('/premium then nowhere');
    });

    it('opens the address in the settings', () => {
      renderPanel({
        state: signedInAs(freeUser),
        premiumConfig: settings({ pagePath: '/membership' }),
      });
      expect(screen.getByRole('link', { name: 'Join Premium' })).toHaveAttribute(
        'href',
        '/membership'
      );
    });

    it('is not a member just because they wrote "premium" into their own profile', () => {
      const selfMade = createCurrentUser('self-made', {
        profile: {
          displayName: 'Self made',
          publicData: { premium: true },
          protectedData: { premium: true },
          privateData: { premium: true },
        },
      });
      renderPanel({ state: signedInAs(selfMade) });
      expect(screen.getByRole('link', { name: 'Join Premium' })).toBeInTheDocument();
      expect(panel()).not.toHaveTextContent("You're a Premium member");
    });

    it('still sees the join button while their account is loading', () => {
      renderPanel({ state: signedInAs(null) });
      expect(screen.getByRole('link', { name: 'Join Premium' })).toBeInTheDocument();
    });
  });

  describe('a Premium member', () => {
    const manageUrl = 'https://billing.stripe.com/p/login/test_example';

    it('sees "You\'re a Premium member" and a "Manage membership" link in place of the button', () => {
      renderPanel({ state: signedInAs(member), premiumConfig: settings({ manageUrl }) });

      expect(within(panel()).getByText("You're a Premium member")).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Join Premium' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Create account to join' })).toBeNull();

      // The link leaves the site for Stripe, so it opens in a new tab. The member's own email
      // is filled in for Stripe's sign-in page.
      const manage = within(panel()).getByRole('link', { name: 'Manage membership' });
      expect(manage).toHaveAttribute('href', `${manageUrl}?prefilled_email=member%40example.com`);
      expect(manage).toHaveAttribute('target', '_blank');
      expect(manage).toHaveAttribute('rel', 'noopener noreferrer');
    });

    it('sees no "Manage membership" link while the manage link is empty', () => {
      renderPanel({ state: signedInAs(member) });
      expect(within(panel()).getByText("You're a Premium member")).toBeInTheDocument();
      expect(within(premiumPart()).queryAllByRole('link')).toHaveLength(0);
    });

    it('sees no "Manage membership" link when the manage link is not a full https address', () => {
      renderPanel({
        state: signedInAs(member),
        premiumConfig: settings({ manageUrl: 'javascript:alert(1)' }),
      });
      expect(within(premiumPart()).queryAllByRole('link')).toHaveLength(0);
    });

    it('is also a member when Console saved the mark as the word "true"', () => {
      renderPanel({ state: signedInAs(memberWith('true')) });
      expect(within(panel()).getByText("You're a Premium member")).toBeInTheDocument();
    });

    it('still sees the perk cards', () => {
      renderPanel({ state: signedInAs(member) });
      expect(perkTitles()).toHaveLength(2);
    });
  });

  describe('with every join button hidden (the switch for the phone app)', () => {
    const hidden = settings({
      showJoinButtons: false,
      manageUrl: 'https://billing.stripe.com/p/x',
    });

    it('shows no button to a signed-out visitor or a signed-in user, and keeps the rest', () => {
      [signedOut, signedInAs(freeUser)].forEach(state => {
        const { unmount } = renderPanel({ state, premiumConfig: hidden });
        expect(within(premiumPart()).queryAllByRole('link')).toHaveLength(0);
        expect(within(panel()).getByText('$10 a month or $100 a year')).toBeInTheDocument();
        expect(perkTitles()).toHaveLength(2);
        unmount();
      });
    });

    it('still tells a member they are one, with the manage link', () => {
      renderPanel({ state: signedInAs(member), premiumConfig: hidden });
      expect(within(panel()).getByText("You're a Premium member")).toBeInTheDocument();
      expect(within(panel()).getByRole('link', { name: 'Manage membership' })).toBeInTheDocument();
    });
  });

  // The server does not look up who is signed in: it draws every visitor as signed out. The
  // browser learns it before the page wakes up. So the first thing the browser draws must not
  // depend on the visitor, or React finds a difference and redraws the whole page.
  describe('as the server draws it', () => {
    // The test set-up's own wrappers warn about drawing on the server. That is not about the
    // panel, so it is kept out of the test output.
    let consoleError;
    beforeEach(() => {
      consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      consoleError.mockRestore();
    });

    const panelFor = state => (
      <TestProvider initialState={state} messages={premiumWords}>
        <SectionPremium sectionId="premium" premiumConfig={settings()} />
      </TestProvider>
    );
    const serverHtml = state => renderToString(panelFor(state));

    it('for every visitor: the place of the button, with nothing in it yet', () => {
      [signedOut, signedInAs(freeUser), signedInAs(member), signedInAs(null)].forEach(state => {
        const html = serverHtml(state);
        expect(html).toContain('CapeSwap Premium');
        expect(html).toContain('<div class="action"></div>');
        expect(html).not.toContain('Join Premium');
        expect(html).not.toContain('Create account to join');
        expect(html).not.toContain('a Premium member');
      });
    });

    it('wakes up in a signed-in browser without React redrawing it', async () => {
      // What the server sends: drawn signed out
      const container = document.createElement('div');
      container.innerHTML = serverHtml(signedOut);
      document.body.appendChild(container);

      // The browser already knows the visitor is signed in when the page wakes up
      const recoverableErrors = [];
      let root;
      await act(async () => {
        root = hydrateRoot(container, panelFor(signedInAs(freeUser)), {
          onRecoverableError: e => recoverableErrors.push(e),
        });
      });

      expect(recoverableErrors).toEqual([]);
      expect(within(container).getByRole('link', { name: 'Join Premium' })).toBeInTheDocument();
      act(() => root.unmount());
      container.remove();
    });

    it('wakes up in a signed-out browser with the "Create account to join" button', async () => {
      const container = document.createElement('div');
      container.innerHTML = serverHtml(signedOut);
      document.body.appendChild(container);

      const recoverableErrors = [];
      let root;
      await act(async () => {
        root = hydrateRoot(container, panelFor(signedOut), {
          onRecoverableError: e => recoverableErrors.push(e),
        });
      });

      expect(recoverableErrors).toEqual([]);
      const button = within(container).getByRole('link', { name: 'Create account to join' });
      expect(button.getAttribute('href')).toBe('/signup');
      act(() => root.unmount());
      container.remove();
    });
  });

  describe('its wording', () => {
    it('has a text key for every perk the panel can show', () => {
      ['rewards', 'firstLook', 'badge', 'featured'].forEach(perk => {
        expect(premiumWords[`HeroDrop.premium.perk.${perk}.title`]).toBeTruthy();
        expect(premiumWords[`HeroDrop.premium.perk.${perk}.text`]).toBeTruthy();
      });
    });

    it('uses no exclamation marks', () => {
      Object.values(premiumWords).forEach(words => {
        expect(words).not.toContain('!');
      });
    });
  });
});
