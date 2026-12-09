import React from 'react';
import { Route } from 'react-router-dom';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { historyPrefillOf } from '../../util/capeswapHistory';

import messages from '../../translations/en.json';
import { HistoryPanel, SellThisAgain } from './CapeSwapHistory';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
const NEW = '00000000-0000-4000-8000-0000000000e2';
const listingFields = [
  {
    key: 'condition',
    scope: 'public',
    enumOptions: [
      { option: 'new-sealed', label: 'New, sealed' },
      { option: 'like-new', label: 'Like new' },
    ],
  },
  { key: 'brand', scope: 'public' },
  { key: 'secretNote', scope: 'private' },
];
const orderListing = {
  id: { uuid: '00000000-0000-4000-8000-0000000000e1' },
  type: 'listing',
  attributes: {
    title: 'Batman premium format',
    publicData: {
      listingType: 'sell-item',
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      categoryLevel1: 'statues',
      brand: 'Any brand',
      condition: 'like-new',
      editionNumber: 123,
      editionSize: 1000,
      releaseYear: 2019,
      retailPrice: 235,
      careBadges: ['smoke-free'],
      boxFlaws: [{ spot: 'corner' }],
      shippingPriceInSubunitsOneItem: 2500,
    },
  },
};
const answer = body =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ...body }) });

afterEach(() => {
  delete window.fetch;
});

describe('CapeSwap History (17): what the new listing starts with', () => {
  it('the item’s title, type, categories, fields and edition number, not the earlier seller’s words', () => {
    expect(historyPrefillOf(orderListing, listingFields, 'categoryLevel')).toEqual({
      title: 'Batman premium format',
      publicData: {
        listingType: 'sell-item',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
        categoryLevel1: 'statues',
        brand: 'Any brand',
        editionNumber: 123,
        editionSize: 1000,
        releaseYear: 2019,
        retailPrice: 235,
      },
    });
  });
});

describe('CapeSwap History (17): Sell this on CapeSwap', () => {
  const renderSell = (props = {}, options = {}) =>
    render(
      <>
        <SellThisAgain
          transactionId={TX}
          transactionRole="customer"
          processState="completed"
          listing={orderListing}
          listingFields={listingFields}
          categoryKey="categoryLevel"
          {...props}
        />
        <Route path="*" render={({ location }) => <p data-testid="at">{location.pathname}</p>} />
      </>,
      { messages, ...options }
    );

  it('makes a draft with the item’s details, links its history and opens it', async () => {
    const user = userEvent.setup();
    const createDraft = jest.fn(() => Promise.resolve(NEW));
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() => answer({ listingId: null, state: null }))
      .mockImplementationOnce(() => answer({ history: [] }));
    renderSell({ createDraft });
    await user.click(screen.getByRole('button', { name: 'Sell this on CapeSwap' }));
    await waitFor(() =>
      expect(screen.getByTestId('at')).toHaveTextContent(
        `/l/batman-premium-format/${NEW}/draft/details`
      )
    );
    expect(createDraft.mock.calls[0][0].title).toBe('Batman premium format');
    expect(createDraft.mock.calls[0][0].images).toBeUndefined();
    expect(JSON.parse(window.fetch.mock.calls[1][1].body)).toEqual({
      transactionId: TX,
      listingId: NEW,
    });
  });

  it('goes back to the listing already made from this order', async () => {
    const user = userEvent.setup();
    const createDraft = jest.fn();
    window.fetch = jest.fn(() => answer({ listingId: NEW, state: 'published' }));
    renderSell({ createDraft });
    await user.click(screen.getByRole('button', { name: 'Sell this on CapeSwap' }));
    await waitFor(() =>
      expect(screen.getByTestId('at')).toHaveTextContent(`/l/batman-premium-format/${NEW}`)
    );
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('says so when it fails, and links the same draft on the next try', async () => {
    const user = userEvent.setup();
    const createDraft = jest.fn(() => Promise.resolve(NEW));
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() => answer({ listingId: null }))
      .mockImplementationOnce(() =>
        Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ ok: false }) })
      )
      .mockImplementationOnce(() => answer({ listingId: null }))
      .mockImplementationOnce(() => answer({ history: [] }));
    renderSell({ createDraft });
    await user.click(screen.getByRole('button', { name: 'Sell this on CapeSwap' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("That didn't work.");
    await user.click(screen.getByRole('button', { name: 'Sell this on CapeSwap' }));
    await waitFor(() => expect(screen.getByTestId('at')).toHaveTextContent('/draft/details'));
    expect(createDraft).toHaveBeenCalledTimes(1);
  });

  it('only for the buyer of a completed order, and not while switched off', () => {
    const off = { initialState: { capeswapFirsts: { switches: { capeswapHistory: false } } } };
    [
      renderSell({ transactionRole: 'provider' }),
      renderSell({ processState: 'received' }),
      renderSell({ listing: { ...orderListing, attributes: { deleted: true } } }),
      renderSell({}, off),
    ].forEach(() => null);
    expect(screen.queryByRole('button', { name: 'Sell this on CapeSwap' })).not.toBeInTheDocument();
  });
});

describe('CapeSwap History (17): the listing page panel', () => {
  const listingWith = (publicData, history) => ({
    attributes: { publicData, metadata: { history } },
  });
  const history = [
    { monthYear: '2025-06', conditionThen: 'new-sealed', editionNumber: 123 },
    { monthYear: '2027-02', conditionThen: 'like-new', editionNumber: 123 },
  ];

  it('one line per earlier sale, newest first, with no prices or usernames', () => {
    render(
      <HistoryPanel
        listing={listingWith({ editionNumber: 123 }, history)}
        listingFields={listingFields}
      />,
      { messages }
    );
    expect(screen.getByRole('heading', { name: 'CapeSwap History' })).toBeInTheDocument();
    const items = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(items).toEqual([
      'Sold on CapeSwap in Feb 2027 · Like new then · same edition number',
      'Sold on CapeSwap in Jun 2025 · New, sealed then · same edition number',
    ]);
  });

  it('"Edition number changed" when the listing gives another number', () => {
    render(
      <HistoryPanel
        listing={listingWith({ editionNumber: 124 }, history.slice(1))}
        listingFields={listingFields}
      />,
      { messages }
    );
    expect(screen.getByRole('listitem')).toHaveTextContent(
      'Sold on CapeSwap in Feb 2027 · Like new then · Edition number changed'
    );
  });

  it('nothing without history, or while switched off', () => {
    const empty = render(<HistoryPanel listing={listingWith({}, [])} />, { messages });
    expect(empty.container).toBeEmptyDOMElement();
    const off = render(<HistoryPanel listing={listingWith({}, history)} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { capeswapHistory: false } } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });
});
