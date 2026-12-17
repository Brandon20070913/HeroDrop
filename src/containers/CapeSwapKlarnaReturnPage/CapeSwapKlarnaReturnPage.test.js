import React from 'react';
import '@testing-library/jest-dom';
import { useLocation } from 'react-router-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import {
  createCurrentUser,
  createListing,
  createTransaction,
  createUser,
} from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { payAnotherWay } from '../../util/capeswapKlarna';
import { storeData, storedData } from '../CheckoutPage/CheckoutPageSessionHelpers';

import { finishKlarnaOrder, readKlarnaOrder } from './CapeSwapKlarnaReturnPage.duck';
import CapeSwapKlarnaReturnPage from './CapeSwapKlarnaReturnPage';

jest.mock('./CapeSwapKlarnaReturnPage.duck', () => ({
  readKlarnaOrder: jest.fn(),
  finishKlarnaOrder: jest.fn(),
}));
jest.mock('../../util/capeswapKlarna', () => ({
  ...jest.requireActual('../../util/capeswapKlarna'),
  payAnotherWay: jest.fn(),
}));

const { Money } = sdkTypes;
const { screen, act, waitFor, userEvent } = testingLibrary;

// Klarna at checkout (CHECKOUT_KLARNA): the page Klarna sends the buyer back to. With a
// stand-in for Stripe and for Sharetribe. In tests a message shows as its own name.

const ORDER = 'order-klarna-1';
const SECRET = 'pi_test_secret_test';
const T = 'HeroDrop.checkoutKlarna.return';
const CHECKOUT_KEY = 'CheckoutPage';

const listing = createListing('listing1', {}, { author: createUser('author') });

const orderAfter = lastTransition => {
  const tx = createTransaction({
    id: ORDER,
    total: new Money(6500, 'USD'),
    lastTransition,
    transitions: [{ createdAt: new Date(), by: 'customer', transition: lastTransition }],
    listing,
  });
  tx.attributes.protectedData = {
    stripePaymentIntents: {
      default: { stripePaymentIntentId: 'pi_test', stripePaymentIntentClientSecret: SECRET },
    },
  };
  return tx;
};
const WAITING = 'transition/request-klarna-payment';

// Shows where the page sent the buyer
const Where = () => {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}</div>;
};
const where = () => screen.getByTestId('where').textContent;

describe('the "back from Klarna" page', () => {
  let stripe;
  let buyer;

  // What Sharetribe answers when the order is read: one answer after another
  const ordersRead = (...orders) => {
    const answers = [...orders];
    readKlarnaOrder.mockImplementation(() => () => {
      const next = answers.length > 1 ? answers.shift() : answers[0];
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    });
  };
  // What Stripe says about the payment
  const paymentIs = (status, more = {}) => {
    stripe.retrievePaymentIntent.mockResolvedValue({ paymentIntent: { status, ...more } });
  };

  const open = async () => {
    render(
      <>
        <CapeSwapKlarnaReturnPage params={{ id: ORDER }} />
        <Where />
      </>,
      { initialState: { user: { currentUser: buyer } } }
    );
    await act(() => Promise.resolve());
  };
  const press = async name => {
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name }));
    });
  };

  beforeEach(() => {
    buyer = createCurrentUser('buyer');
    stripe = {
      retrievePaymentIntent: jest.fn(),
      confirmKlarnaPayment: jest.fn(() => Promise.resolve({})),
    };
    window.Stripe = jest.fn(() => stripe);
    window.matchMedia = jest.fn(() => ({
      matches: true,
      addEventListener: () => null,
      removeEventListener: () => null,
    }));
    readKlarnaOrder.mockReset();
    finishKlarnaOrder.mockReset();
    finishKlarnaOrder.mockImplementation(() => () => Promise.resolve({}));
    payAnotherWay.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    delete window.Stripe;
    console.error.mockRestore(); // eslint-disable-line no-console
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  describe('the payment went through', () => {
    it('finishes the order and shows it', async () => {
      ordersRead(orderAfter(WAITING));
      paymentIs('succeeded');
      storeData({ quantity: 1 }, listing, orderAfter(WAITING), CHECKOUT_KEY);
      await open();
      await waitFor(() => expect(where()).toBe(`/order/${ORDER}`));
      // Stripe was asked with the order's own secret, and Sharetribe finished the order
      expect(stripe.retrievePaymentIntent).toHaveBeenCalledWith(SECRET);
      expect(finishKlarnaOrder).toHaveBeenCalledTimes(1);
      expect(finishKlarnaOrder.mock.calls[0][0].uuid).toBe(ORDER);
      // Checkout starts clean next time
      expect(storedData(CHECKOUT_KEY)).toEqual({});
    });

    it.each(['processing', 'requires_capture'])('counts "%s" as through too', async status => {
      ordersRead(orderAfter(WAITING));
      paymentIs(status);
      await open();
      await waitFor(() => expect(where()).toBe(`/order/${ORDER}`));
      expect(finishKlarnaOrder).toHaveBeenCalledTimes(1);
    });

    it('goes straight to the order when CapeSwap’s server finished it already', async () => {
      ordersRead(orderAfter('transition/operator-confirm-klarna-payment'));
      await open();
      await waitFor(() => expect(where()).toBe(`/order/${ORDER}`));
      expect(stripe.retrievePaymentIntent).not.toHaveBeenCalled();
      expect(finishKlarnaOrder).not.toHaveBeenCalled();
    });

    it('goes to the order when the server finished it in the same moment', async () => {
      // Finishing is refused, because the order is no longer waiting. Read again, it is paid.
      ordersRead(orderAfter(WAITING), orderAfter('transition/operator-confirm-klarna-payment'));
      paymentIs('succeeded');
      finishKlarnaOrder.mockImplementation(() => () =>
        Promise.reject(Object.assign(new Error('refused'), { status: 409 }))
      );
      await open();
      await waitFor(() => expect(where()).toBe(`/order/${ORDER}`));
    });

    it('says it could not check, with "Check again", when finishing fails and the order still waits', async () => {
      ordersRead(orderAfter(WAITING));
      paymentIs('succeeded');
      finishKlarnaOrder.mockImplementation(() => () => Promise.reject(new Error('offline')));
      await open();
      expect(await screen.findByText(`${T}.problem.title`)).toBeInTheDocument();
      expect(where()).toBe('/');
      // Pressing it looks again, and this time it works
      finishKlarnaOrder.mockImplementation(() => () => Promise.resolve({}));
      await press(`${T}.checkAgain`);
      await waitFor(() => expect(where()).toBe(`/order/${ORDER}`));
    });
  });

  describe('the buyer has not finished at Klarna', () => {
    it('finishes nothing and offers to go on with Klarna or to pay with a card', async () => {
      ordersRead(orderAfter(WAITING));
      paymentIs('requires_action');
      await open();
      expect(await screen.findByText(`${T}.open.title`)).toBeInTheDocument();
      expect(finishKlarnaOrder).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: 'HeroDrop.checkoutKlarna.continue' })
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: `${T}.payWithCard` })).toBeInTheDocument();
      expect(where()).toBe('/');
    });
  });

  describe('Klarna said no, or the buyer stopped', () => {
    it.each(['requires_payment_method', 'canceled'])(
      'says nothing was charged and offers a card first, for "%s"',
      async status => {
        ordersRead(orderAfter(WAITING));
        paymentIs(status);
        await open();
        expect(await screen.findByText(`${T}.failed.title`)).toBeInTheDocument();
        expect(screen.getByText(`${T}.failed.text`)).toBeInTheDocument();
        expect(finishKlarnaOrder).not.toHaveBeenCalled();
        const buttons = screen.getAllByRole('button').map(b => b.textContent);
        expect(buttons.indexOf(`${T}.payWithCard`)).toBeLessThan(buttons.indexOf(`${T}.tryAgain`));
      }
    );

    it('"Try Klarna again" sends the buyer to Klarna for the same order', async () => {
      ordersRead(orderAfter(WAITING));
      paymentIs('requires_payment_method');
      await open();
      await screen.findByText(`${T}.failed.title`);
      await press(`${T}.tryAgain`);
      expect(stripe.confirmKlarnaPayment).toHaveBeenCalledTimes(1);
      const [secret, options] = stripe.confirmKlarnaPayment.mock.calls[0];
      expect(secret).toBe(SECRET);
      expect(options.return_url).toMatch(new RegExp(`/order/${ORDER}/klarna-return$`));
      expect(options.payment_method.billing_details).toEqual({
        email: buyer.attributes.email,
        name: expect.any(String),
        address: { country: 'US' },
      });
    });

    it('says the press did not work when Stripe refuses to start again', async () => {
      ordersRead(orderAfter(WAITING));
      paymentIs('requires_payment_method');
      stripe.confirmKlarnaPayment.mockResolvedValue({ error: { message: 'no' } });
      await open();
      await screen.findByText(`${T}.failed.title`);
      await press(`${T}.tryAgain`);
      expect(await screen.findByText(`${T}.pressFailed`)).toBeInTheDocument();
      expect(screen.getByText(`${T}.failed.title`)).toBeInTheDocument();
    });
  });

  describe('"Pay with a card instead"', () => {
    const failedAtKlarna = async () => {
      ordersRead(orderAfter(WAITING));
      paymentIs('requires_payment_method');
      await open();
      await screen.findByText(`${T}.failed.title`);
    };

    it('ends the wait and opens checkout again with what the buyer had picked', async () => {
      storeData(
        { quantity: 1, deliveryMethod: 'shipping' },
        listing,
        orderAfter(WAITING),
        CHECKOUT_KEY
      );
      payAnotherWay.mockResolvedValue('ended');
      await failedAtKlarna();
      await press(`${T}.payWithCard`);
      expect(payAnotherWay).toHaveBeenCalledWith(ORDER);
      await waitFor(() => expect(where()).toMatch(/^\/l\/.+\/listing1\/checkout$/));
      // Checkout starts a new order: the old one is not carried along
      const kept = storedData(CHECKOUT_KEY);
      expect(kept.orderData).toEqual({ quantity: 1, deliveryMethod: 'shipping' });
      expect(kept.listing.id.uuid).toBe('listing1');
      expect(kept.transaction).toBeFalsy();
    });

    it('goes back to the item when checkout’s choices are not in this browser', async () => {
      payAnotherWay.mockResolvedValue('ended');
      await failedAtKlarna();
      await press(`${T}.payWithCard`);
      await waitFor(() => expect(where()).toMatch(/^\/l\/.+\/listing1$/));
    });

    it('shows the order when the Klarna payment went through after all', async () => {
      payAnotherWay.mockResolvedValue('paid');
      await failedAtKlarna();
      await press(`${T}.payWithCard`);
      await waitFor(() => expect(where()).toBe(`/order/${ORDER}`));
    });

    it('says the press did not work when the server could not end the wait', async () => {
      payAnotherWay.mockResolvedValue(null);
      await failedAtKlarna();
      await press(`${T}.payWithCard`);
      expect(await screen.findByText(`${T}.pressFailed`)).toBeInTheDocument();
      expect(where()).toBe('/');
    });
  });

  describe('the wait is over', () => {
    it.each(['transition/expire-klarna-payment', 'transition/cancel-klarna-payment'])(
      'says nothing was charged and links back to the item, after %s',
      async last => {
        ordersRead(orderAfter(last));
        storeData({ quantity: 1 }, listing, orderAfter(WAITING), CHECKOUT_KEY);
        await open();
        expect(await screen.findByText(`${T}.ended.title`)).toBeInTheDocument();
        expect(screen.getByText(`${T}.ended.text`)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: `${T}.backToItem` })).toHaveAttribute(
          'href',
          expect.stringMatching(/^\/l\/.+\/listing1$/)
        );
        expect(stripe.retrievePaymentIntent).not.toHaveBeenCalled();
        expect(finishKlarnaOrder).not.toHaveBeenCalled();
        expect(storedData(CHECKOUT_KEY)).toEqual({});
      }
    );
  });

  describe('when something cannot be read', () => {
    it('says so, with "Check again" and a way to the orders, when the order cannot be read', async () => {
      ordersRead(Object.assign(new Error('not found'), { status: 404 }));
      await open();
      expect(await screen.findByText(`${T}.problem.title`)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: `${T}.checkAgain` })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: `${T}.yourOrders` })).toBeInTheDocument();
      expect(finishKlarnaOrder).not.toHaveBeenCalled();
    });

    it('finishes nothing when Stripe cannot say how the payment stands', async () => {
      ordersRead(orderAfter(WAITING));
      stripe.retrievePaymentIntent.mockResolvedValue({ error: { message: 'no' } });
      await open();
      expect(await screen.findByText(`${T}.problem.title`)).toBeInTheDocument();
      expect(finishKlarnaOrder).not.toHaveBeenCalled();
    });

    it('sends a card order that got here to its own order page', async () => {
      ordersRead(orderAfter('transition/confirm-payment'));
      await open();
      await waitFor(() => expect(where()).toBe(`/order/${ORDER}`));
      expect(finishKlarnaOrder).not.toHaveBeenCalled();
    });
  });

  it('takes Stripe’s payment details out of the address bar at once', async () => {
    window.history.replaceState(
      {},
      '',
      `/order/${ORDER}/klarna-return?payment_intent=pi_test&payment_intent_client_secret=${SECRET}&redirect_status=succeeded`
    );
    ordersRead(orderAfter(WAITING));
    paymentIs('requires_action');
    await open();
    await screen.findByText(`${T}.open.title`);
    expect(window.location.search).toBe('');
    expect(window.location.pathname).toBe(`/order/${ORDER}/klarna-return`);
  });

  it('waits for the buyer’s account before it asks anything', async () => {
    ordersRead(orderAfter(WAITING));
    paymentIs('succeeded');
    render(<CapeSwapKlarnaReturnPage params={{ id: ORDER }} />, {
      initialState: { user: { currentUser: null } },
    });
    await act(() => Promise.resolve());
    expect(screen.getByText(`${T}.checking.title`)).toBeInTheDocument();
    expect(readKlarnaOrder).not.toHaveBeenCalled();
    expect(finishKlarnaOrder).not.toHaveBeenCalled();
  });
});
