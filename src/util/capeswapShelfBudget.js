/**
 * CapeSwap Shelf Budget (11) in the browser: the buyer's budget (their private data,
 * shelfBudget), what they spent this month, and saving a new budget. Only the buyer's own
 * browser asks for any of it.
 */
import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { fetchCurrentUser } from '../ducks/user.duck';
import { useFirst } from './capeswapFirsts';
import { cleanBudgetCents, monthOf, spentInMonthCents } from './capeswapShelfBudgetCore';

const PER_PAGE = 100;
const MAX_PAGES = 5;

const buyerTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch (e) {
    return null;
  }
};

/**
 * Thunk: the signed-in buyer's orders placed since a little before this month began (newest
 * first, a few pages at most).
 */
export const fetchRecentOrders = since => (dispatch, getState, sdk) => {
  const page = (number, collected) =>
    sdk.transactions
      .query({
        only: 'order',
        page: number,
        perPage: PER_PAGE,
        'fields.transaction': ['payinTotal', 'transitions', 'createdAt'],
      })
      .then(response => {
        const orders = response?.data?.data || [];
        const all = collected.concat(orders);
        const last = orders[orders.length - 1];
        const older = last && new Date(last.attributes?.createdAt) < since;
        const morePages = (response?.data?.meta?.totalPages || 1) > number;
        return !older && morePages && number < MAX_PAGES ? page(number + 1, all) : all;
      });
  return page(1, []);
};

/**
 * Thunk: saves the buyer's budget (cents, or null for none) and refreshes their account.
 */
export const saveBudget = cents => (dispatch, getState, sdk) =>
  sdk.currentUser
    .updateProfile({ privateData: { shelfBudget: cents } })
    .then(() => dispatch(fetchCurrentUser({ enforce: true })))
    .then(() => true)
    .catch(() => false);

/**
 * React hook: { isOn, signedIn, budgetCents, spentCents, month, loading, save }.
 * month is "YYYY-MM" on the buyer's clock. spentCents is null until it is worked out (and when
 * it couldn't be).
 */
export const useShelfBudget = () => {
  const dispatch = useDispatch();
  const isOn = useFirst('shelfBudget');
  const currentUser = useSelector(state => state.user?.currentUser);
  const signedIn = !!currentUser?.id;
  const budgetCents = cleanBudgetCents(currentUser?.attributes?.profile?.privateData?.shelfBudget);
  const [spent, setSpent] = useState({ month: null, cents: null, loading: false });

  useEffect(() => {
    if (!isOn || !signedIn || !budgetCents) {
      return undefined;
    }
    let current = true;
    const timeZone = buyerTimeZone();
    const now = new Date();
    const month = monthOf(now, timeZone);
    // Two days before the 1st in UTC: enough for any time zone
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 2 * 864e5);
    setSpent(s => ({ ...s, month, loading: true }));
    dispatch(fetchRecentOrders(since))
      .then(orders => {
        if (current) {
          setSpent({ month, cents: spentInMonthCents(orders, month, timeZone), loading: false });
        }
      })
      .catch(() => {
        if (current) {
          setSpent({ month, cents: null, loading: false });
        }
      });
    return () => {
      current = false;
    };
  }, [isOn, signedIn, budgetCents, dispatch]);

  const save = useCallback(cents => dispatch(saveBudget(cents)), [dispatch]);

  return {
    isOn,
    signedIn,
    budgetCents,
    spentCents: spent.cents,
    month: spent.month,
    loading: spent.loading,
    save,
  };
};
