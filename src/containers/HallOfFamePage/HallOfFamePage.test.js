/**
 * Trust rebuild (6-3): the Hall of Fame page. The list comes from the server.
 * Trust rebuild (6-4): this month's leaderboards under it. Every member here is made up.
 */
import React, { act } from 'react';
import '@testing-library/jest-dom';

import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';
import en from '../../translations/en.json';

import HallOfFamePage from './HallOfFamePage';

const { screen, within } = testingLibrary;

const config = getHostedConfiguration();

const NO_BOARDS = { ok: true, available: true, month: '2026-12', sellers: [], collectors: [] };

// The Hall of Fame list, and this month's leaderboards
const answer = (body, boards = NO_BOARDS) => {
  global.fetch = jest.fn(url =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve(`${url}`.includes('/leaderboards') ? boards : body),
    })
  );
};

const HALL = { ok: true, available: true, sellers: [], buyers: [] };

const BOARDS = {
  ok: true,
  available: true,
  month: '2026-12',
  sellers: [
    {
      id: 's1',
      name: 'CollectorCave',
      initials: 'CC',
      image: null,
      rank: 'legend',
      sales: 12,
      matchedPercent: 98,
    },
    {
      id: 's2',
      name: 'NewShop',
      initials: 'NS',
      image: null,
      rank: null,
      sales: 1,
      matchedPercent: null,
    },
  ],
  collectors: [
    { id: 'b1', name: 'MintOnCard', initials: 'MC', image: null, rank: 'hero', orders: 5 },
    { hidden: true, orders: 3 },
  ],
};

const renderPage = async () => {
  await act(async () => {
    render(<HallOfFamePage />, { config, messages: en });
  });
};

describe('Hall of Fame page', () => {
  withTrustSwitches({ ranks: true });
  const fetchBefore = global.fetch;
  afterEach(() => {
    global.fetch = fetchBefore;
  });

  it('lists Legend sellers and Legend collectors, each with the Legend frame and a profile link', async () => {
    answer({
      ok: true,
      available: true,
      sellers: [{ id: 's1', name: 'CollectorCave', initials: 'CC', image: null }],
      buyers: [{ id: 'b1', name: 'MintOnCard', initials: 'MC', image: null }],
    });
    await renderPage();
    expect(global.fetch).toHaveBeenCalledWith('/api/capeswap/hall-of-fame', expect.anything());
    expect(screen.getByRole('heading', { level: 1, name: 'Hall of Fame' })).toBeInTheDocument();

    const sellers = screen.getByRole('list', { name: 'Legend sellers' });
    const seller = within(sellers).getByRole('link');
    expect(seller).toHaveAttribute('href', '/u/s1');
    expect(seller).toHaveTextContent('@CollectorCave');
    expect(within(sellers).getByText('Legend rank')).toBeInTheDocument();

    const buyers = screen.getByRole('list', { name: 'Legend collectors' });
    expect(within(buyers).getByRole('link')).toHaveAttribute('href', '/u/b1');
    expect(
      screen.getByText(/Buyers are listed only if they choose to show their name/)
    ).toBeInTheDocument();
  });

  it('says so when there are no Legends yet', async () => {
    answer({ ok: true, available: true, sellers: [], buyers: [] });
    await renderPage();
    expect(screen.getByText('No Legend sellers yet.')).toBeInTheDocument();
    expect(screen.getByText('No Legend collectors listed yet.')).toBeInTheDocument();
  });

  // User friction #10: nothing on the screen moves when the lists come
  it('stays at least one screen tall until both lists have come', async () => {
    let finish;
    global.fetch = jest.fn(
      url =>
        new Promise(resolve => {
          const body = `${url}`.includes('/leaderboards') ? NO_BOARDS : HALL;
          finish = finish || [];
          finish.push(() => resolve({ ok: true, json: () => Promise.resolve(body) }));
        })
    );
    render(<HallOfFamePage />, { config, messages: en });
    const page = () =>
      screen.getByRole('heading', { level: 1, name: 'Hall of Fame' }).closest('header')
        .parentElement;
    expect(page()).toHaveClass('waiting');
    await act(async () => {
      finish.forEach(done => done());
    });
    expect(page()).not.toHaveClass('waiting');
  });

  it('says it is not ready while the server cannot read the list', async () => {
    answer({ ok: true, available: false, sellers: [], buyers: [] });
    await renderPage();
    expect(screen.getByRole('status')).toHaveTextContent("The Hall of Fame isn't ready yet.");
  });
});

describe("this month's leaderboards on the Hall of Fame page (6-4)", () => {
  withTrustSwitches({ ranks: true, leaderboards: true });
  const fetchBefore = global.fetch;
  afterEach(() => {
    global.fetch = fetchBefore;
  });

  // User friction #10: boards that come first wait for the Legends, so they aren't pushed down
  it('waits for the Legends before showing the boards', async () => {
    const answers = {};
    global.fetch = jest.fn(
      url =>
        new Promise(resolve => {
          const body = `${url}`.includes('/leaderboards') ? BOARDS : HALL;
          answers[`${url}`.includes('/leaderboards') ? 'boards' : 'hall'] = () =>
            resolve({ ok: true, json: () => Promise.resolve(body) });
        })
    );
    render(<HallOfFamePage />, { config, messages: en });
    await act(async () => {
      answers.boards();
    });
    expect(screen.queryByRole('region', { name: "This month's leaderboards" })).toBeNull();
    await act(async () => {
      answers.hall();
    });
    expect(screen.getByRole('region', { name: "This month's leaderboards" })).toBeInTheDocument();
  });

  it('lists top sellers and top collectors with counts, and no amounts', async () => {
    answer(HALL, BOARDS);
    await renderPage();
    expect(global.fetch).toHaveBeenCalledWith('/api/capeswap/leaderboards', expect.anything());
    const section = screen.getByRole('region', { name: "This month's leaderboards" });
    expect(section).toHaveAttribute('id', 'leaderboards');
    expect(section).toHaveTextContent('The most completed deals in December 2026.');
    expect(section).toHaveTextContent('Everything resets on the 1st of each month.');

    const sellers = within(section).getByRole('region', { name: 'Top sellers' });
    const sellerRows = within(sellers).getAllByRole('listitem');
    expect(sellerRows[0]).toHaveTextContent(/^1.*@CollectorCave/);
    expect(sellerRows[0]).toHaveTextContent('12 sales98% matched the listing');
    expect(within(sellerRows[0]).getByRole('link')).toHaveAttribute('href', '/u/s1');
    expect(within(sellerRows[0]).getByText('Legend rank')).toBeInTheDocument();
    expect(sellerRows[1]).toHaveTextContent('1 saleNo reviews yet');

    const collectors = within(section).getByRole('region', { name: 'Top collectors' });
    const collectorRows = within(collectors).getAllByRole('listitem');
    expect(collectorRows[0]).toHaveTextContent('@MintOnCard');
    expect(collectorRows[0]).toHaveTextContent('5 orders');
    expect(collectorRows[1]).toHaveTextContent('2?Collector (hidden)3 orders');
    expect(within(collectorRows[1]).queryByRole('link')).toBeNull();
    expect(within(collectorRows[1]).queryByRole('img')).toBeNull();

    expect(section).not.toHaveTextContent(/\$|€|£/);
  });

  it('hides an empty board, and the whole section when both are empty', async () => {
    answer(HALL, { ...BOARDS, collectors: [] });
    await renderPage();
    const section = screen.getByRole('region', { name: "This month's leaderboards" });
    expect(within(section).getByRole('region', { name: 'Top sellers' })).toBeInTheDocument();
    expect(within(section).queryByRole('region', { name: 'Top collectors' })).toBeNull();
  });

  it('shows nothing while nobody is on the boards, or the server cannot read them', async () => {
    answer(HALL, NO_BOARDS);
    await renderPage();
    expect(screen.queryByRole('region', { name: "This month's leaderboards" })).toBeNull();
  });

  describe('while the switch is off', () => {
    withTrustSwitches({ ranks: true, leaderboards: false });

    it('asks the server only for the Hall of Fame', async () => {
      answer(HALL, BOARDS);
      await renderPage();
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('Top sellers')).toBeNull();
    });
  });
});

describe('Hall of Fame page with ranks switched off', () => {
  withTrustSwitches({ ranks: false });

  it('is not found, and asks the server nothing', async () => {
    global.fetch = jest.fn();
    await renderPage();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Hall of Fame' })).toBeNull();
  });
});
