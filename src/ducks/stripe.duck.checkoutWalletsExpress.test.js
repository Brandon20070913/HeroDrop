import { confirmCardPayment } from './stripe.duck';

// CapeSwap Apple Pay and Google Pay on Stripe's Express Checkout Element
// (CHECKOUT_WALLETS_EXPRESS): the confirm step. With the button's "elements" Stripe is asked
// the way its guide for that button says. Without them nothing changes.

const SECRET = 'pi_test_secret_test';
const RETURN_URL = 'http://localhost:3000/l/listing/listing1/checkout/return';

const fakeStripe = (confirmAnswer, status = 'requires_payment_method') => ({
  retrievePaymentIntent: jest.fn(() => Promise.resolve({ paymentIntent: { status } })),
  confirmCardPayment: jest.fn(() => Promise.resolve(confirmAnswer)),
  confirmPayment: jest.fn(() => Promise.resolve(confirmAnswer)),
  // Never used by the store: a payment is only ever confirmed here, not made
  paymentIntents: { create: jest.fn() },
  createPaymentMethod: jest.fn(),
});

// The thunk, run the way the store runs it
const run = params => {
  const dispatch = jest.fn(action => (typeof action === 'function' ? action(dispatch) : action));
  return confirmCardPayment(params)(thunk => thunk(dispatch, () => ({}), undefined));
};

describe("confirming Sharetribe's payment with Stripe's newer wallet button", () => {
  const elements = { submit: jest.fn(), update: jest.fn() };

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    console.error.mockRestore(); // eslint-disable-line no-console
  });

  it("asks Stripe as its guide says: the button's elements and the payment's own secret", async () => {
    const stripe = fakeStripe({ paymentIntent: { status: 'requires_capture' } });
    const result = await run({
      stripe,
      elements,
      stripePaymentIntentClientSecret: SECRET,
      confirmParams: { return_url: RETURN_URL },
      orderId: 'tx1',
    });
    expect(stripe.confirmPayment).toHaveBeenCalledTimes(1);
    expect(stripe.confirmPayment).toHaveBeenCalledWith({
      elements,
      clientSecret: SECRET,
      confirmParams: { return_url: RETURN_URL },
      redirect: 'if_required',
    });
    expect(result).toEqual({ paymentIntent: { status: 'requires_capture' }, transactionId: 'tx1' });
    // The card form's way of confirming is not used, and no payment is made here
    expect(stripe.confirmCardPayment).not.toHaveBeenCalled();
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
    expect(stripe.createPaymentMethod).not.toHaveBeenCalled();
  });

  it('keeps the buyer on the page, and names no page to come back to when there is none', async () => {
    const stripe = fakeStripe({ paymentIntent: { status: 'requires_capture' } });
    await run({ stripe, elements, stripePaymentIntentClientSecret: SECRET, orderId: 'tx1' });
    expect(stripe.confirmPayment).toHaveBeenCalledWith({
      elements,
      clientSecret: SECRET,
      redirect: 'if_required',
    });
  });

  it('asks about the payment first, and confirms nothing that is already confirmed', async () => {
    const stripe = fakeStripe(
      { paymentIntent: { status: 'requires_capture' } },
      'requires_capture'
    );
    const result = await run({
      stripe,
      elements,
      stripePaymentIntentClientSecret: SECRET,
      orderId: 'tx1',
    });
    expect(stripe.retrievePaymentIntent).toHaveBeenCalledWith(SECRET);
    expect(stripe.confirmPayment).not.toHaveBeenCalled();
    expect(result).toEqual({ paymentIntent: { status: 'requires_capture' }, transactionId: 'tx1' });
  });

  it('fails with what Stripe said when the card is declined', async () => {
    const declined = { type: 'card_error', code: 'card_declined', message: 'Declined.' };
    const stripe = fakeStripe({ error: declined });
    await expect(
      run({ stripe, elements, stripePaymentIntentClientSecret: SECRET, orderId: 'tx1' })
    ).rejects.toEqual(declined);
  });

  it('fails with what Stripe said when the button and the payment do not match', async () => {
    const mismatch = {
      type: 'invalid_request_error',
      message: 'The provided on_behalf_of does not match the expected on_behalf_of.',
    };
    const stripe = fakeStripe({ error: mismatch });
    await expect(
      run({ stripe, elements, stripePaymentIntentClientSecret: SECRET, orderId: 'tx1' })
    ).rejects.toEqual(mismatch);
  });

  it('confirms a card, and the older wallet button, exactly as before', async () => {
    const stripe = fakeStripe({ paymentIntent: { status: 'requires_capture' } });
    await run({
      stripe,
      stripePaymentIntentClientSecret: SECRET,
      paymentParams: { payment_method: 'pm_wallet' },
      confirmOptions: { handleActions: false },
      orderId: 'tx1',
    });
    expect(stripe.confirmCardPayment).toHaveBeenCalledWith(
      SECRET,
      { payment_method: 'pm_wallet' },
      { handleActions: false }
    );
    expect(stripe.confirmPayment).not.toHaveBeenCalled();
  });
});
