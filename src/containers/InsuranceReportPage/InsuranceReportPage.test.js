import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import { reportRowsOf } from '../../util/capeswapInsurance';

import messages from '../../translations/en.json';
import CollectionValue from '../ProfilePage/CollectionValue';
import { InsuranceReportPageComponent, loadReport } from './InsuranceReportPage';

const { screen, userEvent, within } = testingLibrary;
const { Money, UUID } = sdkTypes;

const USER = '00000000-0000-4000-8000-0000000000b1';
const T1 = '00000000-0000-4000-8000-0000000000f1';
const currentUser = {
  id: new UUID(USER),
  type: 'currentUser',
  attributes: { profile: { firstName: 'Sam', lastName: 'Reed', displayName: 'Sam R' } },
};
const item = (id, title, priv = {}, pub = {}) => ({
  id: new UUID(id),
  type: 'ownListing',
  attributes: {
    title,
    state: 'published',
    publicData: { listingType: 'capeswap-collection', ...pub },
    privateData: priv,
  },
  images: [],
});
const rows = reportRowsOf([
  item(
    '00000000-0000-4000-8000-0000000000c1',
    'Batman premium format',
    {
      paidPrice: { amount: 45000, currency: 'USD' },
      itemIdentity: { line: 'Arkham', edition: '123/1000' },
      releaseYear: 2019,
      capeswapOrder: { id: T1, listingId: 'l1', receiptOnFile: true },
      valueSource: 'capeswap',
      capeswapUsed: { amount: 52000, currency: 'USD', sales: 4, updatedAt: '2026-12-01' },
    },
    { collectionCondition: 'like-new' }
  ),
  item('00000000-0000-4000-8000-0000000000c2', 'Comic run', {
    estimatedValue: { amount: 12000, currency: 'USD' },
  }),
]);

const signedIn = { user: { currentUser } };
const renderPage = (loaderValue, options = {}) =>
  render(
    <InsuranceReportPageComponent
      loader={() => () => Promise.resolve(loaderValue)}
      staticContext={{}}
    />,
    { messages, initialState: signedIn, ...options }
  );

describe('Insurance Report (18) page', () => {
  it('shows the owner’s name, the date, the totals, a row per item and the footer', async () => {
    renderPage({ rows, orderPhotos: {}, added: 1 });
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Collection insurance report' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Owner')).toHaveValue('Sam Reed');
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 thing you bought on CapeSwap was added to your collection. What you paid stays private.'
    );

    const totals = screen.getByText('Items').closest('dl');
    expect(totals).toHaveTextContent('Items2');
    expect(totals).toHaveTextContent('Paid$450');
    expect(totals).toHaveTextContent('Value$640');

    const [, first, second] = screen.getAllByRole('row');
    const cells = within(first)
      .getAllByRole('cell')
      .map(c => c.textContent);
    expect(within(first).getByRole('rowheader')).toHaveTextContent('Batman premium format');
    expect(cells).toEqual([
      '',
      'Arkham',
      '2019',
      '123/1000',
      expect.any(String),
      '$450',
      '$520CapeSwap value',
      'Yes',
      '00000000',
    ]);
    const secondCells = within(second)
      .getAllByRole('cell')
      .map(c => c.textContent);
    expect(secondCells.slice(1)).toEqual(['—', '—', '—', '—', '—', '$120Your estimate', 'No', '—']);
    expect(
      screen.getByText(
        'Values are estimates, not an appraisal. Keep a copy somewhere outside your home.'
      )
    ).toBeInTheDocument();
  });

  it('lets the owner change the name before printing', async () => {
    const user = userEvent.setup();
    renderPage({ rows, orderPhotos: {}, added: 0 });
    const input = await screen.findByLabelText('Owner');
    await user.clear(input);
    await user.type(input, 'Sam and Alex Reed');
    expect(input).toHaveValue('Sam and Alex Reed');
    window.print = jest.fn();
    await user.click(screen.getByRole('button', { name: 'Print or save as PDF' }));
    expect(window.print).toHaveBeenCalled();
  });

  it('is "not found" while switched off', async () => {
    const loader = jest.fn();
    render(<InsuranceReportPageComponent loader={loader} staticContext={{}} />, {
      messages,
      initialState: {
        ...signedIn,
        capeswapFirsts: { switches: { insuranceReport: false } },
      },
    });
    expect(await screen.findByText("Sorry, we couldn't find that page.")).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Collection insurance report' })).toBeNull();
    expect(loader).not.toHaveBeenCalled();
  });
});

describe('Insurance Report (18): adding what was bought here', () => {
  it('adds completed orders not in the collection, with the price paid in private data', async () => {
    const orderListing = {
      id: new UUID('00000000-0000-4000-8000-0000000000e1'),
      type: 'listing',
      attributes: {
        title: 'Batman premium format',
        publicData: { listingType: 'sell-item', condition: 'like-new' },
        metadata: {},
      },
      relationships: { images: { data: [] } },
    };
    const tx = {
      id: new UUID(T1),
      type: 'transaction',
      attributes: {
        lastTransition: 'transition/auto-complete',
        metadata: {},
        lineItems: [
          {
            code: 'line-item/item',
            includeFor: ['customer', 'provider'],
            lineTotal: new Money(45000, 'USD'),
          },
        ],
      },
      relationships: { listing: { data: { id: orderListing.id, type: 'listing' } } },
    };
    const created = {
      id: new UUID('00000000-0000-4000-8000-0000000000c9'),
      type: 'ownListing',
      attributes: {
        title: 'Batman premium format',
        state: 'published',
        publicData: { listingType: 'capeswap-collection' },
        privateData: {
          paidPrice: { amount: 45000, currency: 'USD' },
          capeswapOrder: { id: T1, listingId: orderListing.id.uuid, receiptOnFile: false },
        },
      },
      relationships: { images: { data: [] } },
    };
    const sdk = {
      ownListings: {
        query: jest.fn(() => Promise.resolve({ data: { data: [], included: [] } })),
        create: jest.fn(() => Promise.resolve({ data: { data: created, included: [] } })),
      },
      transactions: {
        query: jest.fn(() => Promise.resolve({ data: { data: [tx], included: [orderListing] } })),
      },
    };
    const config = {
      layout: { listingImage: { aspectWidth: 1, aspectHeight: 1, variantPrefix: 'listing-card' } },
      categoryConfiguration: { key: 'categoryLevel' },
    };
    const value = await loadReport(config)(null, null, sdk);
    expect(sdk.transactions.query.mock.calls[0][0]).toMatchObject({ only: 'order' });
    const [params] = sdk.ownListings.create.mock.calls[0];
    expect(params.publicData).toEqual({
      listingType: 'capeswap-collection',
      collectionCondition: 'like-new',
    });
    expect(params.privateData.paidPrice).toEqual({ amount: 45000, currency: 'USD' });
    expect(JSON.stringify(params.publicData)).not.toMatch(/45000|paid/i);
    expect(value.added).toBe(1);
    expect(value.rows.map(r => r.name)).toEqual(['Batman premium format']);
  });
});

describe('Insurance Report (18): the link on the collection', () => {
  const renderCard = options =>
    render(
      <CollectionValue items={[]} history={[]} onAddItem={() => {}} onSelectCategory={() => {}} />,
      { messages, ...options }
    );

  it('"Download insurance report" for the owner', () => {
    renderCard();
    expect(screen.getByRole('link', { name: 'Download insurance report' })).toHaveAttribute(
      'href',
      '/collection/insurance-report'
    );
  });

  it('is gone while switched off', () => {
    renderCard({ initialState: { capeswapFirsts: { switches: { insuranceReport: false } } } });
    expect(screen.queryByRole('link', { name: 'Download insurance report' })).toBeNull();
  });
});
