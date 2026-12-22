/**
 * Protection suite, Phase 3, on the screens: the signature at delivery, an order that ships on a
 * CapeSwap label only, a return stopped for its weight, and the admin's part of each.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, createListing } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import { deliveryLockStateOf, shipLabelStateOf } from '../../util/capeswapProtection';
import messages from '../../translations/en.json';

import CapeSwapClaimsAdminPage from '../../containers/CapeSwapClaimsAdminPage/CapeSwapClaimsAdminPage';
import ProtectionQueue from '../../containers/CapeSwapReviewPage/ProtectionQueue';
import ShipModal from '../../containers/TransactionPage/ShipModal/ShipModal';
import LabelCard from '../CapeSwapLabels/LabelCard';
import DeliveryLockCard from './DeliveryLockCard';
import { WeightAuditWarning } from './OrderProtectionParts';

const { screen, userEvent, waitFor } = testingLibrary;
const { UUID } = sdkTypes;
const TX = '00000000-0000-4000-8000-0000000000f1';
const NUMBERS = {
  labelsOnlyMinCents: 15000,
  deliveryLockMinCents: 15000,
  deliveryLockRequiredCents: 50000,
};
const suiteState = on => ({ capeswapProtection: { protection: { on, numbers: NUMBERS } } });
const order = (cents, { metadata = {}, deliveryMethod = 'shipping' } = {}) => ({
  id: new UUID(TX),
  attributes: {
    lineItems: [
      { code: 'line-item/item', lineTotal: { amount: cents, currency: 'USD' }, reversal: false },
    ],
    protectedData: { deliveryMethod },
    metadata,
  },
});
const answer = body =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ...body }) });
const LABEL = { labelId: 'transaction1', carrier: 'ups', service: 'Ground', trackingNumber: '1Z9' };
const bodyOf = call => JSON.parse(call[1].body);

afterEach(() => {
  delete window.fetch;
});

describe('which orders the shipping rules cover', () => {
  const protection = { on: { labelsOnly: true, deliveryLock: true }, numbers: NUMBERS };

  it('labels only from $150, until there is a usable label', () => {
    expect(shipLabelStateOf(order(14999), protection)).toEqual({ needed: false, missing: false });
    expect(shipLabelStateOf(order(15000), protection)).toEqual({ needed: true, missing: true });
    expect(
      shipLabelStateOf(order(15000, { metadata: { capeswapLabel: LABEL } }), protection)
    ).toEqual({ needed: true, missing: false });
    expect(shipLabelStateOf(order(15000, { deliveryMethod: 'pickup' }), protection).needed).toBe(
      false
    );
  });

  it('a signature is offered from $150 and required from $500', () => {
    expect(deliveryLockStateOf(order(14999), protection).level).toBeNull();
    expect(deliveryLockStateOf(order(49999), protection)).toMatchObject({
      level: 'offered',
      signature: false,
      open: true,
    });
    expect(deliveryLockStateOf(order(50000), protection)).toMatchObject({
      level: 'required',
      signature: true,
      open: false,
    });
  });
});

describe('the signature at delivery', () => {
  const show = (transaction, role) =>
    render(<DeliveryLockCard transaction={transaction} role={role} />, {
      messages,
      initialState: suiteState({ deliveryLock: true }),
    });

  it('the buyer asks for it and can take it back', async () => {
    window.fetch = jest.fn(() => answer({ saved: { wanted: true, wantedBy: 'customer' } }));
    const user = userEvent.setup();
    show(order(20000), 'customer');
    await user.click(screen.getByRole('button', { name: 'Ask for a signature' }));
    await waitFor(() =>
      expect(screen.getByText('You asked for a signature at delivery.')).toBeInTheDocument()
    );
    expect(bodyOf(window.fetch.mock.calls[0])).toEqual({ transactionId: TX, wanted: true });
    expect(screen.getByRole('button', { name: 'No signature needed' })).toBeInTheDocument();
  });

  it('the seller sees what the buyer asked for, without a button', () => {
    show(
      order(20000, { metadata: { capeswapDeliveryLock: { wanted: true, wantedBy: 'customer' } } }),
      'provider'
    );
    expect(screen.getByText(/The buyer asked for a signature/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('from $500 it is on every label, and nothing shows under $150', () => {
    const { unmount } = show(order(50000), 'customer');
    expect(screen.getByText(/Someone has to sign for this package/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();
    show(order(10000), 'customer');
    expect(screen.queryByText('Signature at delivery')).not.toBeInTheDocument();
  });
});

describe('an order that ships on a CapeSwap label only', () => {
  it('has no "Use my own label"', async () => {
    window.fetch = jest.fn(() => answer({ rates: [] }));
    const user = userEvent.setup();
    const currentUser = createCurrentUser('seller-1');
    currentUser.attributes.profile.privateData = {
      capeswapShipFrom: {
        name: 'Sam Seller',
        street1: '215 CLAYTON ST',
        city: 'SAN FRANCISCO',
        state: 'CA',
        zip: '94117',
        phone: '4155550100',
      },
    };
    render(
      <LabelCard
        transactionId={new UUID(TX)}
        metadata={{}}
        protectedData={{
          deliveryMethod: 'shipping',
          shippingDetails: { address: { country: 'US' } },
        }}
        listing={createListing('listing-1')}
        shipsWithTracking
        labelOnly
      />,
      {
        messages,
        routeConfiguration: getRouteConfiguration(),
        initialState: { capeswapLabels: { on: true }, user: { currentUser } },
      }
    );
    expect(screen.getByText(/This order ships on a CapeSwap label\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages['HeroDrop.labels.start'] }));
    expect(
      screen.queryByRole('button', { name: messages['HeroDrop.labels.ownLabel'] })
    ).not.toBeInTheDocument();
  });

  it("shows the label's number instead of asking for one, and sends that one", async () => {
    window.fetch = jest.fn(() => answer({ tracking: { carrier: 'ups', number: '1Z9' } }));
    const user = userEvent.setup();
    const onMarkShipped = jest.fn(() => Promise.resolve());
    render(
      <ShipModal
        id="ShipOrderModal"
        isOpen
        transactionId={TX}
        onCloseModal={() => {}}
        onManageDisableScrolling={() => {}}
        onMarkShipped={onMarkShipped}
        filledIn={LABEL}
        labelOnly
      />,
      { messages, withPortals: true }
    );
    expect(screen.getByText(/ships on its CapeSwap label: UPS/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Tracking number')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mark as shipped' }));
    await waitFor(() => expect(onMarkShipped).toHaveBeenCalledTimes(1));
    expect(bodyOf(window.fetch.mock.calls[0])).toEqual({
      transactionId: TX,
      carrier: 'ups',
      number: '1Z9',
    });
  });
});

describe('a return that weighs something else', () => {
  const audit = {
    flag: 'WEIGHT_MISMATCH',
    outboundOz: 48,
    returnOz: 24,
    diffOz: -24,
    diffPercent: 50,
    held: true,
    clearedAt: null,
  };

  it('shows both weights, and only promises a stop while the stop is real', () => {
    const { rerender } = render(<WeightAuditWarning audit={audit} state="return-shipped" />, {
      messages,
    });
    expect(screen.getByRole('alert')).toHaveTextContent('3 lb');
    expect(screen.getByRole('alert')).toHaveTextContent('1 lb 8 oz');
    expect(screen.getByRole('alert')).toHaveTextContent('Until then nothing is refunded');
    rerender(<WeightAuditWarning audit={audit} state="return-delivered" />);
    expect(screen.getByRole('alert')).toHaveTextContent('before the time runs out');
    rerender(<WeightAuditWarning audit={{ ...audit, flag: null }} state="return-shipped" />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('gives the admin "the weights are fine" in place of the refund steps', async () => {
    window.fetch = jest.fn(url =>
      `${url}`.includes('/claims')
        ? answer({
            claims: [
              {
                id: TX,
                title: 'Statue',
                evidence: {
                  isClaimsOrder: true,
                  claimState: 'return-review',
                  weightAudit: audit,
                },
              },
            ],
          })
        : answer({})
    );
    render(<CapeSwapClaimsAdminPage />, {
      messages,
      routeConfiguration: getRouteConfiguration(),
      initialState: suiteState({ weightAudit: true }),
    });
    expect(
      await screen.findByRole('button', { name: 'The weights are fine, go on' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refund the buyer' })).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Swapped or damaged: deny and ban' })
    ).toBeInTheDocument();
  });
});

describe('the admin form that lets one order ship on another label', () => {
  it('checks the order ID first', async () => {
    window.fetch = jest.fn(() => answer({ disputes: [], stamps: [], weights: [] }));
    const user = userEvent.setup();
    render(<ProtectionQueue />, {
      messages,
      routeConfiguration: getRouteConfiguration(),
      initialState: suiteState({ labelsOnly: true }),
    });
    const input = await screen.findByLabelText('Let one order ship without a CapeSwap label');
    await user.type(input, 'nope');
    await user.click(screen.getByRole('button', { name: 'Allow' }));
    expect(screen.getByText("That isn't an order ID.")).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, TX);
    await user.click(screen.getByRole('button', { name: 'Allow' }));
    await waitFor(() =>
      expect(screen.getByText('Done. This order can ship on another label.')).toBeInTheDocument()
    );
    const call = window.fetch.mock.calls.find(c => `${c[0]}`.includes('own-label'));
    expect(bodyOf(call)).toEqual({ transactionId: TX, allow: true });
  });
});
