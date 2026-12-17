import { confirmCardPayment } from './stripe.duck';

// CapeSwap Apple Pay and Google Pay (Build 2): the confirm step takes the extra options of
// Sharetribe's Payment Request Button guide, and a card payment is confirmed as before.

const SECRET = 'pi_test_secret_test';

const fakeStripe = confirmAnswer => ({
  retrievePaymentIntent: jest.fn(() =>
    Promise.resolve({ paymentIntent: { status: 'requires_payment_method' } })
  ),
  confirmCardPayment: jest.fn(() => Promise.resolve(confirmAnswer)),
});

// The thunk, run the way the store runs it
const run = params => {
  const dispatch = jest.fn(action => (typeof action === 'function' ? action(dispatch) : action));
  return confirmCardPayment(params)(thunk => {
    const promise = thunk(dispatch, () => ({}), undefined);
    return promise;
  });
};

describe('confirming a card payment', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    console.error.mockRestore(); // eslint-disable-line no-console
  });

  it("passes the wallet's payment method and { handleActions: false } on to Stripe", async () => {
    const stripe = fakeStripe({ paymentIntent: { status: 'requires_action' } });
    const result = await run({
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
    expect(result).toEqual({ paymentIntent: { status: 'requires_action' }, transactionId: 'tx1' });
  });

  it('confirms a card as before: no third value', async () => {
    const stripe = fakeStripe({ paymentIntent: { status: 'requires_capture' } });
    const paymentParams = { payment_method: { card: {}, billing_details: {} } };
    await run({ stripe, stripePaymentIntentClientSecret: SECRET, paymentParams, orderId: 'tx1' });
    expect(stripe.confirmCardPayment).toHaveBeenCalledWith(SECRET, paymentParams);
    expect(stripe.confirmCardPayment.mock.calls[0]).toHaveLength(2);
  });

  it("runs the bank's check with the secret alone (the wallet's second step, a saved card)", async () => {
    const stripe = fakeStripe({ paymentIntent: { status: 'requires_capture' } });
    await run({ stripe, stripePaymentIntentClientSecret: SECRET, orderId: 'tx1' });
    expect(stripe.confirmCardPayment.mock.calls[0]).toEqual([SECRET]);
  });

  it('never passes options without a payment method', async () => {
    const stripe = fakeStripe({ paymentIntent: { status: 'requires_capture' } });
    await run({
      stripe,
      stripePaymentIntentClientSecret: SECRET,
      confirmOptions: { handleActions: false },
      orderId: 'tx1',
    });
    expect(stripe.confirmCardPayment.mock.calls[0]).toEqual([SECRET]);
  });

  it('fails with what Stripe said when the card is declined', async () => {
    const declined = { type: 'card_error', code: 'card_declined', message: 'Declined.' };
    const stripe = fakeStripe({ error: declined });
    await expect(
      run({
        stripe,
        stripePaymentIntentClientSecret: SECRET,
        paymentParams: { payment_method: 'pm_wallet' },
        confirmOptions: { handleActions: false },
        orderId: 'tx1',
      })
    ).rejects.toEqual(declined);
  });
});
