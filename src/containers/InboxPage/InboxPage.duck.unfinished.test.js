/**
 * CapeSwap pre-launch fix 1: what the Purchases list asks Sharetribe for.
 */
import { loadDataThunk } from './InboxPage.duck';
import { UNFINISHED_CHECKOUT_STEPS } from '../../util/capeswapUnfinishedCheckouts';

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

  it("a seller's Sales list is asked for as before: nothing is left out, nothing is counted", async () => {
    const sdk = fakeSdk();
    const action = await load(sdk, 'sales');
    expect(sdk.transactions.query).toHaveBeenCalledTimes(1);
    const asked = sdk.transactions.query.mock.calls[0][0];
    expect(asked.only).toBe('sale');
    expect(asked.lastTransitions).toBeUndefined();
    expect(action.payload.unfinishedCount).toBe(0);
  });
});
