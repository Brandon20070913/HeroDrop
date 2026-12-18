/**
 * CapeSwap offers, Build 6B (OFFERS_AUTOPAY): "Pay automatically if the seller accepts" on the
 * offer sheet and on the Offers tab.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { createCurrentUser, createListing, createStock, createUser } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import { MakeOffer, OfferRow } from './index';

const { screen, userEvent, waitFor } = testingLibrary;
const { Money, UUID } = sdkTypes;

const LISTING_ID = '00000000-0000-4000-8000-0000000000b1';
const TX_ID = '00000000-0000-4000-8000-0000000000b2';
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const buyer = createCurrentUser('buyer');
const stateWith = (autopay, fast = true) => ({
  messages,
  withPortals: true,
  initialState: {
    capeswapBuying: { switches: { offers: true, offersAutopay: autopay, checkoutFast: fast } },
    auth: { isAuthenticated: true },
    user: { currentUser: buyer },
  },
});
const ON = stateWith(true);
const OFF = stateWith(false);
// The faster checkout, with its address book, is off
const NO_ADDRESS_BOOK = stateWith(true, false);

const listingOf = () =>
  createListing(
    LISTING_ID,
    {
      price: new Money(10000, 'USD'),
      publicData: { unitType: 'item', listingType: 'sell-items' },
      metadata: {},
    },
    { author: createUser('seller'), currentStock: createStock('stock', { quantity: 1 }) }
  );

const READY = {
  ready: true,
  needs: [],
  card: { brand: 'visa', last4: '4242' },
  addressLines: ['Sam Sample', '1 Sample St', 'Los Angeles, CA 90001'],
};
const CAN_OFFER = {
  ok: true,
  canOffer: true,
  problem: null,
  priceInCents: 10000,
  minPercent: 60,
  minInCents: 6000,
  shippingInCents: 599,
  picks: [],
  left: 3,
  autopay: READY,
};

const realFetch = window.fetch;
afterEach(() => {
  window.fetch = realFetch;
});
const serverAnswers = answers => {
  window.fetch = jest.fn(url => {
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
const BOX = 'Pay automatically if the seller accepts';

const openSheet = async (user, options = ON) => {
  render(<MakeOffer listing={listingOf()} onManageDisableScrolling={noop} />, options);
  await user.click(screen.getByRole('button', { name: 'Make offer' }));
  return screen.findByLabelText('Your offer');
};

describe('the offer sheet (Build 6B)', () => {
  it('has no tick box when the server offers none', async () => {
    serverAnswers({ check: { ...CAN_OFFER, autopay: null } });
    await openSheet(userEvent.setup(), OFF);
    expect(screen.queryByText(BOX)).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('leaves the box unticked, and sends a plain offer unless the buyer ticks it', async () => {
    serverAnswers({ check: CAN_OFFER, make: { ok: true, transactionId: TX_ID, auto: null } });
    const user = userEvent.setup();
    const input = await openSheet(user);
    expect(screen.getByRole('checkbox', { name: BOX })).not.toBeChecked();
    await user.type(input, '80');
    await user.click(screen.getByRole('button', { name: 'Send offer of $80.00' }));
    await screen.findByRole('heading', { name: 'Offer sent' });
    expect(bodyOfCall('make')).toEqual({ listingId: LISTING_ID, amountInCents: 8000 });
    expect(screen.queryByText(/we charge your saved card right away/)).not.toBeInTheDocument();
  });

  it('says which card, how much, where it ships and what happens when the charge fails', async () => {
    serverAnswers({ check: CAN_OFFER, make: { ok: true, transactionId: TX_ID, auto: null } });
    const user = userEvent.setup();
    const input = await openSheet(user);
    const box = screen.getByRole('checkbox', { name: BOX });
    // Before an amount is typed there is no total to show
    expect(box).toHaveAccessibleDescription(
      /we charge your offer plus the listed shipping to your Visa card ending in 4242 right away/
    );
    await user.type(input, '80');
    expect(box).toHaveAccessibleDescription(
      /we charge \$85\.99 to your Visa card ending in 4242 right away/
    );
    expect(box).toHaveAccessibleDescription(
      /Ships to: Sam Sample, 1 Sample St, Los Angeles, CA 90001/
    );
    expect(box).toHaveAccessibleDescription(
      /No codes or rewards are used\. If the charge fails, the item is held and you have 24 hours to pay\./
    );

    await user.click(box);
    await user.click(screen.getByRole('button', { name: 'Send offer of $80.00' }));
    await screen.findByRole('heading', { name: 'Offer sent' });
    // The total the buyer was shown goes along: the charge is never more than that
    expect(bodyOfCall('make')).toEqual({
      listingId: LISTING_ID,
      amountInCents: 8000,
      autopay: true,
      seenTotalInCents: 8599,
    });
    expect(
      screen.getByText('If the seller accepts, we charge your saved card right away.')
    ).toBeVisible();
    expect(document.body.textContent).not.toMatch(BANNED);
  });

  it('shows the new total when the shipping went up after the sheet opened', async () => {
    const user = userEvent.setup();
    let checks = 0;
    window.fetch = jest.fn(url => {
      const isCheck = `${url}`.includes('/offers/check');
      checks += isCheck ? 1 : 0;
      const body = isCheck
        ? { ...CAN_OFFER, shippingInCents: checks > 1 ? 1500 : 599 }
        : { ok: false, error: 'autopay-total-changed' };
      const ok = body.ok !== false;
      return Promise.resolve({ ok, status: ok ? 200 : 409, json: () => Promise.resolve(body) });
    });
    const input = await openSheet(user);
    await user.type(input, '80');
    await user.click(screen.getByRole('checkbox', { name: BOX }));
    await user.click(screen.getByRole('button', { name: 'Send offer of $80.00' }));
    expect(
      await screen.findByText(
        'The total changed since you opened this. Check the new total and send again.'
      )
    ).toBeVisible();
    // The sheet asked again: the box shows the new total, and the typed amount stayed
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: BOX })).toHaveAccessibleDescription(
        /we charge \$95\.00 to your Visa card/
      )
    );
    expect(screen.getByLabelText('Your offer')).toHaveValue('80');
    expect(screen.queryByRole('heading', { name: 'Offer sent' })).not.toBeInTheDocument();
  });

  it('says what to save first instead of a box, with the way to the card page', async () => {
    serverAnswers({
      check: {
        ...CAN_OFFER,
        autopay: { ready: false, needs: ['card', 'address'], card: null, addressLines: null },
      },
    });
    await openSheet(userEvent.setup());
    expect(screen.getByText(BOX)).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText(/To use this, save a card in/)).toHaveTextContent(
      'To use this, save a card in Payment methods and a shipping address first.'
    );
    expect(screen.getByRole('link', { name: 'Payment methods' })).toHaveAttribute(
      'href',
      '/account/payment-methods'
    );
  });

  // CapeSwap US address: a saved address with no state or no 5-digit ZIP code is fixed first
  it('says the saved address needs a fix, with the way to the Addresses page', async () => {
    serverAnswers({
      check: {
        ...CAN_OFFER,
        autopay: {
          ready: false,
          needs: ['address-fix'],
          card: { brand: 'visa', last4: '4242' },
          addressLines: ['Sam Sample', '1 Sample St', 'Los Angeles, CA 9000'],
        },
      },
    });
    await openSheet(userEvent.setup());
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText(/Not available yet/)).toHaveTextContent(
      'Not available yet: your saved address needs a state and a 5-digit ZIP code. Fix it in Addresses.'
    );
    expect(screen.getByRole('link', { name: 'Addresses' })).toHaveAttribute(
      'href',
      '/account/addresses'
    );
  });

  it('says so when the offer was accepted at once and the card was charged', async () => {
    serverAnswers({
      check: CAN_OFFER,
      make: { ok: true, transactionId: TX_ID, auto: 'accept', autopay: 'paid' },
    });
    const user = userEvent.setup();
    const input = await openSheet(user);
    await user.type(input, '95');
    await user.click(screen.getByRole('checkbox', { name: BOX }));
    await user.click(screen.getByRole('button', { name: 'Send offer of $95.00' }));
    expect(await screen.findByRole('heading', { name: 'Offer accepted and paid' })).toBeVisible();
    expect(screen.getByText(/We charged your saved card/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'See your order' })).toHaveAttribute(
      'href',
      `/order/${TX_ID}`
    );
    expect(screen.queryByRole('link', { name: 'Pay now' })).not.toBeInTheDocument();
  });

  it('goes to "Pay now" when the card could not be charged', async () => {
    serverAnswers({
      check: CAN_OFFER,
      make: { ok: true, transactionId: TX_ID, auto: 'accept', autopay: 'failed' },
    });
    const user = userEvent.setup();
    const input = await openSheet(user);
    await user.type(input, '95');
    await user.click(screen.getByRole('checkbox', { name: BOX }));
    await user.click(screen.getByRole('button', { name: 'Send offer of $95.00' }));
    expect(await screen.findByRole('heading', { name: 'Offer accepted' })).toBeVisible();
    expect(
      screen.getByText('We could not charge your saved card. Nothing was paid.')
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Pay now' })).toBeVisible();
  });

  it('shows the server’s refusal of the box in plain words', async () => {
    serverAnswers({ check: CAN_OFFER, make: { ok: false, error: 'autopay-card' } });
    const user = userEvent.setup();
    const input = await openSheet(user);
    await user.type(input, '80');
    await user.click(screen.getByRole('checkbox', { name: BOX }));
    await user.click(screen.getByRole('button', { name: 'Send offer of $80.00' }));
    expect(
      await screen.findByText(
        'Save a card first to pay automatically. Or untick the box and send again.'
      )
    ).toBeVisible();
  });

  it('says when the server refused the box because the saved address needs a fix', async () => {
    serverAnswers({ check: CAN_OFFER, make: { ok: false, error: 'autopay-address-fix' } });
    const user = userEvent.setup();
    const input = await openSheet(user);
    await user.type(input, '80');
    await user.click(screen.getByRole('checkbox', { name: BOX }));
    await user.click(screen.getByRole('button', { name: 'Send offer of $80.00' }));
    expect(
      await screen.findByText(
        'Your saved address needs a state and a 5-digit ZIP code. Fix it, or untick the box and send again.'
      )
    ).toBeVisible();
  });
});

describe('one offer on the Offers tab (Build 6B)', () => {
  const NOW = Date.parse('2026-12-16T12:00:00.000Z');
  const AT = '2026-12-16T10:00:00.000Z';
  const txOf = (lastTransition, note) => ({
    id: new UUID(TX_ID),
    type: 'transaction',
    attributes: {
      lastTransition,
      lastTransitionedAt: new Date(AT),
      payinTotal: new Money(8599, 'USD'),
      payoutTotal: new Money(7799, 'USD'),
      metadata: { capeswapOffer: note },
    },
    listing: listingOf(),
  });
  const CHOSEN = {
    amounts: [{ by: 'customer', inCents: 8000, at: AT }],
    autopayOk: true,
    autopay: { forInCents: 8000, maxTotalInCents: 8599, addressId: 'home01', at: AT },
  };
  const COUNTERED = {
    amounts: [...CHOSEN.amounts, { by: 'provider', inCents: 9000, at: AT }],
    autopayOk: true,
  };
  const row = (tx, role, options = ON, onChanged = noop) =>
    render(
      <ul>
        <OfferRow tx={tx} role={role} now={NOW} onChanged={onChanged} />
      </ul>,
      options
    );

  it('tells the seller "Pays instantly if you accept", and what happens if the card fails', () => {
    row(txOf('transition/make-offer-1', CHOSEN), 'provider');
    expect(screen.getByText('Pays instantly if you accept')).toBeVisible();
    expect(screen.getByText(/If the charge fails, the buyer has 24 hours to pay/)).toBeVisible();
    // Never the buyer's card, address or name
    expect(document.body.textContent).not.toMatch(/home01|4242|Sample/);
  });

  it('says nothing of it for a plain offer, or while the build is off', () => {
    const plain = row(
      txOf('transition/make-offer-1', { amounts: CHOSEN.amounts, autopayOk: true }),
      'provider'
    );
    expect(screen.queryByText('Pays instantly if you accept')).not.toBeInTheDocument();
    plain.unmount();
    const off = row(txOf('transition/make-offer-1', CHOSEN), 'provider', OFF);
    expect(screen.queryByText('Pays instantly if you accept')).not.toBeInTheDocument();
    off.unmount();
    row(txOf('transition/make-offer-1', CHOSEN), 'provider', NO_ADDRESS_BOOK);
    expect(screen.queryByText('Pays instantly if you accept')).not.toBeInTheDocument();
  });

  it('reminds the buyer of their choice and the most they pay', () => {
    row(txOf('transition/make-offer-1', CHOSEN), 'customer');
    expect(
      screen.getByText(
        'You chose to pay automatically if the seller accepts. The most you pay: $85.99.'
      )
    ).toBeVisible();
  });

  it('hands the server’s answer on when the seller accepts', async () => {
    serverAnswers({
      answer: { ok: true, transactionId: TX_ID, state: 'purchased', autopay: 'paid' },
    });
    const onChanged = jest.fn();
    const user = userEvent.setup();
    row(txOf('transition/make-offer-1', CHOSEN), 'provider', ON, onChanged);
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(onChanged.mock.calls[0][0]).toMatchObject({ autopay: 'paid', transactionId: TX_ID });
  });

  it('tells both sides when the card could not be charged', () => {
    const failed = {
      amounts: CHOSEN.amounts,
      acceptedInCents: 8000,
      acceptedAt: AT,
      autopayOk: true,
      autopayFailed: { at: AT, reason: 'card' },
    };
    const forBuyer = row(txOf('transition/accept-offer-1', failed), 'customer');
    expect(
      screen.getByText(
        'We could not charge your saved card. Nothing was paid. Pay now to keep the item.'
      )
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Pay now' })).toBeVisible();
    forBuyer.unmount();
    row(txOf('transition/accept-offer-1', failed), 'provider');
    expect(
      screen.getByText(
        "The buyer's card could not be charged. The buyer has until the time is up to pay."
      )
    ).toBeVisible();
  });

  it('tells both sides when the saved address was the reason', () => {
    const failed = {
      amounts: CHOSEN.amounts,
      acceptedInCents: 8000,
      acceptedAt: AT,
      autopayOk: true,
      autopayFailed: { at: AT, reason: 'address' },
    };
    const forBuyer = row(txOf('transition/accept-offer-1', failed), 'customer');
    expect(
      screen.getByText(
        'We could not use your saved address, so we did not charge your card. Nothing was paid. Pay now to keep the item, and check the address at checkout.'
      )
    ).toBeVisible();
    expect(screen.queryByText(/could not charge your saved card/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pay now' })).toBeVisible();
    forBuyer.unmount();
    row(txOf('transition/accept-offer-1', failed), 'provider');
    expect(
      screen.getByText(
        "The buyer's saved address could not be used, so their card was not charged. The buyer has until the time is up to pay."
      )
    ).toBeVisible();
    expect(screen.queryByText(/card could not be charged/)).not.toBeInTheDocument();
    // Never the buyer's address itself
    expect(document.body.textContent).not.toMatch(/home01|Sample/);
  });

  it.each(['total', 'error'])('keeps the card lines when the reason is %s', reason => {
    const failed = {
      amounts: CHOSEN.amounts,
      acceptedInCents: 8000,
      acceptedAt: AT,
      autopayOk: true,
      autopayFailed: { at: AT, reason },
    };
    const forBuyer = row(txOf('transition/accept-offer-1', failed), 'customer');
    expect(
      screen.getByText(
        'We could not charge your saved card. Nothing was paid. Pay now to keep the item.'
      )
    ).toBeVisible();
    forBuyer.unmount();
    row(txOf('transition/accept-offer-1', failed), 'provider');
    expect(
      screen.getByText(
        "The buyer's card could not be charged. The buyer has until the time is up to pay."
      )
    ).toBeVisible();
  });

  it('lets the buyer tick the box with their next offer', async () => {
    serverAnswers({
      check: { ...CAN_OFFER, canOffer: false, problem: 'already-open' },
      make: { ok: true, transactionId: TX_ID, auto: null },
    });
    const user = userEvent.setup();
    row(txOf('transition/counter-offer-1', COUNTERED), 'customer');
    await user.click(screen.getByRole('button', { name: 'Counter' }));
    const box = await screen.findByRole('checkbox', { name: BOX });
    expect(box).not.toBeChecked();
    await user.type(screen.getByLabelText('Your new offer'), '85');
    expect(box).toHaveAccessibleDescription(/we charge \$90\.99 to your Visa card ending in 4242/);
    await user.click(box);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(bodyOfCall('make')).toEqual({
        transactionId: TX_ID,
        amountInCents: 8500,
        autopay: true,
        seenTotalInCents: 9099,
      })
    );
  });

  it('offers no box for an offer that started before the build was on', async () => {
    serverAnswers({ check: { ...CAN_OFFER, canOffer: false, problem: 'already-open' } });
    const user = userEvent.setup();
    row(txOf('transition/counter-offer-1', { amounts: COUNTERED.amounts }), 'customer');
    await user.click(screen.getByRole('button', { name: 'Counter' }));
    expect(screen.getByLabelText('Your new offer')).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('is not a row once the card was charged: it is an order then', () => {
    row(txOf('transition/autopay-offer', CHOSEN), 'customer');
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });
});
