/**
 * CapeSwap pre-launch fix 1: what the Purchases list asks Sharetribe for.
 */
import { loadDataThunk } from './InboxPage.duck';
import {
  NEVER_PAID_STEPS,
  UNFINISHED_CHECKOUT_STEPS,
} from '../../util/capeswapUnfinishedCheckouts';

const HOUR = 60 * 60 * 1000;
const txOf = (id, lastTransition, hoursAgo) => ({
  id: { uuid: id },
  type: 'transaction',
  attributes: { lastTransition, lastTransitionedAt: new Date(Date.now() - hoursAgo * HOUR) },
});
const answerOf = data => ({
  data: {
    data,
    included: [],
    meta: { page: 1, perPage: 50, totalItems: data.length, totalPages: 1 },
  },
});
const EXPIRED = [
  txOf('fresh-1', 'transition/expire-payment', 1),
  txOf('fresh-2', 'transition/expire-klarna-payment', 23),
  txOf('old-1', 'transition/expire-payment', 24.5),
  txOf('old-2', 'transition/expire-payment', 200),
];
const PAID = [txOf('paid-1', 'transition/confirm-payment', 5)];

const isUnfinishedQuery = params =>
  JSON.stringify(params.lastTransitions) === JSON.stringify(UNFINISHED_CHECKOUT_STEPS);

const fakeSdk = ({ failCount = false } = {}) => ({
  transactions: {
    query: jest.fn(params => {
      if (isUnfinishedQuery(params)) {
        return failCount ? Promise.reject(new Error('down')) : Promise.resolve(answerOf(EXPIRED));
      }
      return Promise.resolve(answerOf(PAID));
    }),
  },
});

const load = async (sdk, tab, search = '', switches = {}) => {
  const dispatch = jest.fn();
  const getState = () => ({ capeswapBuying: { switches } });
  return loadDataThunk({ params: { tab }, search })(dispatch, getState, sdk);
};

describe('InboxPage.duck: unfinished checkouts', () => {
  it('Purchases asks for every order except the ones whose payment expired, and counts those', async () => {
    const sdk = fakeSdk();
    const action = await load(sdk, 'orders');
    expect(action.type).toBe('InboxPage/loadData/fulfilled');
    const [rows, count] = sdk.transactions.query.mock.calls.map(c => c[0]);
    expect(rows.only).toBe('order');
    expect(rows.lastTransitions).toContain('transition/confirm-payment');
    expect(rows.lastTransitions).toContain('transition/request-payment');
    UNFINISHED_CHECKOUT_STEPS.forEach(step => {
      expect(rows.lastTransitions).not.toContain(step);
    });
    expect(rows.perPage).toBe(10);
    // The count: the newest unfinished checkouts, and only the ones from the last 24 hours
    expect(count.only).toBe('order');
    expect(count.sort).toBe('lastTransitionedAt');
    expect(action.payload.unfinishedCount).toBe(2);
    expect(action.payload.data.data.map(tx => tx.id.uuid)).toEqual(['paid-1']);
  });

  it('Purchases still leaves unpaid offers out while offers are on', async () => {
    const sdk = fakeSdk();
    await load(sdk, 'orders', '', { offers: true });
    const rows = sdk.transactions.query.mock.calls[0][0];
    expect(rows.lastTransitions).not.toContain('transition/make-offer-1');
    expect(rows.lastTransitions).not.toContain('transition/expire-payment');
    expect(rows.lastTransitions).toContain('transition/confirm-offer-payment');
  });

  it('Purchases still loads when the count cannot be read', async () => {
    const action = await load(fakeSdk({ failCount: true }), 'orders');
    expect(action.type).toBe('InboxPage/loadData/fulfilled');
    expect(action.payload.unfinishedCount).toBe(0);
    expect(action.payload.data.data).toHaveLength(1);
  });

  it('"Unfinished checkouts" lists only the ones that expired in the last 24 hours', async () => {
    const sdk = fakeSdk();
    const action = await load(sdk, 'orders', '?view=unfinished');
    expect(sdk.transactions.query).toHaveBeenCalledTimes(1);
    const asked = sdk.transactions.query.mock.calls[0][0];
    expect(asked.only).toBe('order');
    expect(asked.lastTransitions).toEqual(UNFINISHED_CHECKOUT_STEPS);
    expect(action.payload.data.data.map(tx => tx.id.uuid)).toEqual(['fresh-1', 'fresh-2']);
    expect(action.payload.data.meta).toMatchObject({ totalItems: 2, totalPages: 1 });
    expect(action.payload.unfinishedCount).toBe(2);
  });

  // Fix round 2, fix 1: a checkout that was never paid is not a sale
  it("a seller's Sales list leaves out every checkout that was never paid, in the query", async () => {
    const sdk = fakeSdk();
    const action = await load(sdk, 'sales');
    expect(sdk.transactions.query).toHaveBeenCalledTimes(1);
    const asked = sdk.transactions.query.mock.calls[0][0];
    expect(asked.only).toBe('sale');
    NEVER_PAID_STEPS.forEach(step => {
      expect(asked.lastTransitions).not.toContain(step);
    });
    // Paid, shipped, completed and cancelled sales are still asked for
    [
      'transition/confirm-payment',
      'transition/confirm-klarna-payment',
      'transition/confirm-offer-payment',
      'transition/mark-delivered',
      'transition/auto-complete',
      'transition/cancel',
    ].forEach(step => {
      expect(asked.lastTransitions).toContain(step);
    });
    // Unpaid offers are on the Offers tab only
    expect(asked.lastTransitions).not.toContain('transition/make-offer-1');
    // Each page still asks for its full number of rows, and nothing is counted for the seller
    expect(asked.perPage).toBe(10);
    expect(action.payload.unfinishedCount).toBe(0);
  });

  it('Sales leaves them out also while offers are on', async () => {
    const sdk = fakeSdk();
    await load(sdk, 'sales', '', { offers: true });
    const asked = sdk.transactions.query.mock.calls[0][0];
    expect(asked.lastTransitions).not.toContain('transition/expire-payment');
    expect(asked.lastTransitions).not.toContain('transition/request-klarna-payment');
    expect(asked.lastTransitions).not.toContain('transition/make-offer-1');
    expect(asked.lastTransitions).toContain('transition/autopay-offer');
  });

  it('the never-paid steps are the payment waits and every way a payment ends unpaid', () => {
    expect(NEVER_PAID_STEPS).toEqual(
      expect.arrayContaining([
        'transition/request-payment',
        'transition/request-payment-after-inquiry',
        'transition/request-klarna-payment',
        'transition/expire-payment',
        'transition/expire-klarna-payment',
        'transition/cancel-klarna-payment',
      ])
    );
    expect(NEVER_PAID_STEPS).toHaveLength(6);
  });
});
