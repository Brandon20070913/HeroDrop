/**
 * CapeSwap new 12, feature 10: the buyer pause card on /admin/review.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import BuyerPauseCard from './BuyerPauseCard';

const { screen, userEvent, waitFor, within } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000001aa';
const TX2 = '00000000-0000-4000-8000-0000000001bb';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const RULES = { pauseAt: 3, pauseDays: 30, untilContactAt: 5 };
const on = {
  initialState: { capeswapNew12: { switches: { buyerPause: true } } },
  messages,
};
const reply = body => ({ ok: true, status: 200, json: async () => body });

const recentAnswer = {
  ok: true,
  rules: RULES,
  orders: [
    {
      id: TX,
      number: '00000000',
      title: 'Comic #1',
      what: 'cancelled',
      whatAt: '2026-12-12T12:00:00.000Z',
      markedAt: null,
      canMark: true,
      buyerId: BUYER,
      buyerName: 'Sam B',
    },
  ],
  buyers: [
    {
      id: BUYER,
      name: 'Sam B',
      count: 5,
      state: 'until-contact',
      until: null,
      liftedAt: null,
    },
  ],
};

const buyerAnswer = (buyer, extra = {}) => ({
  ok: true,
  rules: RULES,
  buyer: { id: BUYER, name: 'Sam B', until: null, liftedAt: null, ...buyer },
  marks: [],
  focusOrder: null,
  ...extra,
});

// Answers by address; POST bodies are kept for the checks
const fakeServer = answers => {
  window.fetch = jest.fn(async (url, options = {}) => {
    const path = `${url}`.replace(/^https?:\/\/[^/]+/, '');
    const key = Object.keys(answers).find(k => path.startsWith(k));
    const answer = typeof answers[key] === 'function' ? answers[key](options) : answers[key];
    return reply(answer || { ok: false, error: 'not-found' });
  });
};
const posted = path =>
  window.fetch.mock.calls
    .filter(([url, options]) => `${url}`.includes(path) && options?.method === 'POST')
    .map(([, options]) => JSON.parse(options.body));

afterEach(() => {
  delete window.fetch;
});

describe('Buyer pause card', () => {
  it('is not on the admin page, and asks nothing, while the feature is off', () => {
    window.fetch = jest.fn();
    render(<BuyerPauseCard />, { messages });
    expect(screen.queryByText('Buyer pause')).not.toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('lists recent cancelled orders and claims, and the marked buyers with their pause', async () => {
    fakeServer({ '/api/capeswap/admin/buyer-pause/recent': recentAnswer });
    render(<BuyerPauseCard />, on);
    expect(screen.getByText('Buyer pause')).toBeInTheDocument();
    expect(
      screen.getByText(/At 3 marks the buyer can't buy for 30 days; at 5, until you turn/)
    ).toBeInTheDocument();
    const rows = await screen.findByTestId('buyer-pause-recent');
    expect(within(rows).getByText(/Comic #1/)).toBeInTheDocument();
    expect(within(rows).getByText(/cancelled Dec 12, 2026/)).toBeInTheDocument();
    const buyers = screen.getByTestId('buyer-pause-buyers');
    expect(within(buyers).getByText('5 marks')).toBeInTheDocument();
    expect(
      within(buyers).getByText('Buying is off until they contact CapeSwap.')
    ).toBeInTheDocument();
  });

  it('marks an order "buyer at fault" and shows the buyer\'s new count and pause', async () => {
    const user = userEvent.setup();
    fakeServer({
      '/api/capeswap/admin/buyer-pause/recent': recentAnswer,
      '/api/capeswap/admin/buyer-pause/order': buyerAnswer({
        count: 3,
        state: 'days',
        until: '2027-01-14T12:00:00.000Z',
      }),
    });
    render(<BuyerPauseCard />, on);
    const rows = await screen.findByTestId('buyer-pause-recent');
    await user.click(within(rows).getByRole('button', { name: 'Mark buyer at fault' }));
    expect(await screen.findByText('Marked. The count and pause are updated.')).toBeInTheDocument();
    expect(posted('/buyer-pause/order')).toEqual([{ transactionId: TX, action: 'mark' }]);
    const buyer = screen.getByTestId('buyer-pause-buyer');
    expect(within(buyer).getByText('3 marks')).toBeInTheDocument();
    expect(within(buyer).getByText('Buying is off until Jan 14, 2027.')).toBeInTheDocument();
    expect(within(buyer).queryByRole('button', { name: 'Turn buying back on' })).toBe(null);
  });

  it('looks up a pasted link, undoes a mark, and turns buying back on', async () => {
    const user = userEvent.setup();
    const marked = {
      id: TX2,
      number: '00000000',
      title: 'Comic #2',
      markedAt: '2026-12-10T12:00:00.000Z',
      canMark: true,
    };
    fakeServer({
      '/api/capeswap/admin/buyer-pause/recent': { ...recentAnswer, orders: [], buyers: [] },
      '/api/capeswap/admin/buyer-pause/order': buyerAnswer({ count: 4, state: 'days' }),
      '/api/capeswap/admin/buyer-pause/lift': buyerAnswer({
        count: 5,
        state: 'none',
        liftedAt: '2026-12-20T12:00:00.000Z',
      }),
      '/api/capeswap/admin/buyer-pause?q=': buyerAnswer(
        { count: 5, state: 'until-contact' },
        { marks: [marked] }
      ),
    });
    render(<BuyerPauseCard />, on);
    await screen.findByText('No cancelled orders or claims among the newest 200 orders.');
    await user.type(
      screen.getByLabelText('Order or member link, or its ID'),
      `https://console.example.com/u/${BUYER}`
    );
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    const buyer = await screen.findByTestId('buyer-pause-buyer');
    expect(
      within(buyer).getByText('Buying is off until they contact CapeSwap.')
    ).toBeInTheDocument();
    expect(within(buyer).getByText(/marked Dec 10, 2026/)).toBeInTheDocument();

    await user.click(within(buyer).getByRole('button', { name: 'Turn buying back on' }));
    expect(
      await screen.findByText('Buying is turned back on. The marks stay.')
    ).toBeInTheDocument();
    expect(posted('/buyer-pause/lift')).toEqual([{ buyerId: BUYER }]);
    expect(within(screen.getByTestId('buyer-pause-buyer')).getByRole('status')).toHaveTextContent(
      'Buying is on. Turned back on Dec 20, 2026.'
    );
  });

  it("undoes a mark from the buyer's list", async () => {
    const user = userEvent.setup();
    fakeServer({
      '/api/capeswap/admin/buyer-pause/recent': { ...recentAnswer, orders: [], buyers: [] },
      '/api/capeswap/admin/buyer-pause/order': buyerAnswer({ count: 0, state: 'none' }),
      '/api/capeswap/admin/buyer-pause?q=': buyerAnswer(
        { count: 1, state: 'none' },
        { marks: [{ id: TX2, number: '00000000', markedAt: '2026-12-10T12:00:00.000Z' }] }
      ),
    });
    render(<BuyerPauseCard />, on);
    await user.type(screen.getByLabelText('Order or member link, or its ID'), TX2);
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    const buyer = await screen.findByTestId('buyer-pause-buyer');
    await user.click(within(buyer).getByRole('button', { name: 'Undo mark' }));
    await waitFor(() =>
      expect(posted('/buyer-pause/order')).toEqual([{ transactionId: TX2, action: 'undo' }])
    );
    expect(await screen.findByText('No marked orders.')).toBeInTheDocument();
  });

  it('says plainly when the server refuses', async () => {
    const user = userEvent.setup();
    fakeServer({
      '/api/capeswap/admin/buyer-pause/recent': { ok: false, error: 'not-allowed' },
      '/api/capeswap/admin/buyer-pause?q=': { ok: false, error: 'setup-needed' },
    });
    render(<BuyerPauseCard />, on);
    await user.type(screen.getByLabelText('Order or member link, or its ID'), TX);
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    expect(
      await screen.findByText(
        "The server's Integration API keys aren't set, so nothing can be looked up."
      )
    ).toBeInTheDocument();
  });
});
