import React from 'react';
import { Route } from 'react-router-dom';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';

import messages from '../../translations/en.json';
import { ShelfCardLink } from '../../components/CapeSwapFirsts/ShelfCard';
import { ShelfCardPageComponent, loadShelfCards } from './ShelfCardPage';

const { screen, userEvent, waitFor, within } = testingLibrary;
const { UUID } = sdkTypes;

const A = '00000000-0000-4000-8000-0000000000f1';
const B = '00000000-0000-4000-8000-0000000000f2';
const currentUser = {
  id: new UUID('00000000-0000-4000-8000-0000000000b1'),
  type: 'currentUser',
  attributes: { profile: { displayName: 'shelfhero' } },
};
const cards = [
  {
    id: A,
    name: 'Batman premium format',
    line: 'Arkham',
    year: 2019,
    edition: { number: 123, size: 1000 },
    editionText: '',
  },
  { id: B, name: 'Amazing Fantasy 15', line: '', year: null, edition: null, editionText: '' },
];

const renderWithAddress = (options = {}) =>
  render(
    <Route
      path="*"
      render={() => (
        <>
          <ShelfCardPageComponent loader={() => () => Promise.resolve(cards)} staticContext={{}} />
          <Route render={({ location }) => <p data-testid="at">{location.search}</p>} />
        </>
      )}
    />,
    {
      messages,
      initialState: { user: { currentUser } },
      ...options,
    }
  );

describe('Shelf Card (19) page', () => {
  it('with no order picked yet: the picker, and no card', async () => {
    const { container } = render(
      <ShelfCardPageComponent loader={() => () => Promise.resolve(cards)} staticContext={{}} />,
      { messages, initialState: { user: { currentUser } } }
    );
    expect(
      await screen.findByRole('group', { name: 'Cards on this sheet: 0 of 10' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print the card' })).toBeDisabled();
    expect(container.querySelector('section')).toBeNull();
  });

  it('adds cards to the sheet, kept in the address, with name, line, year, edition and @handle', async () => {
    const user = userEvent.setup();
    renderWithAddress();
    await user.click(await screen.findByRole('checkbox', { name: 'Batman premium format' }));
    await waitFor(() => expect(screen.getByTestId('at')).toHaveTextContent(`?orders=${A}`));
    const sheet = screen.getByRole('region', { name: 'The cards, as they print' });
    expect(sheet).toHaveTextContent('Batman premium format');
    expect(sheet).toHaveTextContent('Arkham · 2019');
    expect(sheet).toHaveTextContent('No. 123 of 1,000');
    expect(sheet).toHaveTextContent('From the collection of @shelfhero');
    expect(sheet).toHaveTextContent('CapeSwap');

    await user.click(screen.getByRole('checkbox', { name: 'Amazing Fantasy 15' }));
    await waitFor(() => expect(screen.getByTestId('at')).toHaveTextContent(`?orders=${A},${B}`));
    expect(screen.getByRole('button', { name: 'Print the sheet' })).toBeEnabled();
    expect(
      within(screen.getByRole('region', { name: 'The cards, as they print' })).getAllByText(
        /From the collection of/
      )
    ).toHaveLength(2);

    window.print = jest.fn();
    await user.click(screen.getByRole('button', { name: 'Print the sheet' }));
    expect(window.print).toHaveBeenCalled();
  });

  it('is "not found" while switched off', async () => {
    const loader = jest.fn();
    render(<ShelfCardPageComponent loader={loader} staticContext={{}} />, {
      messages,
      initialState: {
        user: { currentUser },
        capeswapFirsts: { switches: { shelfCard: false } },
      },
    });
    expect(await screen.findByText("Sorry, we couldn't find that page.")).toBeInTheDocument();
    expect(loader).not.toHaveBeenCalled();
  });

  it('reads delivered orders with their listing, with the buyer’s own account', async () => {
    const sdk = {
      transactions: {
        query: jest.fn(() =>
          Promise.resolve({
            data: {
              data: [
                {
                  id: new UUID(A),
                  type: 'transaction',
                  attributes: { lastTransition: 'transition/mark-delivered' },
                  relationships: {
                    listing: {
                      data: {
                        id: new UUID('00000000-0000-4000-8000-0000000000e1'),
                        type: 'listing',
                      },
                    },
                  },
                },
              ],
              included: [
                {
                  id: new UUID('00000000-0000-4000-8000-0000000000e1'),
                  type: 'listing',
                  attributes: { title: 'Batman premium format', publicData: { releaseYear: 2019 } },
                },
              ],
            },
          })
        ),
      },
    };
    const result = await loadShelfCards()(null, null, sdk);
    expect(sdk.transactions.query.mock.calls[0][0]).toMatchObject({ only: 'order' });
    expect(result.map(c => c.name)).toEqual(['Batman premium format']);
  });
});

describe('Shelf Card (19): the link on the order page', () => {
  it('"Print your shelf card" for the buyer once delivered', () => {
    render(
      <ShelfCardLink transactionId={A} transactionRole="customer" processState="delivered" />,
      {
        messages,
      }
    );
    expect(screen.getByRole('link', { name: 'Print your shelf card' })).toHaveAttribute(
      'href',
      `/shelf-cards?orders=${A}`
    );
  });

  it('not before delivery, not for the seller, and not while switched off', () => {
    const cases = [
      render(
        <ShelfCardLink transactionId={A} transactionRole="customer" processState="purchased" />,
        { messages }
      ),
      render(
        <ShelfCardLink transactionId={A} transactionRole="provider" processState="delivered" />,
        { messages }
      ),
      render(
        <ShelfCardLink transactionId={A} transactionRole="customer" processState="delivered" />,
        {
          messages,
          initialState: { capeswapFirsts: { switches: { shelfCard: false } } },
        }
      ),
    ];
    cases.forEach(({ container }) => expect(container).toBeEmptyDOMElement());
  });
});
