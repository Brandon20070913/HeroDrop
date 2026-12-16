import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, createListing } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import messages from '../../translations/en.json';

import LabelCard from './LabelCard';

const { screen, userEvent, waitFor } = testingLibrary;
const { UUID } = sdkTypes;

const TX_ID = new UUID('00000000-0000-4000-8000-0000000000f1');
const SHIP_FROM = {
  name: 'Sam Seller',
  street1: '215 CLAYTON ST',
  street2: '',
  city: 'SAN FRANCISCO',
  state: 'CA',
  zip: '94117',
  phone: '4155550100',
  checkedAt: '2026-12-15T10:00:00.000Z',
};

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

const callsTo = path => (window.fetch?.mock?.calls || []).filter(c => `${c[0]}`.includes(path));
const bodyOf = call => JSON.parse(call[1].body);

const sellerWith = privateData => {
  const user = createCurrentUser('seller-1');
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: { ...user.attributes.profile, privateData },
    },
  };
};

const listingWithBox = createListing('listing-1', {
  publicData: { boxLengthIn: 12, boxWidthIn: 9, boxHeightIn: 2, boxWeightLb: 1.5 },
});

const US_ORDER = {
  deliveryMethod: 'shipping',
  shippingDetails: { address: { country: 'US' } },
};

const renderCard = ({
  labelsOn = true,
  privateData = { capeswapShipFrom: SHIP_FROM },
  metadata = {},
  protectedData = US_ORDER,
  listing = listingWithBox,
  shipsWithTracking = true,
} = {}) =>
  render(
    <LabelCard
      transactionId={TX_ID}
      metadata={metadata}
      protectedData={protectedData}
      listing={listing}
      shipsWithTracking={shipsWithTracking}
    />,
    {
      messages,
      routeConfiguration: getRouteConfiguration(),
      initialState: {
        capeswapLabels: { on: labelsOn },
        user: { currentUser: sellerWith(privateData) },
      },
    }
  );

afterEach(() => {
  delete window.fetch;
});

describe('CapeSwap labels card (Build 3)', () => {
  it('is not there while CapeSwap labels are off', () => {
    renderCard({ labelsOn: false });
    expect(screen.queryByText('CapeSwap labels')).not.toBeInTheDocument();
  });

  it('asks for the Ship from address first', () => {
    renderCard({ privateData: {} });
    expect(screen.getByRole('link', { name: 'add your Ship from address' })).toBeInTheDocument();
    expect(screen.getByText(/Labels print it as the return address\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buy a label' })).not.toBeInTheDocument();
  });

  it('asks for a phone first when the Ship from address was saved without one', () => {
    renderCard({ privateData: { capeswapShipFrom: { ...SHIP_FROM, phone: '' } } });
    expect(screen.getByRole('link', { name: 'add your phone number' })).toBeInTheDocument();
    expect(screen.getByText(/Carriers need it to make a label/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buy a label' })).not.toBeInTheDocument();
  });

  it('says US only for an order going abroad', () => {
    renderCard({
      protectedData: {
        deliveryMethod: 'shipping',
        shippingDetails: { address: { country: 'CA' } },
      },
    });
    expect(screen.getByText(/United States addresses only/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buy a label' })).not.toBeInTheDocument();
  });

  it('asks for no prices until the seller clicks, with the box from the listing', async () => {
    window.fetch = jest.fn(() => answer({ rates: [] }));
    renderCard();
    // Nothing is asked when the page loads, or when the box opens
    await userEvent.click(screen.getByRole('button', { name: 'Buy a label' }));
    expect(window.fetch).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Length (in)')).toHaveValue('12');
    expect(screen.getByLabelText('Width (in)')).toHaveValue('9');
    expect(screen.getByLabelText('Height (in)')).toHaveValue('2');
    expect(screen.getByLabelText('Weight (lb)')).toHaveValue('1.5');
    expect(screen.getByText(/Filled in from your listing/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/shippo/i);
  });

  it('shows prices, buys the picked one and shows the tracking number', async () => {
    window.fetch = jest.fn(path =>
      `${path}`.includes('/labels/rates')
        ? answer({
            rates: [
              {
                rateId: 'rate_usps_priority',
                carrier: 'usps',
                service: 'Priority Mail',
                amountCents: 845,
                days: 2,
              },
              {
                rateId: 'rate_ups_ground',
                carrier: 'ups',
                service: 'Ground',
                amountCents: 1210,
                days: 4,
              },
            ],
          })
        : answer({
            label: {
              labelId: 'lbl_1',
              carrier: 'ups',
              service: 'Ground',
              trackingNumber: '1Z999AA10123456784',
              costCents: 1210,
              currency: 'USD',
              boughtAt: '2026-12-15T20:00:00.000Z',
              test: true,
            },
          })
    );
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Buy a label' }));
    await userEvent.clear(screen.getByLabelText('Weight (lb)'));
    await userEvent.type(screen.getByLabelText('Weight (lb)'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'See prices' }));

    expect(await screen.findByLabelText(/USPS Priority Mail/)).toBeChecked();
    expect(bodyOf(callsTo('/api/capeswap/labels/rates')[0])).toEqual({
      transactionId: TX_ID.uuid,
      lengthIn: '12',
      widthIn: '9',
      heightIn: '2',
      weightLb: '2',
    });
    expect(screen.getByText('About 2 days')).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText(/UPS Ground/));
    await userEvent.click(screen.getByRole('button', { name: 'Buy label for $12.10' }));

    expect(await screen.findByText('1Z999AA10123456784')).toBeInTheDocument();
    expect(bodyOf(callsTo('/api/capeswap/labels/buy')[0])).toEqual({
      transactionId: TX_ID.uuid,
      rateId: 'rate_ups_ground',
    });
    expect(screen.getByText('UPS Ground label bought.')).toBeInTheDocument();
    expect(screen.getByText('Label cost: $12.10')).toBeInTheDocument();
    expect(screen.getByText(/This is a test label/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print label' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open label again' })).toHaveAttribute(
      'href',
      expect.stringContaining(`/api/capeswap/labels/file?transactionId=${TX_ID.uuid}`)
    );
    expect(screen.getByText(/tap "I've shipped this order"/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/shippo/i);
  });

  it('says clearly when the buyer address is wrong or labels are not answering', async () => {
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() => answer({ error: 'bad-request', reason: 'buyer-address' }, 400))
      .mockImplementationOnce(() => answer({ error: 'failed', reason: 'no-answer' }, 502));
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Buy a label' }));
    await userEvent.click(screen.getByRole('button', { name: 'See prices' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The carrier couldn't find the buyer's address."
    );
    await userEvent.click(screen.getByRole('button', { name: 'See prices' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent("Labels aren't answering right now.")
    );
  });

  it('shows a label already on the order, with no buying', () => {
    renderCard({
      shipsWithTracking: false,
      metadata: {
        capeswapLabel: {
          labelId: 'lbl_1',
          carrier: 'usps',
          service: 'Priority Mail',
          trackingNumber: '9400100000000000000000',
          costCents: 845,
          currency: 'USD',
          test: true,
        },
      },
    });
    expect(screen.getByText('9400100000000000000000')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buy a label' })).not.toBeInTheDocument();
    expect(screen.getByText(/already filled in under "Time to ship"/)).toBeInTheDocument();
  });
});

describe('CapeSwap labels card, over $500 (Build 4)', () => {
  it('says every price includes signature and full insurance, and what each adds', async () => {
    window.fetch = jest.fn(() =>
      answer({
        extras: { signature: 'STANDARD', insuredCents: 65000 },
        rates: [
          {
            rateId: 'rate_usps_full',
            carrier: 'usps',
            service: 'Priority Mail',
            amountCents: 2150,
            baseCents: 845,
            signatureCents: 395,
            insuranceCents: 910,
            insuredCents: 65000,
            days: 2,
          },
        ],
      })
    );
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Buy a label' }));
    await userEvent.click(screen.getByRole('button', { name: 'See prices' }));
    expect(
      await screen.findByText(
        'This item is over $500, so every price below includes signature confirmation and insurance for the full item price ($650.00).'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Signature adds $3.95. Insurance adds $9.10.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buy label for $21.50' })).toBeInTheDocument();
  });

  it('shows the signature and insurance on a bought label', () => {
    renderCard({
      metadata: {
        capeswapLabel: {
          labelId: 'lbl_1',
          carrier: 'usps',
          service: 'Priority Mail',
          trackingNumber: '9400100000000000000000',
          costCents: 2150,
          test: true,
          extras: {
            signature: 'STANDARD',
            insuredCents: 65000,
            signatureCents: 395,
            insuranceCents: 910,
          },
        },
      },
    });
    expect(
      screen.getByText(/Includes signature confirmation and insurance for \$650\.00\./)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Signature adds \$3\.95\. Insurance adds \$9\.10\./)
    ).toBeInTheDocument();
  });

  it('says why there is no label for an item over $10,000', async () => {
    window.fetch = jest.fn(() => answer({ error: 'conflict', reason: 'too-valuable' }, 409));
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Buy a label' }));
    await userEvent.click(screen.getByRole('button', { name: 'See prices' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'CapeSwap labels can insure items up to $10,000'
    );
  });
});
