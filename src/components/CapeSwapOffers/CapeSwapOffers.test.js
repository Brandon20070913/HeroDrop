/**
 * CapeSwap offers (Build 6, OFFERS): the "Make offer" button and its sheet, the item page's
 * labels, Send offer to Hearts and the rows of the Inbox's Offers tab.
 * Every listing, person and amount here is made up for the test only.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { createCurrentUser, createListing, createStock, createUser } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import {
  centsOfText,
  canTakeOffers,
  checkoutValuesForOffer,
  timeLeftOf,
} from '../../util/capeswapOffers';
import messages from '../../translations/en.json';

import { MakeOffer, OfferRow, OffersNote, SendHeartsOffer } from './index';

const { screen, userEvent, waitFor, within } = testingLibrary;
const { Money, UUID } = sdkTypes;

const LISTING_ID = '00000000-0000-4000-8000-0000000000b1';
const TX_ID = '00000000-0000-4000-8000-0000000000b2';

// Words the site never says about an item or a seller
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const stateWith = (on, user = null) => ({
  messages,
  initialState: {
    capeswapBuying: { switches: { offers: on } },
    auth: { isAuthenticated: !!user },
    user: { currentUser: user },
  },
});
const buyer = createCurrentUser('buyer');
const ON = stateWith(true, buyer);
// The sheet is a modal drawn in the page's portal root
const ON_WITH_SHEET = { ...ON, withPortals: true };
const OFF = stateWith(false, buyer);

const listingOf = (attributes = {}, quantity = 1) =>
  createListing(
    LISTING_ID,
    {
      price: new Money(10000, 'USD'),
      publicData: { unitType: 'item', listingType: 'sell-items', ...attributes.publicData },
      metadata: attributes.metadata || {},
    },
    {
      author: createUser('seller'),
      currentStock: createStock('stock', { quantity }),
    }
  );

// What the server answers when the sheet opens (server/api/capeswapOffers.js, "check")
const CAN_OFFER = {
  ok: true,
  canOffer: true,
  problem: null,
  priceInCents: 10000,
  minPercent: 60,
  minInCents: 6000,
  shippingInCents: 599,
  picks: [
    { percent: 5, amountInCents: 9500 },
    { percent: 10, amountInCents: 9000 },
    { percent: 15, amountInCents: 8500 },
  ],
  left: 3,
};

const realFetch = window.fetch;
afterEach(() => {
  window.fetch = realFetch;
});

// Answers by the end of the address: 'check' -> body, 'make' -> body ...
const serverAnswers = answers => {
  window.fetch = jest.fn((url, options) => {
    const name = Object.keys(answers).find(key => `${url}`.includes(`/offers/${key}`));
    const body = name ? answers[name] : { ok: false, error: 'failed' };
    const ok = body.ok !== false;
    return Promise.resolve({ ok, status: ok ? 200 : 409, json: () => Promise.resolve(body) });
  });
};
const bodyOfCall = name => {
  const call = window.fetch.mock.calls.find(([url]) => `${url}`.includes(`/offers/${name}`));
  return call && call[1]?.body ? JSON.parse(call[1].body) : null;
};

const noop = () => {};

describe('capeswapOffers helpers', () => {
  it('reads a typed amount as whole cents', () => {
    expect(centsOfText('85')).toBe(8500);
    expect(centsOfText('$85.50')).toBe(8550);
    expect(centsOfText(' 1,200 ')).toBe(120000);
    expect(centsOfText('85.555')).toBeNull();
    expect(centsOfText('0')).toBeNull();
    expect(centsOfText('eighty')).toBeNull();
    expect(centsOfText('')).toBeNull();
  });

  it('counts the time left down to the minute', () => {
    const now = Date.parse('2026-12-16T12:00:00.000Z');
    expect(timeLeftOf('2026-12-17T11:05:00.000Z', now)).toEqual({
      over: false,
      hours: 23,
      minutes: 5,
    });
    expect(timeLeftOf('2026-12-16T12:00:30.000Z', now)).toEqual({
      over: false,
      hours: 0,
      minutes: 1,
    });
    expect(timeLeftOf('2026-12-16T11:00:00.000Z', now)).toEqual({
      over: true,
      hours: 0,
      minutes: 0,
    });
    expect(timeLeftOf(null, now)).toBeNull();
    expect(timeLeftOf('2026-12-17T11:05:00.000Z', null)).toBeNull();
  });

  it('never shows more than the whole clock when the phone runs a little behind', () => {
    const now = Date.parse('2026-12-16T12:00:00.000Z');
    // The server says 24 hours from a moment 30 seconds "after" this phone's now
    const until = '2026-12-17T12:00:30.000Z';
    expect(timeLeftOf(until, now)).toEqual({ over: false, hours: 24, minutes: 1 });
    expect(timeLeftOf(until, now, 24 * 60 * 60 * 1000)).toEqual({
      over: false,
      hours: 24,
      minutes: 0,
    });
    // Within the clock nothing changes
    expect(timeLeftOf('2026-12-17T11:05:00.000Z', now, 24 * 60 * 60 * 1000)).toEqual({
      over: false,
      hours: 23,
      minutes: 5,
    });
  });

  it('takes offers on an item for sale unless the seller turned them off', () => {
    expect(canTakeOffers(listingOf())).toBe(true);
    expect(canTakeOffers(listingOf({ publicData: { capeswapOffersOff: true } }))).toBe(false);
    expect(canTakeOffers(listingOf({ publicData: { unitType: 'day' } }))).toBe(false);
  });

  it('hands an accepted offer to the checkout without its price lines', () => {
    const listing = listingOf({ publicData: { shippingPriceInSubunitsOneItem: 599 } });
    const accepted = {
      id: new UUID(TX_ID),
      attributes: {
        lastTransition: 'transition/accept-offer-1',
        lineItems: [{ code: 'line-item/item' }],
        payinTotal: new Money(9099, 'USD'),
      },
    };
    const values = checkoutValuesForOffer(accepted, listing);
    expect(values.transaction.attributes.lineItems).toEqual([]);
    expect(values.transaction.attributes.payinTotal).toBeNull();
    expect(values.orderData).toEqual({ quantity: 1, deliveryMethod: 'shipping' });
    // The order itself is not changed
    expect(accepted.attributes.lineItems).toHaveLength(1);

    // Once the payment was started the order goes to the checkout as it is
    const started = {
      ...accepted,
      attributes: {
        ...accepted.attributes,
        lastTransition: 'transition/request-payment-for-offer',
      },
    };
    expect(checkoutValuesForOffer(started, listing).transaction).toBe(started);
  });
});

describe('MakeOffer (offers, Build 6)', () => {
  it('shows nothing and asks nothing while the switch is off', async () => {
    serverAnswers({ check: CAN_OFFER });
    const { container } = render(
      <MakeOffer listing={listingOf()} onManageDisableScrolling={noop} />,
      OFF
    );
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(container).toBeEmptyDOMElement();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('is left out when the seller turned offers off, when sold and on the own listing', () => {
    const off = render(
      <MakeOffer
        listing={listingOf({ publicData: { capeswapOffersOff: true } })}
        onManageDisableScrolling={noop}
      />,
      ON
    );
    expect(off.container).toBeEmptyDOMElement();
    off.unmount();

    const sold = render(
      <MakeOffer listing={listingOf({}, 0)} onManageDisableScrolling={noop} />,
      ON
    );
    expect(sold.container).toBeEmptyDOMElement();
    sold.unmount();

    const own = render(
      <MakeOffer listing={listingOf()} onManageDisableScrolling={noop} />,
      stateWith(true, createCurrentUser('seller'))
    );
    expect(own.queryByRole('button', { name: 'Make offer' })).not.toBeInTheDocument();
  });

  it('opens a sheet with quick picks, the total and what an accepted offer means', async () => {
    serverAnswers({ check: CAN_OFFER, make: { ok: true, transactionId: TX_ID, auto: null } });
    const user = userEvent.setup();
    render(<MakeOffer listing={listingOf()} onManageDisableScrolling={noop} />, ON_WITH_SHEET);
    await user.click(screen.getByRole('button', { name: 'Make offer' }));

    const send = await screen.findByRole('button', { name: 'Send offer' });
    expect(send).toBeDisabled();
    expect(window.fetch.mock.calls[0][0]).toContain(`offers/check?listingId=${LISTING_ID}`);
    // The rule is said before the buyer sends anything
    expect(screen.getByText(/held for you for 24 hours/)).toHaveTextContent(
      "If you don't pay in that time, the hold ends and it counts as one failed deal"
    );
    expect(screen.getByText('Offers are amounts only. Chat opens after payment.')).toBeVisible();
    expect(screen.getByText('You have 3 offers left on this item.')).toBeVisible();
    // An offer is an amount: there is no message box
    expect(screen.getAllByRole('textbox')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /\$90\.00.*10% off/ }));
    expect(screen.getByLabelText('Your offer')).toHaveValue('90.00');
    expect(screen.getByText('You pay if accepted').parentElement).toHaveTextContent('$95.99');
    expect(screen.getByText('Your offer plus the listed shipping. No buyer fees.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Send offer of $90.00' }));
    expect(await screen.findByRole('heading', { name: 'Offer sent' })).toBeVisible();
    expect(bodyOfCall('make')).toEqual({ listingId: LISTING_ID, amountInCents: 9000 });
    expect(screen.getByRole('link', { name: 'See my offers' })).toHaveAttribute(
      'href',
      '/inbox/offers'
    );
    expect(document.body.textContent).not.toMatch(BANNED);
  });

  it('says why an amount cannot be sent, and keeps the button off', async () => {
    serverAnswers({ check: CAN_OFFER });
    const user = userEvent.setup();
    render(<MakeOffer listing={listingOf()} onManageDisableScrolling={noop} />, ON_WITH_SHEET);
    await user.click(screen.getByRole('button', { name: 'Make offer' }));
    const input = await screen.findByLabelText('Your offer');

    await user.type(input, '59.99');
    expect(screen.getByText('Offers start at $60.00.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send offer' })).toBeDisabled();

    await user.clear(input);
    await user.type(input, '100');
    expect(screen.getByText('It has to be less than the listed price of $100.00.')).toBeVisible();

    await user.clear(input);
    await user.type(input, 'abc');
    expect(screen.getByText('Enter an amount in dollars, like 45 or 45.50.')).toBeVisible();
    expect(window.fetch).toHaveBeenCalledTimes(1);
  });

  it('tells a buyer who may not offer why, with the way on', async () => {
    serverAnswers({ check: { ...CAN_OFFER, canOffer: false, problem: 'email' } });
    const user = userEvent.setup();
    render(<MakeOffer listing={listingOf()} onManageDisableScrolling={noop} />, ON_WITH_SHEET);
    await user.click(screen.getByRole('button', { name: 'Make offer' }));
    expect(await screen.findByText('Confirm your email address to make an offer.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Confirm my email' })).toBeVisible();
    expect(screen.queryByLabelText('Your offer')).not.toBeInTheDocument();
  });

  it('goes straight to "Pay now" when the offer is accepted at once', async () => {
    serverAnswers({ check: CAN_OFFER, make: { ok: true, transactionId: TX_ID, auto: 'accept' } });
    const user = userEvent.setup();
    render(<MakeOffer listing={listingOf()} onManageDisableScrolling={noop} />, ON_WITH_SHEET);
    await user.click(screen.getByRole('button', { name: 'Make offer' }));
    await user.type(await screen.findByLabelText('Your offer'), '95');
    await user.click(screen.getByRole('button', { name: 'Send offer of $95.00' }));
    const heading = await screen.findByRole('heading', { name: 'Offer accepted' });
    expect(heading).toBeVisible();
    // The answer takes the focus, so a keyboard user does not land at the top of the page
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole('link', { name: 'Pay now' })).toHaveAttribute(
      'href',
      `/order/${TX_ID}`
    );
  });

  it('shows the server refusal when the offer does not go through', async () => {
    serverAnswers({ check: CAN_OFFER, make: { ok: false, error: 'on-hold' } });
    const user = userEvent.setup();
    render(<MakeOffer listing={listingOf()} onManageDisableScrolling={noop} />, ON_WITH_SHEET);
    await user.click(screen.getByRole('button', { name: 'Make offer' }));
    await user.type(await screen.findByLabelText('Your offer'), '80');
    await user.click(screen.getByRole('button', { name: 'Send offer of $80.00' }));
    expect(
      await screen.findByText('This item is on hold for another buyer right now.')
    ).toBeVisible();
  });
});

describe('OffersNote (offers, Build 6)', () => {
  it('shows nothing while the switch is off', () => {
    const { container } = render(<OffersNote listing={listingOf()} />, OFF);
    expect(container).toBeEmptyDOMElement();
  });

  it('says "Offers welcome" and never an amount', () => {
    const { container } = render(<OffersNote listing={listingOf()} />, ON);
    expect(screen.getByText('Offers welcome')).toBeVisible();
    expect(container.textContent).not.toMatch(/\$/);
  });

  it('says "On hold" with the time left while the last unit is held', async () => {
    const until = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    render(
      <OffersNote listing={listingOf({ metadata: { capeswapOfferHold: { until } } }, 0)} />,
      ON
    );
    expect(await screen.findByText('On hold')).toBeVisible();
    await waitFor(() => expect(screen.getByText(/3 h 0 min left/)).toBeVisible());
    expect(screen.queryByText('Offers welcome')).not.toBeInTheDocument();
  });

  it('does not say "On hold" once the hold is over', async () => {
    const until = new Date(Date.now() - 60 * 1000).toISOString();
    const { container } = render(
      <OffersNote listing={listingOf({ metadata: { capeswapOfferHold: { until } } }, 0)} />,
      ON
    );
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the private price to the buyer it is for', () => {
    render(
      <OffersNote
        listing={listingOf()}
        heartsPrice={{ priceInCents: 9000, until: '2026-12-18T12:00:00.000Z' }}
      />,
      ON
    );
    expect(screen.getByText('Private price for you: $90.00')).toBeVisible();
    expect(screen.getByText(/First to pay gets it/)).toBeVisible();
  });
});

describe('SendHeartsOffer (offers, Build 6)', () => {
  const SELLER = { canSend: true, nextAt: null, maxInCents: 9500, hearts: 4, active: null };

  it('shows nothing while the switch is off, or before the server answered', () => {
    const off = render(
      <SendHeartsOffer listing={listingOf()} seller={SELLER} onSent={noop} />,
      OFF
    );
    expect(off.container).toBeEmptyDOMElement();
    off.unmount();
    const waiting = render(
      <SendHeartsOffer listing={listingOf()} seller={null} onSent={noop} />,
      ON
    );
    expect(waiting.container).toBeEmptyDOMElement();
  });

  it('sends one private price that is at least 5% off', async () => {
    serverAnswers({ hearts: { ok: true, sent: 4 } });
    const onSent = jest.fn();
    const user = userEvent.setup();
    render(<SendHeartsOffer listing={listingOf()} seller={SELLER} onSent={onSent} />, ON);
    expect(screen.getByText('4 people hearted this listing.')).toBeVisible();
    const input = screen.getByLabelText('Private price');
    const send = screen.getByRole('button', { name: 'Send to Hearts' });
    expect(send).toBeDisabled();

    await user.type(input, '96');
    expect(screen.getByText('The private price has to be $95.00 or less.')).toBeVisible();
    expect(send).toBeDisabled();

    await user.clear(input);
    await user.type(input, '90');
    await user.click(send);
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(bodyOfCall('hearts')).toEqual({ listingId: LISTING_ID, priceInCents: 9000 });
  });

  it('says when the next one can be sent, with no form before then', () => {
    render(
      <SendHeartsOffer
        listing={listingOf()}
        seller={{
          ...SELLER,
          canSend: false,
          nextAt: '2026-12-23T12:00:00.000Z',
          active: { priceInCents: 9000, until: '2026-12-18T12:00:00.000Z' },
        }}
        onSent={noop}
      />,
      ON
    );
    expect(screen.getByText(/You can send the next one on/)).toBeVisible();
    expect(screen.getByText(/Your private price of \$90\.00 runs until/)).toBeVisible();
    expect(screen.queryByLabelText('Private price')).not.toBeInTheDocument();
  });

  it('shows no form while nobody hearted the listing, and one when the count is not known', () => {
    const none = render(
      <SendHeartsOffer listing={listingOf()} seller={{ ...SELLER, hearts: 0 }} onSent={noop} />,
      ON
    );
    expect(screen.getByText('No hearts yet.')).toBeVisible();
    expect(screen.queryByLabelText('Private price')).not.toBeInTheDocument();
    none.unmount();
    render(
      <SendHeartsOffer listing={listingOf()} seller={{ ...SELLER, hearts: null }} onSent={noop} />,
      ON
    );
    expect(screen.getByLabelText('Private price')).toBeVisible();
  });
});

describe('OfferRow (offers, Build 6)', () => {
  const NOW = Date.parse('2026-12-16T12:00:00.000Z');
  const txOf = (lastTransition, note, changes = {}) => ({
    id: new UUID(TX_ID),
    type: 'transaction',
    attributes: {
      lastTransition,
      lastTransitionedAt: new Date('2026-12-16T10:00:00.000Z'),
      payinTotal: new Money(8599, 'USD'),
      payoutTotal: new Money(7799, 'USD'),
      metadata: { capeswapOffer: note },
      ...changes,
    },
    listing: listingOf(),
  });
  const FIRST = { amounts: [{ by: 'customer', inCents: 8000, at: '2026-12-16T10:00:00.000Z' }] };
  const COUNTERED = {
    amounts: [...FIRST.amounts, { by: 'provider', inCents: 9000, at: '2026-12-16T10:00:00.000Z' }],
  };
  const row = (tx, role, onChanged = noop) =>
    render(
      <ul>
        <OfferRow tx={tx} role={role} now={NOW} onChanged={onChanged} />
      </ul>,
      ON
    );

  it('gives the seller Accept, Counter and Decline, one tap each, with the time left', async () => {
    serverAnswers({ answer: { ok: true } });
    const onChanged = jest.fn();
    const user = userEvent.setup();
    row(txOf('transition/make-offer-1', FIRST), 'provider', onChanged);
    const item = screen.getByRole('listitem');
    expect(within(item).getByText('A buyer offered $80.00.')).toBeVisible();
    expect(within(item).getByText('22 h 0 min left')).toBeVisible();
    expect(
      within(item)
        .getAllByRole('button')
        .map(b => b.textContent)
    ).toEqual(['Accept', 'Counter', 'Decline']);
    // No name of the other side, and no message box
    expect(within(item).queryByRole('textbox')).not.toBeInTheDocument();

    await user.click(within(item).getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(bodyOfCall('answer')).toEqual({ transactionId: TX_ID, action: 'accept' });
  });

  it('lets the seller counter with an amount above the offer and below the price', async () => {
    serverAnswers({ answer: { ok: true } });
    const user = userEvent.setup();
    row(txOf('transition/make-offer-1', FIRST), 'provider');
    await user.click(screen.getByRole('button', { name: 'Counter' }));
    const input = screen.getByLabelText('Your counter');
    await user.type(input, '80');
    expect(screen.getByText("It has to be more than the buyer's offer.")).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await user.clear(input);
    await user.type(input, '90');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(bodyOfCall('answer')).toEqual({
        transactionId: TX_ID,
        action: 'counter',
        amountInCents: 9000,
      })
    );
  });

  it('lets the buyer only withdraw while the seller has the turn', () => {
    row(txOf('transition/make-offer-1', FIRST), 'customer');
    expect(screen.getByText('You offered $80.00. Waiting for the seller.')).toBeVisible();
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Withdraw offer']);
  });

  it('gives the buyer Accept, Counter and Decline after a counter', async () => {
    serverAnswers({ make: { ok: true, transactionId: TX_ID, auto: null } });
    const user = userEvent.setup();
    row(txOf('transition/counter-offer-1', COUNTERED), 'customer');
    expect(screen.getByText('The seller countered with $90.00.')).toBeVisible();
    expect(screen.getByText('So far: buyer $80.00 › seller $90.00')).toBeVisible();
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual([
      'Accept',
      'Counter',
      'Decline',
    ]);
    await user.click(screen.getByRole('button', { name: 'Counter' }));
    await user.type(screen.getByLabelText('Your new offer'), '85');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(bodyOfCall('make')).toEqual({ transactionId: TX_ID, amountInCents: 8500 })
    );
  });

  it('gives the buyer "Pay now" on an accepted offer, with the failed-deal rule', () => {
    const accepted = { ...FIRST, acceptedInCents: 8000, acceptedAt: '2026-12-16T10:00:00.000Z' };
    row(txOf('transition/accept-offer-1', accepted), 'customer');
    expect(screen.getByText(/Accepted at \$80\.00\. The item is held for you/)).toHaveTextContent(
      'it counts as one failed deal'
    );
    expect(screen.getByRole('link', { name: 'Pay now' })).toHaveAttribute(
      'href',
      `/order/${TX_ID}`
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('takes the buttons away once the time is up, before Sharetribe ends the offer', () => {
    const late = { lastTransitionedAt: new Date('2026-12-15T11:59:00.000Z') };
    const forSeller = row(txOf('transition/make-offer-1', FIRST, late), 'provider');
    expect(screen.getByText('Time is up')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    forSeller.unmount();
    // An accepted offer whose hold ran out: no Pay now
    const held = {
      ...FIRST,
      acceptedInCents: 8000,
      acceptedAt: '2026-12-15T11:59:00.000Z',
    };
    row(txOf('transition/accept-offer-1', held, late), 'customer');
    expect(screen.getByText('Time is up')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Pay now' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('ends kindly, with nothing left to press', () => {
    const closed = row(txOf('transition/close-offer-1', FIRST), 'customer');
    expect(screen.getByText(/Thank you for the offer/)).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    closed.unmount();

    const accepted = { ...FIRST, acceptedInCents: 8000, acceptedAt: '2026-12-15T10:00:00.000Z' };
    row(txOf('transition/expire-offer-hold', accepted), 'customer');
    expect(screen.getByText(/It counts as one failed deal/)).toBeVisible();
  });

  it('shows what is true now when someone else moved first', async () => {
    serverAnswers({ answer: { ok: false, error: 'moved-on' } });
    const onChanged = jest.fn();
    const user = userEvent.setup();
    row(txOf('transition/make-offer-1', FIRST), 'provider', onChanged);
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(
      await screen.findByText('This offer just changed. Here is where it stands now.')
    ).toBeVisible();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('is not a row for an order that is not an unpaid offer', () => {
    row(txOf('transition/confirm-payment', FIRST), 'customer');
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('says how an offer ended in words for the person looking', () => {
    const cases = [
      // The seller declined: the seller reads "You", the buyer is thanked
      ['transition/decline-offer-1', 'provider', 'You declined this offer.'],
      ['transition/decline-offer-1', 'customer', 'This offer was declined. Thanks for trying.'],
      // The seller's "Decline right away below" amount
      [
        'transition/make-offer-1-auto-decline',
        'provider',
        'Declined right away. It was below the amount you set.',
      ],
      [
        'transition/make-offer-1-auto-decline',
        'customer',
        'This offer was declined. Thanks for trying.',
      ],
      // The buyer declined the seller's counter
      ['transition/decline-counter-1', 'customer', "You declined the seller's counter."],
      ['transition/decline-counter-1', 'provider', 'The buyer declined your counter.'],
      // The buyer withdrew
      ['transition/withdraw-offer-1', 'customer', 'You withdrew this offer.'],
      ['transition/withdraw-offer-1', 'provider', 'The buyer withdrew this offer.'],
      // The item sold or the listing closed: only the buyer is thanked for the offer
      [
        'transition/close-offer-1',
        'provider',
        'This offer ended because the item sold or the listing closed.',
      ],
      [
        'transition/close-offer-1',
        'customer',
        'This offer ended because the item sold or the listing closed. Thank you for the offer.',
      ],
    ];
    cases.forEach(([lastTransition, role, words]) => {
      const { unmount } = row(txOf(lastTransition, FIRST), role);
      expect(screen.getByText(words)).toBeVisible();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      unmount();
    });
  });

  it('puts the focus on the new status once the own answer went through', async () => {
    serverAnswers({ answer: { ok: true } });
    const user = userEvent.setup();
    const view = row(txOf('transition/make-offer-1', FIRST), 'provider', () =>
      // The list loads again and the row shows the declined offer
      view.rerender(
        <ul>
          <OfferRow
            tx={txOf('transition/decline-offer-1', FIRST)}
            role="provider"
            now={NOW}
            onChanged={noop}
          />
        </ul>
      )
    );
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() =>
      expect(screen.getByText('You declined this offer.').closest('p')).toHaveFocus()
    );
  });
});
