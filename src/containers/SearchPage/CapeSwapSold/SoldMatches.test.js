/**
 * CapeSwap pre-launch fix 2: the sold items under an empty search, on their own. The whole
 * search page with them is tested in SoldOnSearchPage.test.js.
 * In tests a message shows as its own name, unless the real English is handed in.
 */
import React from 'react';
import '@testing-library/jest-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  getDefaultConfiguration,
  getRouteConfiguration,
} from '../../../util/testHelpers';
import messages from '../../../translations/en.json';
import { useSoldItems } from '../../../util/capeswapPriceCheck';

import SoldMatches, { MAX_SOLD_MATCHES } from './SoldMatches';

jest.mock('../../../util/capeswapPriceCheck', () => ({
  ...jest.requireActual('../../../util/capeswapPriceCheck'),
  useSoldItems: jest.fn(),
}));

const { useSoldItems: realUseSoldItems } = jest.requireActual('../../../util/capeswapPriceCheck');

const { screen, within, waitFor } = testingLibrary;

const config = getDefaultConfiguration();
const routeConfiguration = getRouteConfiguration(config.layout);
const PRICE_CHECK_ON = { capeswapBuying: { switches: { buyerPriceCheck: true } } };

const item = (title, changes = {}) => ({
  title,
  category: 'comics',
  universe: 'marvel',
  facts: { condition: 'very-good' },
  amount: 5500,
  soldOn: '2026-12-17',
  photoUrl: null,
  ...changes,
});
const answer = (items, changes = {}) =>
  useSoldItems.mockReturnValue({
    loading: false,
    failed: false,
    items,
    page: 1,
    pages: 1,
    total: items.length,
    ...changes,
  });

const show = (search = '', options = {}) => {
  const { show: shown = true, state = PRICE_CHECK_ON, ...rest } = options;
  return render(
    <SoldMatches
      show={shown}
      location={{ pathname: '/s', search }}
      routeConfiguration={routeConfiguration}
      config={config}
    />,
    { initialState: state, config, routeConfiguration, ...rest }
  );
};
const block = () => screen.queryByTestId('capeswap-sold-matches');
const lastAsk = () => useSoldItems.mock.calls[useSoldItems.mock.calls.length - 1][0];

describe('SoldMatches: sold items under an empty search', () => {
  beforeEach(() => answer([item('Amazing Spider-Man #300')]));
  afterEach(() => useSoldItems.mockReset());

  it('asks with the category, universe, condition and words of the search, and nothing else', () => {
    show(
      '?keywords=spider%20man&pub_categoryLevel1=comics&pub_universe=has_any%3Amarvel%2Cdc' +
        '&pub_condition=good&price=10%2C50&sort=price&page=7&pub_gradingCompany=cgc'
    );
    expect(lastAsk()).toEqual({
      category: 'comics',
      universe: 'marvel,dc',
      condition: 'good',
      keywords: 'spider man',
      page: '',
      limit: `${MAX_SOLD_MATCHES}`,
    });
    expect(MAX_SOLD_MATCHES).toBe(4);
  });

  it('shows the heading, the line and a sold card with its price and day', () => {
    show('?keywords=spider', { messages });
    const section = screen.getByRole('region', { name: 'Recently sold on CapeSwap' });
    expect(
      within(section).getByText(
        'These match your category, universe, condition and search words. They already sold, so they are not for sale.'
      )
    ).toBeInTheDocument();
    expect(
      within(section).getByRole('heading', { level: 3, name: 'Amazing Spider-Man #300' })
    ).toBeInTheDocument();
    expect(within(section).getByText('Sold for $55')).toBeInTheDocument();
    expect(within(section).getByText('Sold Dec 17, 2026')).toBeInTheDocument();
    expect(within(section).getByText('Sold')).toBeInTheDocument();
  });

  it('says only that they sold when the search had nothing the sold items follow', () => {
    show('?price=10%2C50&sort=price', { messages });
    expect(screen.getByText('These already sold, so they are not for sale.')).toBeInTheDocument();
    expect(screen.queryByText(/These match your/)).toBeNull();
  });

  it('never claims a seller or an item is anything more than sold', () => {
    show('?keywords=spider', { messages });
    expect(block().textContent).not.toMatch(/authentic|verified|official|licensed|guaranteed/i);
  });

  it('links to every sold item of the same search when there are more, in plain words', () => {
    answer([1, 2, 3, 4].map(n => item(`Sold ${n}`)), { total: 31 });
    show('?keywords=spider&page=2&pub_universe=marvel', { messages });
    const link = screen.getByRole('link', { name: 'See all 31 sold items' });
    expect(link).toHaveAttribute('href', '/s?keywords=spider&pub_universe=marvel&sold=1');
  });

  it('has no link when everything that sold is already shown', () => {
    answer([item('Only one')], { total: 1 });
    show('?keywords=spider', { messages });
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('never shows more than 4, whatever the server sends', () => {
    answer([1, 2, 3, 4, 5, 6, 7].map(n => item(`Sold ${n}`)));
    show('?keywords=sold');
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(4);
    expect(screen.queryByText('Sold 5')).toBeNull();
  });

  it('is a list, for a screen reader', () => {
    answer([item('One'), item('Two')]);
    show('?keywords=o');
    expect(within(block()).getAllByRole('listitem')).toHaveLength(2);
  });

  it.each([
    ['the search found something', { show: false }],
    ['Price Check is off', { state: { capeswapBuying: { switches: {} } } }],
    [
      'the visitor has Family Mode on',
      {
        state: {
          ...PRICE_CHECK_ON,
          capeswapFirsts: { switches: { familyMode: true }, familyMode: true },
        },
      },
    ],
  ])('shows and asks nothing when %s', (name, options) => {
    show('?keywords=spider', options);
    expect(block()).not.toBeInTheDocument();
    expect(lastAsk()).toBeNull();
  });

  it.each([
    ['they are still loading', { loading: true, items: [] }],
    ['they are loading again and old ones are still held', { loading: true }],
    ['none fit', { items: [], total: 0 }],
    ['they can not be read', { failed: true }],
    ['the answer has no list', { items: undefined }],
  ])('shows nothing when %s', (name, changes) => {
    answer([item('Amazing Spider-Man #300')], changes);
    const { container } = show('?keywords=spider');
    expect(container).toBeEmptyDOMElement();
  });

  describe('with the real request to this site’s server', () => {
    const realFetch = window.fetch;
    afterEach(() => {
      window.fetch = realFetch;
    });
    const serverAnswers = body => {
      window.fetch = jest.fn(() =>
        Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
      );
    };

    it('asks for the newest 4 of the search, once, and shows them when they arrive', async () => {
      useSoldItems.mockImplementation(realUseSoldItems);
      serverAnswers({
        ok: true,
        available: true,
        items: [item('LEGO Daily Bugle 76178')],
        page: 1,
        pages: 1,
        total: 1,
      });
      show('?keywords=lego&pub_universe=marvel&page=3', { messages });
      // Nothing while they load
      expect(block()).not.toBeInTheDocument();
      expect(await screen.findByText('LEGO Daily Bugle 76178')).toBeInTheDocument();
      expect(window.fetch).toHaveBeenCalledTimes(1);
      const asked = window.fetch.mock.calls[0][0];
      expect(asked).toContain('/api/capeswap/price-check/sold?');
      const params = new URLSearchParams(asked.split('?')[1]);
      expect(params.get('keywords')).toBe('lego');
      expect(params.get('universe')).toBe('marvel');
      expect(params.get('limit')).toBe('4');
      expect(params.get('page')).toBe(null);
    });

    it('stays quiet when the server can not answer', async () => {
      useSoldItems.mockImplementation(realUseSoldItems);
      window.fetch = jest.fn(() => Promise.reject(new Error('offline')));
      const { container } = show('?keywords=lego');
      await waitFor(() => expect(window.fetch).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(container).toBeEmptyDOMElement());
    });

    it('stays quiet when sold items are not available on this server', async () => {
      useSoldItems.mockImplementation(realUseSoldItems);
      serverAnswers({ ok: true, available: false, items: [], page: 1, pages: 1, total: 0 });
      const { container } = show('?keywords=lego');
      await waitFor(() => expect(window.fetch).toHaveBeenCalledTimes(1));
      expect(container).toBeEmptyDOMElement();
    });

    it('asks the server nothing when the search found something', () => {
      useSoldItems.mockImplementation(realUseSoldItems);
      serverAnswers({ ok: true, available: true, items: [item('X')], total: 1 });
      show('?keywords=lego', { show: false });
      expect(window.fetch).not.toHaveBeenCalled();
    });
  });
});
