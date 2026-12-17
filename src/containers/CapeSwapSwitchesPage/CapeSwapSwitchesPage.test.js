/**
 * CapeSwap Build 8: the owner's switches page (/admin/switches).
 */
import React from 'react';
import '@testing-library/jest-dom';

import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';

import CapeSwapSwitchesPage from './CapeSwapSwitchesPage';

const { screen, within } = testingLibrary;
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

const entry = (id, setting, more = {}) => ({
  id,
  setting,
  on: false,
  money: false,
  needs: [],
  byHand: [],
  working: false,
  ...more,
});

const KEYS_SET = { id: 'integrationKeys', kind: 'keys', met: true };
const KEYS_MISSING = { id: 'integrationKeys', kind: 'keys', met: false };

const REPORT = {
  lowestOfferPercent: 60,
  emailPracticeRun: false,
  switches: [
    entry('checkoutFast', 'CHECKOUT_FAST', {
      on: true,
      working: true,
      needs: [{ id: 'addressCheckKey', kind: 'optional', met: false }],
    }),
    entry('checkoutWallets', 'CHECKOUT_WALLETS', {
      on: true,
      working: true,
      byHand: ['stripeDomain', 'applePayLiveTest'],
    }),
    entry('checkoutWalletsExpress', 'CHECKOUT_WALLETS_EXPRESS', {
      needs: [{ id: 'checkoutWallets', kind: 'switch', met: true }],
      byHand: ['stripeDomainExpress', 'applePayLiveTest'],
    }),
    entry('buyerPriceCheck', 'PRICE_CHECK', { on: true, needs: [KEYS_MISSING] }),
    entry('alerts', 'ALERTS', {
      needs: [
        KEYS_SET,
        { id: 'emailService', kind: 'optional', met: false },
        { id: 'postalAddress', kind: 'optional', met: false },
      ],
    }),
    entry('offers', 'OFFERS', {
      on: true,
      working: true,
      money: true,
      needs: [KEYS_SET],
      byHand: ['offersProcess'],
    }),
    entry('offersAutopay', 'OFFERS_AUTOPAY', {
      money: true,
      needs: [
        { id: 'offers', kind: 'switch', met: true },
        { id: 'checkoutFast', kind: 'switch', met: true },
        KEYS_SET,
      ],
      byHand: ['autopayProcess'],
    }),
  ],
};

const renderPage = () =>
  render(<CapeSwapSwitchesPage />, {
    messages,
    routeConfiguration: getRouteConfiguration(),
  });

// The calls this page made to its own address (the page's header makes others)
const callsTo = path => window.fetch.mock.calls.filter(call => `${call[0]}`.includes(path));

const realFetch = window.fetch;
afterEach(() => {
  window.fetch = realFetch;
});

describe('Switches page (Build 8)', () => {
  it('shows each switch with its setting and whether it is on, in the order to switch them on', async () => {
    window.fetch = jest.fn(() => answer(REPORT));
    const { container } = renderPage();

    expect(await screen.findByTestId('switch-checkoutFast')).toBeInTheDocument();
    expect(callsTo('/api/capeswap/admin/switches')).toHaveLength(1);
    const names = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(names).toEqual([
      'Faster checkout',
      'Apple Pay and Google Pay',
      "Apple Pay and Google Pay: Stripe's newer button",
      'Price Check',
      'Alerts',
      'Offers',
      'Automatic payment for accepted offers',
    ]);
    ['CHECKOUT_FAST', 'CHECKOUT_WALLETS', 'PRICE_CHECK', 'ALERTS', 'OFFERS'].forEach(setting =>
      expect(screen.getAllByText(setting).length).toBeGreaterThan(0)
    );
    expect(screen.getByTestId('switch-state-checkoutFast')).toHaveTextContent('On');
    expect(screen.getByTestId('switch-state-alerts')).toHaveTextContent('Off');
    expect(screen.getByTestId('switch-state-offersAutopay')).toHaveTextContent('Off');
    expect(within(screen.getByTestId('switch-alerts')).getByText('Step 5')).toBeInTheDocument();
    expect(screen.getByTestId('switch-state-checkoutWalletsExpress')).toHaveTextContent('Off');
    expect(container.textContent).not.toMatch(BANNED);
  });

  it('says so when a switch is on but what it needs is missing', async () => {
    window.fetch = jest.fn(() => answer(REPORT));
    renderPage();
    expect(await screen.findByTestId('switch-state-buyerPriceCheck')).toHaveTextContent(
      'On, but something is missing'
    );
    expect(
      within(screen.getByTestId('switch-buyerPriceCheck')).getByText(
        'Missing: the Sharetribe Integration API keys are not set, so this does nothing yet.'
      )
    ).toBeInTheDocument();
  });

  it('says what each switch needs, and what has to be checked by hand', async () => {
    window.fetch = jest.fn(() => answer(REPORT));
    renderPage();
    const autopay = within(await screen.findByTestId('switch-offersAutopay'));
    expect(autopay.getByText('Ready: OFFERS is on.')).toBeInTheDocument();
    expect(autopay.getByText('Ready: CHECKOUT_FAST is on.')).toBeInTheDocument();
    expect(
      autopay.getByText(
        'Check by hand: this runs on the purchase process version behind default-purchase/offers-2 on Sharetribe.'
      )
    ).toBeInTheDocument();
    expect(
      autopay.getByText(
        'This changes what a buyer pays. Keep it off on the live site until your developer has reviewed it.'
      )
    ).toBeInTheDocument();

    const offers = within(screen.getByTestId('switch-offers'));
    expect(
      offers.getByText(
        'The lowest offer a buyer can send is 60% of the price. The setting OFFERS_MIN_PERCENT changes it.'
      )
    ).toBeInTheDocument();

    const alerts = within(screen.getByTestId('switch-alerts'));
    expect(
      alerts.getByText(
        'Optional: no email service is set, so no alert emails are sent. Finds still show on the Alerts page.'
      )
    ).toBeInTheDocument();

    const wallets = within(screen.getByTestId('switch-checkoutWallets'));
    expect(wallets.getByText(/Payment method domains/)).toBeInTheDocument();

    // Stripe's newer button: it needs the wallet button's switch, and the site's address at
    // Stripe for Google Pay too
    const express = within(screen.getByTestId('switch-checkoutWalletsExpress'));
    expect(express.getByText('Ready: CHECKOUT_WALLETS is on.')).toBeInTheDocument();
    expect(
      express.getByText(/Apple Pay and Google Pay both show only when the site's address is added/)
    ).toBeInTheDocument();
    expect(
      express.getByText(/While this is off, Stripe's older button is used\./)
    ).toBeInTheDocument();
  });

  it('shows Klarna at checkout with what it needs, and that it stays off until reviewed', async () => {
    window.fetch = jest.fn(() =>
      answer({
        ...REPORT,
        switches: [
          ...REPORT.switches,
          entry('checkoutKlarna', 'CHECKOUT_KLARNA', {
            money: true,
            needs: [KEYS_SET],
            byHand: ['klarnaProcess', 'klarnaStripe', 'klarnaSharetribe'],
          }),
        ],
      })
    );
    const { container } = renderPage();
    const klarna = within(await screen.findByTestId('switch-checkoutKlarna'));
    expect(klarna.getByRole('heading', { level: 2 })).toHaveTextContent('Klarna at checkout');
    expect(klarna.getAllByText('CHECKOUT_KLARNA').length).toBeGreaterThan(0);
    expect(screen.getByTestId('switch-state-checkoutKlarna')).toHaveTextContent('Off');
    // What it does, with the lowest and highest order total in dollars
    expect(
      klarna.getByText(
        '“Klarna” next to “Card” at checkout, for orders in US dollars that ship to a US address and total $50 to $10,000.'
      )
    ).toBeInTheDocument();
    expect(
      klarna.getByText(
        'Check by hand: Klarna orders run on the purchase process version behind default-purchase/klarna-1 on Sharetribe.'
      )
    ).toBeInTheDocument();
    expect(klarna.getByText(/Klarna has to be turned on in Stripe/)).toBeInTheDocument();
    expect(klarna.getByText(/ask Sharetribe whether Klarna is supported/)).toBeInTheDocument();
    // Its own money note: nobody pays more, and it still waits for the developer's review
    expect(
      klarna.getByText(/Keep it off on the live site until your developer has reviewed it\./)
    ).toBeInTheDocument();
    expect(
      klarna.getByText(/Buyers pay and sellers get the same as with a card/)
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(BANNED);
  });

  it('says emails are in practice mode', async () => {
    window.fetch = jest.fn(() => answer({ ...REPORT, emailPracticeRun: true }));
    renderPage();
    expect(
      await screen.findByText(
        'Optional: emails are in practice mode, so nothing is really sent. Finds still show on the Alerts page.'
      )
    ).toBeInTheDocument();
  });

  it('says how to change a switch, and links back to Admin', async () => {
    window.fetch = jest.fn(() => answer(REPORT));
    renderPage();
    expect(await screen.findByText(/This page only shows the switches\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '‹ Back to Admin' })).toHaveAttribute('href', '/admin');
  });

  it('shows nothing to someone who is not an admin', async () => {
    window.fetch = jest.fn(url =>
      `${url}`.includes('/api/capeswap/admin/switches')
        ? answer({ error: 'not-allowed' }, 403)
        : answer({})
    );
    renderPage();
    expect(await screen.findByText("This page is only for CapeSwap's team.")).toBeInTheDocument();
    expect(screen.queryByTestId('switch-checkoutFast')).not.toBeInTheDocument();
    expect(screen.queryByText('CHECKOUT_FAST')).not.toBeInTheDocument();
  });

  it('says so when the switches could not be loaded', async () => {
    window.fetch = jest.fn(url =>
      `${url}`.includes('/api/capeswap/admin/switches')
        ? answer({ error: 'failed' }, 500)
        : answer({})
    );
    renderPage();
    expect(
      await screen.findByText("The switches couldn't be loaded. Please reload the page.")
    ).toBeInTheDocument();
  });
});
