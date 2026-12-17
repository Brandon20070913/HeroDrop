/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the sold items the search page shows while the
 * "Sold" switch is on. Every sale here is made up for the test only.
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

import SoldResults from './SoldResults';

jest.mock('../../../util/capeswapPriceCheck', () => ({
  ...jest.requireActual('../../../util/capeswapPriceCheck'),
  useSoldItems: jest.fn(),
}));
const { useSoldItems: realUseSoldItems } = jest.requireActual('../../../util/capeswapPriceCheck');

const { screen, userEvent, fireEvent, waitFor, within } = testingLibrary;

const config = getDefaultConfiguration();
const routeConfiguration = getRouteConfiguration(config.layout);
const PRICE_CHECK_ON = { capeswapBuying: { switches: { buyerPriceCheck: true } } };

const ITEMS = [
  {
    title: 'LEGO Daily Bugle 76178',
    category: 'lego-sets',
    universe: 'marvel',
    facts: { condition: 'very-good', box: 'sealed' },
    amount: 5500,
    soldOn: '2026-12-01',
    photoUrl: 'https://sharetribe.imgix.net/made-up/bugle.jpg',
  },
  {
    title: 'Amazing Spider-Man 300',
    category: 'comics',
    universe: 'marvel',
    facts: { condition: 'like-new', gradingCompany: 'cgc', gradeScore: '9.8' },
    amount: 31000,
    soldOn: '2026-11-20',
    photoUrl: null,
  },
  {
    title: 'Batman figure',
    category: 'action-figures',
    universe: 'dc',
    facts: {},
    amount: 1250,
    soldOn: '2026-01-01',
    photoUrl: 'https://sharetribe.imgix.net/made-up/batman.jpg',
  },
];

const answer = (more = {}) => ({
  loading: false,
  failed: false,
  items: ITEMS,
  page: 1,
  pages: 1,
  total: ITEMS.length,
  ...more,
});

const renderSold = (search = '?sold=1') => {
  const history = { push: jest.fn(), replace: jest.fn() };
  const view = render(
    <SoldResults
      location={{ pathname: '/s', search }}
      history={history}
      routeConfiguration={routeConfiguration}
      config={config}
    />,
    { initialState: PRICE_CHECK_ON, routeConfiguration, messages }
  );
  return { history, ...view };
};

const theStatus = () => screen.getByRole('status');
const cards = () => within(screen.getByTestId('capeswap-sold-results')).queryAllByRole('listitem');

describe('sold items on search (Price Check)', () => {
  afterEach(() => {
    useSoldItems.mockReset();
    delete window.fetch;
  });

  it('shows the heading, how many sold, the note and one card for each sold item', () => {
    useSoldItems.mockReturnValue(answer());
    renderSold();
    expect(screen.getByRole('heading', { level: 2, name: 'Sold on CapeSwap' })).toBeInTheDocument();
    expect(theStatus()).toHaveTextContent(
      '3 items sold in the last 12 months. These are not for sale.'
    );
    expect(
      screen.getByText(
        'Sold items follow the category, universe, condition and search words. Other filters are not used here.'
      )
    ).toBeInTheDocument();
    expect(cards()).toHaveLength(3);
    expect(screen.queryByTestId('capeswap-sold-loading')).not.toBeInTheDocument();
  });

  it('says "1 item" for one sale', () => {
    useSoldItems.mockReturnValue(answer({ items: ITEMS.slice(0, 1), total: 1 }));
    renderSold();
    expect(theStatus()).toHaveTextContent(
      '1 item sold in the last 12 months. These are not for sale.'
    );
  });

  it('shows the title, the sold price, the day, the condition and a "Sold" tag on a card', () => {
    useSoldItems.mockReturnValue(answer());
    renderSold();
    const [lego, comic, figure] = cards();

    expect(
      within(lego).getByRole('heading', { level: 3, name: 'LEGO Daily Bugle 76178' })
    ).toBeInTheDocument();
    expect(within(lego).getByText('Sold for $55')).toBeInTheDocument();
    expect(within(lego).getByText('Sold Dec 1, 2026')).toBeInTheDocument();
    expect(within(lego).getByText('Very Good')).toBeInTheDocument();
    // The tag on the photo
    expect(within(lego).getByText('Sold')).toBeInTheDocument();
    const photo = within(lego).getByRole('img', { name: 'LEGO Daily Bugle 76178' });
    expect(photo).toHaveAttribute('src', 'https://sharetribe.imgix.net/made-up/bugle.jpg');
    expect(photo).toHaveAttribute('loading', 'lazy');

    // A graded item says its grade
    expect(within(comic).getByText('Sold for $310')).toBeInTheDocument();
    expect(within(comic).getByText('CGC 9.8')).toBeInTheDocument();
    expect(within(comic).getByText('Sold Nov 20, 2026')).toBeInTheDocument();

    // No condition on record: no condition line. Cents show when there are some. The day is
    // the calendar day the server sent, whatever the visitor's time zone.
    expect(within(figure).getByText('Sold for $12.50')).toBeInTheDocument();
    expect(within(figure).getByText('Sold Jan 1, 2026')).toBeInTheDocument();
    expect(within(figure).queryByText('Very Good')).not.toBeInTheDocument();
  });

  it('never makes a sold card a link, and puts nothing to press on it', () => {
    useSoldItems.mockReturnValue(answer());
    renderSold();
    cards().forEach(card => {
      expect(within(card).queryByRole('link')).not.toBeInTheDocument();
      expect(within(card).queryByRole('button')).not.toBeInTheDocument();
    });
    // The only link is the way back to the items for sale
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('says "No photo" for an item without one, and when the photo does not load', () => {
    useSoldItems.mockReturnValue(answer());
    renderSold();
    const [lego, comic] = cards();
    expect(within(comic).queryByRole('img')).not.toBeInTheDocument();
    expect(within(comic).getByText('No photo')).toBeInTheDocument();

    expect(within(lego).queryByText('No photo')).not.toBeInTheDocument();
    fireEvent.error(within(lego).getByRole('img'));
    expect(within(lego).queryByRole('img')).not.toBeInTheDocument();
    expect(within(lego).getByText('No photo')).toBeInTheDocument();
  });

  it('asks with the category, universe, condition, words and page of the address', () => {
    useSoldItems.mockReturnValue(answer());
    renderSold(
      '?keywords=spider%20man&pub_categoryLevel1=comics&pub_universe=has_any%3Amarvel%2Cdc' +
        '&pub_condition=very-good&price=5%2C100&sold=1&page=2'
    );
    expect(useSoldItems).toHaveBeenCalledWith({
      category: 'comics',
      universe: 'marvel,dc',
      condition: 'very-good',
      keywords: 'spider man',
      page: '2',
    });
  });

  it('holds the grid’s place and says it is loading while the first page loads', () => {
    useSoldItems.mockReturnValue(answer({ loading: true, items: [], total: 0 }));
    renderSold();
    expect(theStatus()).toHaveTextContent('Loading sold items…');
    const waiting = screen.getByTestId('capeswap-sold-loading');
    expect(waiting).toHaveAttribute('aria-hidden', 'true');
    expect(waiting.children).toHaveLength(12);
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('keeps the page before on screen, marked busy, while another page loads', () => {
    useSoldItems.mockReturnValue(answer({ loading: true, page: 1, pages: 3, total: 60 }));
    renderSold('?sold=1&page=2');
    expect(theStatus()).toHaveTextContent('Loading sold items…');
    expect(cards()).toHaveLength(3);
    expect(screen.getByRole('list')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('says so when nothing sold matches', () => {
    useSoldItems.mockReturnValue(answer({ items: [], total: 0 }));
    renderSold('?keywords=nothing&sold=1');
    expect(theStatus()).toHaveTextContent('No sold items match this search yet.');
    expect(cards()).toHaveLength(0);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to items for sale' })).toBeInTheDocument();
  });

  it('says so when the sold items can’t be read', () => {
    useSoldItems.mockReturnValue(answer({ failed: true, items: [], total: 0 }));
    renderSold();
    expect(theStatus()).toHaveTextContent(
      "Sold items can't be shown right now. Try again in a moment."
    );
    expect(cards()).toHaveLength(0);
  });

  it('has no Previous and Next for a single page', () => {
    useSoldItems.mockReturnValue(answer());
    renderSold();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('goes to the next and the previous page through the address’s page number', async () => {
    useSoldItems.mockReturnValue(answer({ page: 2, pages: 3, total: 60 }));
    const { history } = renderSold('?keywords=lego&sold=1&page=2');
    const pager = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(pager).getByText('Page 2 of 3')).toBeInTheDocument();

    await userEvent.click(within(pager).getByRole('button', { name: 'Next' }));
    expect(history.push).toHaveBeenLastCalledWith('/s?keywords=lego&page=3&sold=1');
    // Page 1 has no page number in the address
    await userEvent.click(within(pager).getByRole('button', { name: 'Previous' }));
    expect(history.push).toHaveBeenLastCalledWith('/s?keywords=lego&sold=1');
  });

  it('has no way past the first and the last page', () => {
    useSoldItems.mockReturnValue(answer({ page: 1, pages: 2, total: 30 }));
    const first = renderSold();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    first.unmount();

    // The server answers with its last page when the address asks for one past it
    useSoldItems.mockReturnValue(answer({ page: 2, pages: 2, total: 30 }));
    renderSold('?sold=1&page=9');
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('links back to the items for sale, without sold and the page number', () => {
    useSoldItems.mockReturnValue(answer({ page: 2, pages: 3, total: 60 }));
    renderSold('?keywords=lego&pub_universe=marvel&sold=1&page=2');
    expect(screen.getByRole('link', { name: 'Back to items for sale' })).toHaveAttribute(
      'href',
      '/s?keywords=lego&pub_universe=marvel'
    );
  });

  it('reads the sold items from this site’s server, with the search’s filters', async () => {
    useSoldItems.mockImplementation(realUseSoldItems);
    window.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({ ok: true, available: true, items: ITEMS, page: 1, pages: 1, total: 3 }),
      })
    );
    renderSold('?keywords=lego&pub_universe=has_any%3Amarvel%2Cdc&sold=1');
    expect(theStatus()).toHaveTextContent('Loading sold items…');
    expect(await screen.findByText('Sold for $55')).toBeInTheDocument();
    expect(window.fetch).toHaveBeenCalledTimes(1);
    const asked = window.fetch.mock.calls[0][0];
    expect(asked).toContain('/api/capeswap/price-check/sold?');
    const params = new URLSearchParams(asked.split('?')[1]);
    expect(params.get('universe')).toBe('marvel,dc');
    expect(params.get('keywords')).toBe('lego');
    expect(params.get('category')).toBe(null);
    expect(params.get('page')).toBe(null);
    await waitFor(() => expect(theStatus()).toHaveTextContent('3 items sold'));
  });
});
