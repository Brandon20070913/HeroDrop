import React from 'react';
import '@testing-library/jest-dom';

import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../../../util/testHelpers';
import { createCurrentUser } from '../../../../util/testData';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { postJson } from '../../../../util/capeswapOneTap';
import messages from '../../../../translations/en.json';

import ShippingHelper from './ShippingHelper';

jest.mock('../../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));
jest.mock('../../../../util/capeswapShipping', () => ({
  ...jest.requireActual('../../../../util/capeswapShipping'),
  rememberShipping: () => () => Promise.resolve(),
}));

const { screen, waitFor, userEvent } = testingLibrary;
const { Money, UUID } = sdkTypes;

const listing = cents => ({
  id: new UUID('listing-1'),
  attributes: { price: new Money(cents, 'USD') },
});

describe('ShippingHelper', () => {
  it('fills in the AI box and weight, shows the estimate, and uses it only on tap', async () => {
    postJson.mockResolvedValue({ ok: true, box: 'medium', weightPounds: 2.4, why: 'Padded box.' });
    const applied = [];
    render(<ShippingHelper listing={listing(4000)} onApply={c => applied.push(c)} />);
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.shippingHelper.button' }));
    await waitFor(() => expect(screen.getByText('Padded box.')).toBeInTheDocument());
    expect(screen.getByLabelText('HeroDrop.shippingHelper.weightLabel')).toHaveValue(2.4);
    expect(applied).toEqual([]);
    expect(screen.queryByText('HeroDrop.shippingHelper.overLimit')).toBe(null);
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.shippingHelper.use' }));
    expect(applied).toEqual([1800]);
  });

  it('reminds about signature and insurance over $500, and works without the AI', async () => {
    postJson.mockResolvedValue({ ok: false, error: 'busy' });
    const applied = [];
    render(<ShippingHelper listing={listing(65000)} onApply={c => applied.push(c)} />);
    expect(screen.getByText('HeroDrop.shippingHelper.overLimit')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.shippingHelper.button' }));
    await waitFor(() =>
      expect(screen.getByText('HeroDrop.shippingHelper.pickYourself')).toBeInTheDocument()
    );
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.shippingHelper.use' }));
    // Medium box, 1 lb: $14, plus $3.50 signature and $7 insurance, rounded up
    expect(applied).toEqual([2500]);
  });
});

describe('ShippingHelper with CapeSwap labels on', () => {
  const SHIP_FROM = {
    name: 'Sam Seller',
    street1: '215 CLAYTON ST',
    city: 'SAN FRANCISCO',
    state: 'CA',
    zip: '94117',
    phone: '4155550100',
  };
  const ESTIMATE = {
    cents: 845,
    carrier: 'usps',
    service: 'Priority Mail',
    days: 2,
    place: 'maine',
    extras: null,
    key: '14x10x4|2|0|94117',
    at: '2026-12-15T12:00:00.000Z',
  };

  const seller = privateData => {
    const user = createCurrentUser('seller-1');
    return {
      ...user,
      attributes: { ...user.attributes, profile: { ...user.attributes.profile, privateData } },
    };
  };
  const ownListing = (cents, privateData = {}) => ({
    id: new UUID('listing-1'),
    attributes: { price: new Money(cents, 'USD'), privateData },
  });
  const renderHelper = ({
    labelsOn = true,
    privateData = { capeswapShipFrom: SHIP_FROM },
    listing = ownListing(4000),
    onApply = () => false,
  } = {}) =>
    render(<ShippingHelper listing={listing} onApply={onApply} />, {
      messages,
      routeConfiguration: getRouteConfiguration(),
      initialState: {
        capeswapLabels: { on: labelsOn },
        user: { currentUser: seller(privateData) },
      },
    });

  const answer = body =>
    Promise.resolve({
      ok: body.ok !== false,
      status: body.ok === false ? 409 : 200,
      json: () => Promise.resolve(body),
    });
  const estimateCalls = () =>
    (window.fetch?.mock?.calls || []).filter(c => `${c[0]}`.includes('/labels/estimate'));

  afterEach(() => {
    delete window.fetch;
  });

  it('prices the suggested box with a CapeSwap label, once, and uses it with the box', async () => {
    postJson.mockResolvedValue({ ok: true, box: 'flatFigure', weightPounds: 2, why: 'Flat.' });
    window.fetch = jest.fn(() => answer({ ok: true, estimate: ESTIMATE }));
    const applied = [];
    renderHelper({
      onApply: (cents, parcel) => {
        applied.push([cents, parcel]);
        return true;
      },
    });
    // Nothing asked when the page opens
    expect(estimateCalls()).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Suggest box and weight' }));
    await waitFor(() => expect(screen.getByText('CapeSwap label: $8.45')).toBeInTheDocument());
    expect(screen.getByText('USPS Priority Mail, about 2 days, to Maine.')).toBeInTheDocument();
    expect(screen.getByText(/Alaska and Hawaii can cost more/)).toBeInTheDocument();
    expect(screen.queryByText(/Carrier prices vary/)).toBe(null);
    expect(estimateCalls()).toHaveLength(1);
    expect(JSON.parse(estimateCalls()[0][1].body)).toEqual({
      listingId: 'listing-1',
      lengthIn: 14,
      widthIn: 10,
      heightIn: 4,
      weightLb: '2',
    });
    await userEvent.click(screen.getByRole('button', { name: 'Use this price' }));
    expect(applied).toEqual([[845, { lengthIn: 14, widthIn: 10, heightIn: 4, weightLb: 2 }]]);
    expect(screen.getByText(/with the box size and weight/)).toBeInTheDocument();
  });

  it('shows a price saved on the listing without asking again, and asks only on tap for a new box', async () => {
    window.fetch = jest.fn(() =>
      answer({ ok: true, estimate: { ...ESTIMATE, cents: 1210, key: '14x10x4|3|0|94117' } })
    );
    renderHelper({
      listing: ownListing(4000, { capeswapShippingEstimate: ESTIMATE }),
      privateData: {
        capeswapShipFrom: SHIP_FROM,
        capeswapShipping: { box: 'flatFigure', weightPounds: 2 },
      },
    });
    expect(screen.getByText('CapeSwap label: $8.45')).toBeInTheDocument();
    const weight = screen.getByLabelText('Packed weight (lb)');
    await userEvent.clear(weight);
    await userEvent.type(weight, '3');
    expect(estimateCalls()).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Get CapeSwap label price' }));
    await waitFor(() => expect(screen.getByText('CapeSwap label: $12.10')).toBeInTheDocument());
    expect(estimateCalls()).toHaveLength(1);
  });

  it('falls back to the rate table when the label price cannot be had', async () => {
    window.fetch = jest.fn(() => answer({ ok: false, error: 'bad-request', reason: 'no-rates' }));
    renderHelper({
      privateData: {
        capeswapShipFrom: SHIP_FROM,
        capeswapShipping: { box: 'medium', weightPounds: 1 },
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Get CapeSwap label price' }));
    await waitFor(() =>
      expect(screen.getByText(/couldn't get a price right now/)).toBeInTheDocument()
    );
    expect(screen.getByText('Estimate: $14.00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use this price' })).toBeEnabled();
  });

  it('without a Ship from address, shows the rate table and links to the Ship from page', () => {
    window.fetch = jest.fn();
    renderHelper({ privateData: {} });
    expect(screen.getByRole('link', { name: 'Ship from address' })).toHaveAttribute(
      'href',
      '/account/ship-from'
    );
    expect(screen.getByText(/Carrier prices vary/)).toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it("prices the seller's own box size from the rate table while labels are off", async () => {
    const applied = [];
    renderHelper({
      labelsOn: false,
      onApply: (cents, parcel) => {
        applied.push([cents, parcel]);
        return false;
      },
    });
    await userEvent.selectOptions(screen.getByLabelText('Box'), 'custom');
    expect(screen.getByRole('button', { name: 'Use this price' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Length (in)'), '19');
    await userEvent.type(screen.getByLabelText('Width (in)'), '15');
    await userEvent.type(screen.getByLabelText('Height (in)'), '5');
    const weight = screen.getByLabelText('Packed weight (lb)');
    await userEvent.clear(weight);
    await userEvent.type(weight, '3');
    // Fits the flat LEGO box: $22 for the first pound, $2.50 for each of the next two
    expect(screen.getByText('Estimate: $27.00')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use this price' }));
    expect(applied).toEqual([[2700, { lengthIn: 19, widthIn: 15, heightIn: 5, weightLb: 3 }]]);
    expect(screen.getByText('Filled in below. Check it before you save.')).toBeInTheDocument();
  });
});
