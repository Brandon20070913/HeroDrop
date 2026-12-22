/**
 * Protection suite, Phase 4 on the screens: "Banned accounts" on the admin page, the new
 * seller's note in the sell form, and what a buyer reads when a new seller has no room.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import { checkoutRefusalOf } from '../../util/capeswapSealed';
import { SellerCapNote } from '../../components/CapeSwapSafety/PriceNotes';
import { getErrorMessages } from '../CheckoutPage/ErrorMessages';
import messages from '../../translations/en.json';

import BansCard from './BansCard';
import ProtectionQueue from './ProtectionQueue';

const { screen, userEvent, waitFor, within } = testingLibrary;
const { Money } = sdkTypes;
const BAD = '00000000-0000-4000-8000-00000000b001';
const OTHER = '00000000-0000-4000-8000-00000000b002';
const NUMBERS = { capEndsAtSales: 2, capMaxOrders: 2, capMaxCents: 75000 };
const suiteState = on => ({ capeswapProtection: { protection: { on, numbers: NUMBERS } } });
const bodyOf = call => JSON.parse(call[1].body);

const answers = (extra = {}) => ({
  bans: {
    ok: true,
    canPush: false,
    bans: [
      {
        userId: BAD,
        name: 'Bad B',
        at: '2026-12-21T12:00:00.000Z',
        reason: 'counterfeit',
        radar: {},
      },
    ],
    matches: [
      {
        userId: OTHER,
        name: 'Other O',
        at: '2026-12-21T13:00:00.000Z',
        stage: 'checkout',
        kinds: ['address', 'phone'],
        times: 2,
        cleared: false,
      },
    ],
  },
  ban: { ok: true, listings: 2, radar: { done: false } },
  unban: { ok: true },
  'let-through': { ok: true },
  ...extra,
});
const show = async (extra, on = { banGraph: true }) => {
  const known = answers(extra);
  window.fetch = jest.fn(url => {
    const name = `${url}`
      .split('/')
      .pop()
      .split('?')[0];
    return Promise.resolve({
      ok: known[name].ok,
      status: known[name].ok ? 200 : 409,
      json: () => Promise.resolve(known[name]),
    });
  });
  await testingLibrary.act(async () => {
    render(<BansCard />, {
      initialState: suiteState(on),
      routeConfiguration: getRouteConfiguration(),
      messages,
    });
  });
};
const sent = name => window.fetch.mock.calls.filter(([url]) => `${url}`.endsWith(`/${name}`));

afterEach(() => {
  delete window.fetch;
});

describe('Banned accounts', () => {
  it('asks once before it bans, and says what happened', async () => {
    await show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ban this account' }));
    expect(screen.getByText('Add the account and pick a reason.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Profile link or user ID'), `/u/${BAD}`);
    await user.click(screen.getByText('Swapped a return'));
    await user.click(screen.getByRole('button', { name: 'Ban this account' }));
    expect(screen.getByText(/closes the account's live listings/)).toBeInTheDocument();
    expect(sent('ban')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Yes, ban it' }));
    expect(bodyOf(sent('ban')[0])).toMatchObject({ account: `/u/${BAD}`, reason: 'swap-fraud' });
    expect(await screen.findByText(/2 listings were closed/)).toBeInTheDocument();
  });

  it('shows who matches a banned account, and lets them through', async () => {
    await show();
    const matches = await screen.findByRole('region', { name: /match a banned one/ });
    expect(matches).toHaveTextContent('stopped 2 times, last at checkout');
    expect(matches).toHaveTextContent('same address and phone number');
    await userEvent.setup().click(within(matches).getByRole('button', { name: 'Let through' }));
    expect(bodyOf(sent('let-through')[0])).toEqual({ userId: OTHER, clear: true });
  });

  it('lifts a ban, and says when that failed', async () => {
    await show({ unban: { ok: false, error: 'failed' } });
    const list = await screen.findByRole('region', { name: 'Banned' });
    expect(list).toHaveTextContent('Sold a counterfeit');
    await userEvent.setup().click(within(list).getByRole('button', { name: 'Lift the ban' }));
    expect(bodyOf(sent('unban')[0])).toEqual({ userId: BAD });
    await waitFor(() => expect(list).toHaveTextContent("That didn't go through."));
  });

  it('shows nothing at all to someone who is not on the team', async () => {
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({ ok: false }) })
    );
    const both = { banGraph: true, chargebacks: true, labelsOnly: true };
    await testingLibrary.act(async () => {
      render(
        <main>
          <BansCard />
          <ProtectionQueue />
        </main>,
        {
          initialState: suiteState(both),
          routeConfiguration: getRouteConfiguration(),
          messages,
        }
      );
    });
    expect(window.fetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('main')).toBeEmptyDOMElement();
  });

  it('asks nothing and shows nothing while the switch is off', async () => {
    await show({}, { banGraph: false });
    expect(screen.queryByText('Banned accounts')).not.toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
  });
});

describe("a new seller's limit", () => {
  const note = (cents, sales, on = { sellerCaps: true }) => {
    const currentUser = createCurrentUser('seller', {
      profile: { metadata: { successfulSales: sales } },
    });
    return render(<SellerCapNote price={new Money(cents, 'USD')} currency="USD" />, {
      initialState: { ...suiteState(on), user: { currentUser } },
      messages,
    });
  };

  it('is told in the sell form, stronger when nobody could buy the item', () => {
    const { container, unmount } = note(20000, 0);
    expect(container).toHaveTextContent('up to 2 open orders with you at once, for up to $750');
    expect(container).not.toHaveTextContent('over your limit');
    unmount();
    expect(note(80000, 1).container).toHaveTextContent('This price is over your limit');
  });

  it('is gone after two finished orders, and while off', () => {
    const first = note(80000, 2);
    expect(first.container).toBeEmptyDOMElement();
    first.unmount();
    expect(note(80000, 0, {}).container).toBeEmptyDOMElement();
  });

  it('stops a checkout with words for the buyer', () => {
    const error = { status: 409, statusText: 'capeswapSellerCap', type: 'error', name: 'Error' };
    expect(checkoutRefusalOf(error)).toEqual({ kind: 'sellerCap' });
    const shown = getErrorMessages(false, error, false, null, null, null);
    render(<div>{shown.initiateOrderErrorMessage}</div>, { messages });
    expect(screen.getByText(/can't take another order right now/)).toBeInTheDocument();
  });
});
