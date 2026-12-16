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

const RATES = [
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
];

const boughtLabel = rate => ({
  labelId: 'lbl_1',
  carrier: rate.carrier,
  service: rate.service,
  trackingNumber: rate.carrier === 'ups' ? '1Z999AA10123456784' : '9400100000000000000000',
  costCents: rate.amountCents,
  currency: 'USD',
  boughtAt: '2026-12-15T20:00:00.000Z',
  test: true,
});

// The server: prices (with "Our pick" and what the buyer paid), and the label for the rate bought
const labelServer = (prices = {}, owed = null) =>
  jest.fn((path, options) => {
    // Seller pays: answered only while the payout deduction is on (404 while it is off)
    if (`${path}`.includes('/labels/owed')) {
      return owed ? answer(owed) : answer({ error: 'not-found' }, 404);
    }
    if (`${path}`.includes('/labels/rates')) {
      return answer({
        rates: RATES,
        pickId: 'rate_usps_priority',
        buyerPaidCents: 900,
        boxSaved: false,
        ...prices,
      });
    }
    const { rateId } = JSON.parse(options.body);
    return answer({ label: boughtLabel(RATES.find(r => r.rateId === rateId)) });
  });

const openBox = () => userEvent.click(screen.getByRole('button', { name: 'Buy a label' }));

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

  it('asks for prices only when the seller opens the box, for the listing box', async () => {
    window.fetch = labelServer();
    renderCard();
    // Nothing is asked when the page loads
    expect(window.fetch).not.toHaveBeenCalled();
    await openBox();

    expect(await screen.findByText('Our pick')).toBeInTheDocument();
    expect(callsTo('/api/capeswap/labels/rates')).toHaveLength(1);
    expect(bodyOf(callsTo('/api/capeswap/labels/rates')[0])).toEqual({
      transactionId: TX_ID.uuid,
      lengthIn: '12',
      widthIn: '9',
      heightIn: '2',
      weightLb: '1.5',
    });
    expect(screen.getByText(/Box: 12 × 9 × 2 in, 1\.5 lb\./)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/shippo/i);
  });

  it('shows "Our pick" with what the buyer paid, and buys it with one tap', async () => {
    window.fetch = labelServer();
    renderCard();
    await openBox();

    expect(await screen.findByText('Our pick')).toBeInTheDocument();
    expect(screen.getByText('USPS Priority Mail')).toBeInTheDocument();
    expect(screen.getByText('About 2 days')).toBeInTheDocument();
    expect(screen.getByText('$8.45')).toBeInTheDocument();
    expect(
      screen.getByText('The buyer paid $9.00 for shipping. This label is $0.55 less.')
    ).toBeInTheDocument();
    // The other prices wait under "See other options"
    expect(screen.queryByText('UPS Ground')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Buy label for $8.45' }));

    expect(await screen.findByText('9400100000000000000000')).toBeInTheDocument();
    expect(bodyOf(callsTo('/api/capeswap/labels/buy')[0])).toEqual({
      transactionId: TX_ID.uuid,
      rateId: 'rate_usps_priority',
    });
    expect(screen.getByText('USPS Priority Mail label bought.')).toBeInTheDocument();
    expect(screen.getByText('Label cost: $8.45')).toBeInTheDocument();
    expect(screen.getByText(/This is a test label/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print label' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open label again' })).toHaveAttribute(
      'href',
      expect.stringContaining(`/api/capeswap/labels/file?transactionId=${TX_ID.uuid}`)
    );
    expect(screen.getByText(/tap "I've shipped this order"/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/shippo/i);
  });

  it('says clearly, before buying, when the label costs more than the buyer paid', async () => {
    window.fetch = labelServer({ buyerPaidCents: 500 });
    renderCard();
    await openBox();
    expect(
      await screen.findByText(
        'This label costs $3.45 more than the buyer paid for shipping ($5.00).'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buy label for $8.45' })).toBeInTheDocument();
    expect(callsTo('/api/capeswap/labels/buy')).toHaveLength(0);
  });

  it('"See other options" lets the seller buy another price', async () => {
    window.fetch = labelServer();
    renderCard();
    await openBox();
    await userEvent.click(await screen.findByRole('button', { name: 'See other options' }));

    expect(screen.getByText('Other options')).toBeInTheDocument();
    expect(screen.getByLabelText(/USPS Priority Mail/)).toBeChecked();
    await userEvent.click(screen.getByLabelText(/UPS Ground/));

    expect(screen.getByText('Your choice')).toBeInTheDocument();
    expect(
      screen.getByText('This label costs $3.10 more than the buyer paid for shipping ($9.00).')
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Buy label for $12.10' }));

    expect(await screen.findByText('1Z999AA10123456784')).toBeInTheDocument();
    expect(bodyOf(callsTo('/api/capeswap/labels/buy')[0])).toEqual({
      transactionId: TX_ID.uuid,
      rateId: 'rate_ups_ground',
    });
  });

  it('shows no "Our pick" when the server has none, and lists the prices to choose from', async () => {
    window.fetch = labelServer({ pickId: null });
    renderCard();
    await openBox();

    expect(await screen.findByText('Other options')).toBeInTheDocument();
    expect(screen.queryByText('Our pick')).not.toBeInTheDocument();
    expect(screen.getByText('Your choice')).toBeInTheDocument();
    expect(screen.getByLabelText(/USPS Priority Mail/)).toBeChecked();
    expect(screen.getByRole('button', { name: 'Buy label for $8.45' })).toBeInTheDocument();
  });

  it('"Change" fixes the box and picks again', async () => {
    window.fetch = labelServer();
    renderCard();
    await openBox();
    await userEvent.click(await screen.findByRole('button', { name: 'Change' }));

    expect(screen.getByLabelText('Length (in)')).toHaveValue('12');
    expect(screen.getByText(/Filled in from your listing/)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Weight (lb)'));
    await userEvent.type(screen.getByLabelText('Weight (lb)'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'See prices' }));

    expect(await screen.findByText(/Box: 12 × 9 × 2 in, 3 lb\./)).toBeInTheDocument();
    expect(await screen.findByText('Our pick')).toBeInTheDocument();
    const asked = callsTo('/api/capeswap/labels/rates');
    expect(asked).toHaveLength(2);
    expect(bodyOf(asked[1])).toMatchObject({ weightLb: '3' });
  });

  it('asks once for the box of a listing that has none, and says it is saved there', async () => {
    window.fetch = labelServer({ boxSaved: true });
    renderCard({ listing: createListing('listing-2', { publicData: {} }) });
    await openBox();

    // No prices until the box is filled in
    expect(window.fetch).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Length (in)')).toHaveValue('');
    expect(
      screen.getByText(
        "We'll save this size and weight to your listing, so you won't be asked again."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See prices' })).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Length (in)'), '10');
    await userEvent.type(screen.getByLabelText('Width (in)'), '8');
    await userEvent.type(screen.getByLabelText('Height (in)'), '4');
    await userEvent.type(screen.getByLabelText('Weight (lb)'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'See prices' }));

    expect(await screen.findByText('Saved to your listing for next time.')).toBeInTheDocument();
    expect(bodyOf(callsTo('/api/capeswap/labels/rates')[0])).toEqual({
      transactionId: TX_ID.uuid,
      lengthIn: '10',
      widthIn: '8',
      heightIn: '4',
      weightLb: '2',
    });
  });

  it('"Use my own label" closes the box and keeps today\'s way', async () => {
    window.fetch = labelServer();
    renderCard();
    await openBox();
    await userEvent.click(await screen.findByRole('button', { name: 'Use my own label' }));

    expect(screen.queryByRole('button', { name: /Buy label for/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Buying the label somewhere else is fine/)).toBeInTheDocument();
    expect(
      screen.getByText(/tap "I've shipped this order" and type the carrier/)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buy a label' })).toBeInTheDocument();
    expect(callsTo('/api/capeswap/labels/buy')).toHaveLength(0);
  });

  it('says clearly when the buyer address is wrong or labels are not answering', async () => {
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() => answer({ error: 'bad-request', reason: 'buyer-address' }, 400))
      .mockImplementationOnce(() => answer({ error: 'failed', reason: 'no-answer' }, 502));
    renderCard();
    await openBox();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The carrier couldn't find the buyer's address."
    );
    // The box form, to fix the box or try again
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
        pickId: 'rate_usps_full',
        buyerPaidCents: 2500,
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
    await openBox();
    expect(
      await screen.findByText(
        'This item is over $500, so every price below includes signature confirmation and insurance for the full item price ($650.00).'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Signature adds $3.95. Insurance adds $9.10.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buy label for $21.50' })).toBeInTheDocument();
    expect(screen.getByText('Our pick')).toBeInTheDocument();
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
    await openBox();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'CapeSwap labels can insure items up to $10,000'
    );
  });
});

describe('CapeSwap labels card: the box from the Shipping price helper, and the box line', () => {
  const helperListing = createListing('listing-3', {
    publicData: {
      capeswapHelperBox: { lengthIn: 14, widthIn: 10, heightIn: 4, weightLb: 2 },
    },
  });

  it("uses the helper's box when the listing has none, without asking, and saves nothing", async () => {
    window.fetch = labelServer();
    renderCard({ listing: helperListing });
    // The box shows next to "Buy a label" before anything is asked
    const start = screen.getByRole('button', { name: 'Buy a label' });
    expect(start.parentElement).toHaveTextContent('Box: 14 × 10 × 4 in, 2 lb. Change');
    expect(window.fetch).not.toHaveBeenCalled();
    await openBox();

    expect(await screen.findByText('Our pick')).toBeInTheDocument();
    expect(bodyOf(callsTo('/api/capeswap/labels/rates')[0])).toEqual({
      transactionId: TX_ID.uuid,
      lengthIn: '14',
      widthIn: '10',
      heightIn: '4',
      weightLb: '2',
    });
    expect(screen.queryByLabelText('Length (in)')).toBe(null);
    expect(screen.queryByText(/We'll save this size/)).toBe(null);
  });

  it('shows the box with "Change" right beside "Buy label"', async () => {
    window.fetch = labelServer();
    renderCard();
    await openBox();
    const buy = await screen.findByRole('button', { name: 'Buy label for $8.45' });
    const row = buy.parentElement;
    expect(row).toHaveTextContent('Box: 12 × 9 × 2 in, 1.5 lb. Change');
    expect(Array.from(row.querySelectorAll('button')).map(b => b.textContent)).toEqual([
      'Buy label for $8.45',
      'Change',
    ]);
  });

  it('"Change" next to "Buy a label" opens the box form without asking for prices', async () => {
    window.fetch = labelServer();
    renderCard({ listing: helperListing });
    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(window.fetch).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Length (in)')).toHaveValue('14');
    expect(screen.getByText(/Filled in from the Shipping price helper/)).toBeInTheDocument();
    // The helper's box as it is isn't saved again; a changed box is
    expect(screen.queryByText(/We'll save this size/)).toBe(null);
    await userEvent.clear(screen.getByLabelText('Weight (lb)'));
    await userEvent.type(screen.getByLabelText('Weight (lb)'), '3');
    expect(screen.getByText(/We'll save this size/)).toBeInTheDocument();
  });

  it('still asks for the box when the listing and the helper have none', async () => {
    window.fetch = labelServer();
    renderCard({
      listing: createListing('listing-4', { publicData: {} }),
      privateData: {
        capeswapShipFrom: SHIP_FROM,
        capeswapShipping: { box: 'small', weightPounds: 2 },
      },
    });
    // No box line until the seller answers
    expect(screen.queryByText(/^Box:/)).toBe(null);
    await openBox();
    expect(window.fetch).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Length (in)')).toHaveValue('9');
    expect(screen.getByText(/Filled in from the last box you used/)).toBeInTheDocument();
  });
});

describe('CapeSwap labels card: seller pays (December 16, 2026)', () => {
  it("says the bought label's cost comes off the seller's next sale", async () => {
    window.fetch = labelServer(
      {},
      { owedCents: 969, thisLabel: { chargeCents: 969, remainingCents: 969 } }
    );
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    expect(
      await screen.findByText("This label's $9.69 will come out of your next sale.")
    ).toBeInTheDocument();
    expect(callsTo('/api/capeswap/labels/owed')[0][0]).toContain(`transactionId=${TX_ID.uuid}`);
  });

  it('says when part or all of it already came out of a sale', async () => {
    window.fetch = labelServer(
      {},
      { owedCents: 469, thisLabel: { chargeCents: 969, remainingCents: 469 } }
    );
    const { unmount } = renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    expect(
      await screen.findByText(
        "$4.69 of this label's $9.69 will come out of your next sale. The rest already came out of a sale."
      )
    ).toBeInTheDocument();
    unmount();

    window.fetch = labelServer(
      {},
      { owedCents: 0, thisLabel: { chargeCents: 969, remainingCents: 0 } }
    );
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    expect(
      await screen.findByText("This label's $9.69 has come out of your sales.")
    ).toBeInTheDocument();
  });

  it('says nothing about it while the payout deduction is off', async () => {
    window.fetch = labelServer();
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    await waitFor(() => expect(callsTo('/api/capeswap/labels/owed')).toHaveLength(1));
    expect(screen.queryByText(/next sale/)).not.toBeInTheDocument();
  });

  it('says before buying where the cost comes from, with what is already owed', async () => {
    window.fetch = labelServer({}, { owedCents: 1210, thisLabel: null });
    renderCard();
    // Nothing is asked when the page loads
    expect(window.fetch).not.toHaveBeenCalled();
    await openBox();
    // Asked once the prices are there
    await waitFor(() => expect(callsTo('/api/capeswap/labels/owed')).toHaveLength(1));
    expect(
      await screen.findByText(
        "The label's cost comes out of your next sale on CapeSwap, along with $12.10 for your earlier labels."
      )
    ).toBeInTheDocument();
  });

  it('says it plainly when nothing is owed yet', async () => {
    window.fetch = labelServer({}, { owedCents: 0, thisLabel: null });
    renderCard();
    await openBox();
    expect(
      await screen.findByText("The label's cost comes out of your next sale on CapeSwap.")
    ).toBeInTheDocument();
  });
});

describe('CapeSwap labels card: cancelling a label (seller pays, Build 2)', () => {
  const OWED = { owedCents: 969, thisLabel: { chargeCents: 969, remainingCents: 969 } };
  const REFUND = {
    refundId: 'refund_12345678',
    status: 'QUEUED',
    askedAt: '2026-12-17T10:00:00.000Z',
    checkedAt: '2026-12-17T10:00:00.000Z',
    by: 'seller',
  };

  const cancelServer = (cancelAnswer, status = 200) =>
    jest.fn(path => {
      if (`${path}`.includes('/labels/owed')) {
        return answer(OWED);
      }
      if (`${path}`.includes('/labels/cancel')) {
        return answer(cancelAnswer, status);
      }
      return answer({ error: 'not-found' }, 404);
    });

  it('asks first, then cancels the label and says what happens next', async () => {
    window.fetch = cancelServer({ refund: REFUND });
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel label' }));
    expect(screen.getByText(/Only cancel a label you haven't used/)).toBeInTheDocument();
    expect(callsTo('/api/capeswap/labels/cancel')).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel label' }));
    expect(await screen.findByText(/^Label cancelled\. Don't use it/)).toBeInTheDocument();
    expect(bodyOf(callsTo('/api/capeswap/labels/cancel')[0])).toEqual({
      transactionId: TX_ID.uuid,
    });
    expect(screen.queryByRole('button', { name: 'Print label' })).not.toBeInTheDocument();
    expect(screen.getByText(/To ship this order, buy a label elsewhere/)).toBeInTheDocument();
  });

  it('drops "will come out of your next sale" at once after cancelling, and reads again', async () => {
    let cancelled = false;
    window.fetch = jest.fn(path => {
      if (`${path}`.includes('/labels/owed')) {
        // The read after cancelling stays open, so the card has only what it knows itself
        return cancelled ? new Promise(() => {}) : answer(OWED);
      }
      if (`${path}`.includes('/labels/cancel')) {
        cancelled = true;
        return answer({ refund: REFUND });
      }
      return answer({ error: 'not-found' }, 404);
    });
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    expect(
      await screen.findByText("This label's $9.69 will come out of your next sale.")
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel label' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel label' }));
    expect(await screen.findByText(/^Label cancelled\. Don't use it/)).toBeInTheDocument();
    expect(screen.queryByText(/will come out of your next sale/)).not.toBeInTheDocument();
    expect(callsTo('/api/capeswap/labels/owed')).toHaveLength(2);
  });

  it('keeps the label owed when the carrier found it was used', async () => {
    window.fetch = cancelServer({ refund: { ...REFUND, status: 'ERROR' } });
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel label' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel label' }));
    expect(
      await screen.findByText(
        "Label cancelled, but the carrier found it was used, so it wasn't refunded."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText("This label's $9.69 will come out of your next sale.")
    ).toBeInTheDocument();
  });

  it('"Keep label" leaves it as it was', async () => {
    window.fetch = cancelServer({ refund: REFUND });
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel label' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep label' }));
    expect(screen.getByRole('button', { name: 'Print label' })).toBeInTheDocument();
    expect(callsTo('/api/capeswap/labels/cancel')).toHaveLength(0);
  });

  it('says so when the carrier will not take it back', async () => {
    window.fetch = cancelServer({ error: 'bad-request', reason: 'cancel-refused' }, 400);
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel label' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel label' }));
    expect(
      await screen.findByText("This label can't be cancelled. The carrier won't take it back.")
    ).toBeInTheDocument();
  });

  it('shows a refunded or turned-down label as it is, with no cancel', async () => {
    window.fetch = cancelServer({});
    const { unmount } = renderCard({
      metadata: {
        capeswapLabel: boughtLabel(RATES[0]),
        capeswapLabelRefund: { ...REFUND, status: 'SUCCESS' },
      },
    });
    expect(
      screen.getByText("Label cancelled and refunded. Its cost won't come out of your sales.")
    ).toBeInTheDocument();
    unmount();

    renderCard({
      metadata: {
        capeswapLabel: boughtLabel(RATES[0]),
        capeswapLabelRefund: { ...REFUND, status: 'ERROR' },
      },
    });
    expect(screen.getByText(/the carrier found it was used/)).toBeInTheDocument();
    expect(
      await screen.findByText("This label's $9.69 will come out of your next sale.")
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel label' })).not.toBeInTheDocument();
  });

  it('offers no cancel while the payout deduction is off', async () => {
    window.fetch = labelServer();
    renderCard({ metadata: { capeswapLabel: boughtLabel(RATES[0]) } });
    await waitFor(() => expect(callsTo('/api/capeswap/labels/owed')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'Cancel label' })).not.toBeInTheDocument();
  });
});

describe('CapeSwap labels card: the owed limit (seller pays, Build 4)', () => {
  it('says "Buy a label" is paused while the seller owes $25 or more', async () => {
    window.fetch = jest.fn(() => answer({ error: 'conflict', reason: 'owed-limit' }, 409));
    renderCard();
    await openBox();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '"Buy a label" is paused because you owe $25 or more for CapeSwap labels.'
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      "You can still buy a label on your carrier's site and type the tracking number."
    );
  });

  it("says to try again when what's owed can't be read", async () => {
    window.fetch = jest.fn(() => answer({ error: 'conflict', reason: 'owed-unknown' }, 409));
    renderCard();
    await openBox();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "CapeSwap labels can't be bought right now."
    );
  });
});

describe('CapeSwap labels card: extra carrier charges (seller pays, Build 5)', () => {
  const extras = [
    { id: 'abc123def456', cents: 410, note: 'Box was 3 lb', at: '2026-12-16T10:00:00.000Z' },
  ];

  it("shows what the carrier charged and CapeSwap's note while the deduction is on", async () => {
    window.fetch = labelServer(
      {},
      {
        owedCents: 1379,
        thisLabel: { chargeCents: 1379, remainingCents: 1379 },
      }
    );
    renderCard({
      metadata: { capeswapLabel: boughtLabel(RATES[0]), capeswapLabelExtraCharges: extras },
    });
    expect(
      await screen.findByText(/The carrier charged \$4\.10 more for this label/)
    ).toBeInTheDocument();
    expect(screen.getByText("CapeSwap's note: Box was 3 lb")).toBeInTheDocument();
  });

  it('shows nothing about it while the deduction is off', async () => {
    window.fetch = labelServer();
    renderCard({
      metadata: { capeswapLabel: boughtLabel(RATES[0]), capeswapLabelExtraCharges: extras },
    });
    await waitFor(() => expect(callsTo('/api/capeswap/labels/owed')).toHaveLength(1));
    expect(screen.queryByText(/The carrier charged/)).not.toBeInTheDocument();
  });
});
