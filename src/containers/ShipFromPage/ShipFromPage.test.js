import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';

import ShipFromPage from './ShipFromPage';

const { screen, userEvent, waitFor } = testingLibrary;

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

const callsTo = path => window.fetch.mock.calls.filter(call => `${call[0]}`.includes(path));

const sellerWith = shipFrom => {
  const user = createCurrentUser('seller-1');
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: {
        ...user.attributes.profile,
        privateData: shipFrom ? { capeswapShipFrom: shipFrom } : {},
      },
    },
  };
};

const renderPage = ({ labelsOn = true, currentUser = sellerWith(null) } = {}) =>
  render(<ShipFromPage />, {
    messages,
    routeConfiguration: getRouteConfiguration(),
    initialState: {
      capeswapLabels: { on: labelsOn },
      user: { currentUser, currentUserHasListings: false, sendVerificationEmailInProgress: false },
      auth: { isAuthenticated: !!currentUser },
    },
  });

afterEach(() => {
  delete window.fetch;
});

describe('Ship from (CapeSwap labels, Build 2)', () => {
  it('is not there while CapeSwap labels are off', () => {
    renderPage({ labelsOn: false });
    expect(screen.queryByRole('button', { name: 'Save address' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Street address')).not.toBeInTheDocument();
  });

  it('starts from the saved address and says the label prints it', () => {
    renderPage({
      currentUser: sellerWith({
        name: 'Sam Seller',
        street1: '215 CLAYTON ST',
        street2: '',
        city: 'SAN FRANCISCO',
        state: 'CA',
        zip: '94117',
        phone: '',
        checkedAt: '2026-12-15T10:00:00.000Z',
      }),
    });
    expect(screen.getByRole('heading', { name: 'Ship from' })).toBeInTheDocument();
    expect(
      screen.getByText(
        /Buyers can't see it on CapeSwap, but it's printed on the label\. It must be in the United States\./
      )
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Street address')).toHaveValue('215 CLAYTON ST');
    expect(screen.getByLabelText('State')).toHaveValue('CA');
    expect(document.body.textContent).not.toMatch(/shippo/i);
  });

  it('sends the address to CapeSwap and shows the label company’s answer in plain words', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(url =>
      `${url}`.includes('/api/capeswap/labels/ship-from')
        ? answer({ error: 'bad-request', reason: 'address-not-found' }, 400)
        : answer({})
    );
    renderPage();
    await user.type(screen.getByLabelText('Name'), 'Sam Seller');
    await user.type(screen.getByLabelText('Street address'), '1 Nowhere Lane');
    await user.type(screen.getByLabelText('City'), 'Austin');
    await user.selectOptions(screen.getByLabelText('State'), 'TX');
    await user.type(screen.getByLabelText('ZIP code'), '78701');
    await user.type(screen.getByLabelText('Phone'), '512-555-0100');
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        "We couldn't find that address. Check the street, city, state and ZIP code."
      )
    );
    const sent = JSON.parse(callsTo('/api/capeswap/labels/ship-from')[0][1].body);
    expect(sent).toMatchObject({ street1: '1 Nowhere Lane', state: 'TX', zip: '78701' });
  });

  it('needs a phone, and says the carrier gets it with the account email', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ shipFrom: {} }));
    renderPage();
    expect(
      screen.getByText(/The carrier gets this phone and your account email with each label/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/UPS labels also print the phone, so the buyer may see it on the box\./)
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'Sam Seller');
    await user.type(screen.getByLabelText('Street address'), '215 Clayton St');
    await user.type(screen.getByLabelText('City'), 'San Francisco');
    await user.selectOptions(screen.getByLabelText('State'), 'CA');
    await user.type(screen.getByLabelText('ZIP code'), '94117');
    // No phone: the address can't be saved, and leaving the field empty says why
    expect(screen.getByRole('button', { name: 'Save address' })).toBeDisabled();
    await user.click(screen.getByLabelText('Phone'));
    await user.tab();
    expect(await screen.findByText('Add a 10-digit US phone number.')).toBeInTheDocument();
    expect(callsTo('/api/capeswap/labels/ship-from')).toEqual([]);
    await user.type(screen.getByLabelText('Phone'), '415 555 0100');
    expect(screen.getByRole('button', { name: 'Save address' })).toBeEnabled();
  });

  it('says "Saved" when the address is checked and saved', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ shipFrom: {} }));
    renderPage();
    await user.type(screen.getByLabelText('Name'), 'Sam Seller');
    await user.type(screen.getByLabelText('Street address'), '215 Clayton St');
    await user.type(screen.getByLabelText('City'), 'San Francisco');
    await user.selectOptions(screen.getByLabelText('State'), 'CA');
    await user.type(screen.getByLabelText('ZIP code'), '94117');
    await user.type(screen.getByLabelText('Phone'), '(415) 555-0100');
    await user.click(screen.getByRole('button', { name: 'Save address' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Saved. CapeSwap labels will use this address.'
      )
    );
  });
});
