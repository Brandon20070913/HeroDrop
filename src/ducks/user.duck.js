import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { util as sdkUtil } from '../util/sdkLoader';
import { denormalisedResponseEntities, ensureOwnListing } from '../util/data';
import * as log from '../util/log';
import { LISTING_STATE_DRAFT } from '../util/types';
import { isForbiddenError, storableError } from '../util/errors';
import { isUserAuthorized } from '../util/userHelpers';
import {
  getAllTransitionsForEveryProcess,
  getStatesNeedingProviderAttention,
  getStatesNeedingCustomerAttention,
} from '../transactions/transaction';
import { withoutNeverPaidSteps } from '../util/capeswapUnfinishedCheckouts';
import {
  offerStatesNeedingCustomerAttention,
  offerStatesNeedingProviderAttention,
} from '../transactions/transactionProcessPurchase';
import { isBuyingOnInState } from '../util/capeswapBuying';

import {
  SEEN_KEY,
  UNREAD_REUSE_MS,
  countWithUnread,
  seenOf,
  stillUnread,
  unreadChatsFor,
  withSeen,
} from '../util/capeswapUnreadChat';

import { authInfo } from './auth.duck';
import { sealedSettingsOf } from './capeswapSealed.duck';
import { RETURN_STATES } from '../util/capeswapClaimsCore';
import { updateStripeConnectAccount } from './stripeConnectAccount.duck';

// ================ Helper Functions ================ //

const mergeCurrentUser = (oldCurrentUser, newCurrentUser) => {
  const { id: oId, type: oType, attributes: oAttr, ...oldRelationships } = oldCurrentUser || {};
  const { id, type, attributes, ...relationships } = newCurrentUser || {};

  // Passing null will remove currentUser entity.
  // Only relationships are merged.
  // TODO figure out if sparse fields handling needs a better handling.
  return newCurrentUser === null
    ? null
    : oldCurrentUser === null
    ? newCurrentUser
    : { id, type, attributes, ...oldRelationships, ...relationships };
};

// ================ Async Thunks ================ //

//////////////////////////////////////////////////////////////////////
// Fetch ownListings to check if currentUser has published listings //
//////////////////////////////////////////////////////////////////////

/**
 * Fetch derived user data: whether the current user has published listings.
 *
 * Called from `fetchCurrentUser`'s authorized branch before that thunk
 * fulfills, so `currentUser` may not be in the store yet. Safe without it:
 * `ownListings` is scoped to the caller's token.
 *
 * @returns {Promise<{ hasListings: boolean }>}
 */
const fetchCurrentUserHasListingsPayloadCreator = (_, thunkAPI) => {
  const { extra: sdk, rejectWithValue } = thunkAPI;

  const params = {
    // Since we are only interested in if the user has published
    // listings, we only need at most one result.
    states: 'published',
    page: 1,
    perPage: 1,
  };

  return sdk.ownListings
    .query(params)
    .then(response => {
      const hasListings = response.data.data && response.data.data.length > 0;

      const hasPublishedListings =
        hasListings &&
        ensureOwnListing(response.data.data[0]).attributes.state !== LISTING_STATE_DRAFT;
      return { hasListings: !!hasPublishedListings };
    })
    .catch(e => rejectWithValue(storableError(e)));
};

export const fetchCurrentUserHasListingsThunk = createAsyncThunk(
  'user/fetchCurrentUserHasListings',
  fetchCurrentUserHasListingsPayloadCreator
);

// Backward compatible wrapper for the thunk
export const fetchCurrentUserHasListings = () => (dispatch, getState, sdk) => {
  return dispatch(fetchCurrentUserHasListingsThunk())
    .unwrap()
    .catch(() => {});
};

///////////////////////////////////////////////////////////
// Fetch transactions to check if currentUser has orders //
///////////////////////////////////////////////////////////

/**
 * Fetch derived user data: whether the current user has orders.
 *
 * Called from `fetchCurrentUser`'s authorized branch before that thunk
 * fulfills, so `currentUser` may not be in the store yet. Safe without it:
 * `transactions` is scoped to the caller's token.
 *
 * @returns {Promise<{ hasOrders: boolean }>}
 */
const fetchCurrentUserHasOrdersPayloadCreator = (_, thunkAPI) => {
  const { extra: sdk, rejectWithValue } = thunkAPI;

  const params = {
    only: 'order',
    page: 1,
    perPage: 1,
  };

  return sdk.transactions
    .query(params)
    .then(response => {
      const hasOrders = response.data.data && response.data.data.length > 0;
      return { hasOrders: !!hasOrders };
    })
    .catch(e => rejectWithValue(storableError(e)));
};

export const fetchCurrentUserHasOrdersThunk = createAsyncThunk(
  'user/fetchCurrentUserHasOrders',
  fetchCurrentUserHasOrdersPayloadCreator
);

// Backward compatible wrapper for the thunk
export const fetchCurrentUserHasOrders = () => (dispatch, getState, sdk) => {
  return dispatch(fetchCurrentUserHasOrdersThunk())
    .unwrap()
    .catch(() => {});
};

/////////////////////////////////////////////////////////////////////////////////////
// Fetch transactions in specific states to check if currentUser has notifications //
/////////////////////////////////////////////////////////////////////////////////////

// Notificaiton page size is max (100 items on page)
const NOTIFICATION_PAGE_SIZE = 100;

const fetchCurrentUserNotificationsPayloadCreator = (
  _,
  { extra: sdk, getState, rejectWithValue }
) => {
  // Sealed item protection: the return states exist only where the server knows the claims
  // process version (CLAIMS_FROM_PROCESS_VERSION), so they are asked for only there
  const claimsKnown = sealedSettingsOf(getState()).fromVersion != null;
  const withKnownStates = list =>
    claimsKnown ? list : list.filter(state => !RETURN_STATES.includes(state));
  const statesNeedingProviderAttention = withKnownStates(
    getStatesNeedingProviderAttention() || []
  );
  const statesNeedingCustomerAttention = withKnownStates(
    getStatesNeedingCustomerAttention() || []
  );

  const paramsForSales = {
    only: 'sale',
    states: statesNeedingProviderAttention.map(state => `state/${state}`).join(','),
    page: 1,
    perPage: NOTIFICATION_PAGE_SIZE,
  };
  const paramsForOrders = {
    only: 'order',
    states: statesNeedingCustomerAttention.map(state => `state/${state}`).join(','),
    page: 1,
    perPage: NOTIFICATION_PAGE_SIZE,
  };

  // CapeSwap offers (Build 6, OFFERS): offers that wait for this member (an answer to give, or
  // an accepted offer to pay). Asked for only while offers are on, and counted apart from
  // orders and sales: they are on the Inbox's Offers tab. If the question fails, the other two
  // numbers still show.
  const offersOn = isBuyingOnInState(getState(), 'offers');
  const offersWaiting = (only, states) =>
    offersOn
      ? sdk.transactions
          .query({
            only,
            states: states.map(state => `state/${state}`).join(','),
            page: 1,
            perPage: NOTIFICATION_PAGE_SIZE,
          })
          .catch(() => null)
      : Promise.resolve(null);

  return Promise.all([
    sdk.transactions.query(paramsForSales),
    sdk.transactions.query(paramsForOrders),
    offersWaiting('sale', offerStatesNeedingProviderAttention),
    offersWaiting('order', offerStatesNeedingCustomerAttention),
  ])
    .then(([sales, orders, offersGot, offersMade]) => {
      const saleNotificationsCount = sales?.data?.data?.length ?? 0;
      const orderNotificationsCount = orders?.data?.data?.length ?? 0;
      // User friction 46: which orders, so an order with a new message isn't counted twice
      const idsOf = response => (response?.data?.data || []).map(tx => tx.id.uuid);
      return {
        saleNotificationsCount,
        orderNotificationsCount,
        saleNotificationIds: idsOf(sales),
        orderNotificationIds: idsOf(orders),
        offerNotificationsCount: idsOf(offersGot).length + idsOf(offersMade).length,
      };
    })
    .catch(e => rejectWithValue(storableError(e)));
};

export const fetchCurrentUserNotificationsThunk = createAsyncThunk(
  'user/fetchCurrentUserNotifications',
  fetchCurrentUserNotificationsPayloadCreator
);

// Backward compatible wrapper for the thunk
export const fetchCurrentUserNotifications = () => (dispatch, getState, sdk) => {
  return dispatch(fetchCurrentUserNotificationsThunk())
    .unwrap()
    .catch(() => {});
};

////////////////////////////////////////////////////////////////////////////////
// User friction 46: orders and sales with a message the member hasn't seen yet //
////////////////////////////////////////////////////////////////////////////////

const fetchUnreadChatsPayloadCreator = async (arg, { getState, extra: sdk, rejectWithValue }) => {
  const currentUser = arg?.currentUser || getState().user.currentUser;
  const currentUserId = currentUser?.id?.uuid;
  if (!currentUserId || typeof window === 'undefined') {
    return { order: [], sale: [] };
  }
  const seen = seenOf(currentUser);
  const now = Date.now();
  try {
    const [order, sale] = await Promise.all(
      ['order', 'sale'].map(only =>
        unreadChatsFor({
          sdk,
          only,
          currentUserId,
          seen,
          now,
          // Fix round 2, fix 1: a checkout that was never paid is not a sale, so it never
          // counts toward the Sales number
          ...(only === 'sale'
            ? {
                lastTransitions: withoutNeverPaidSteps([
                  ...new Set(getAllTransitionsForEveryProcess()),
                ]),
              }
            : {}),
        })
      )
    );
    return { order, sale };
  } catch (e) {
    return rejectWithValue(storableError(e));
  }
};

export const fetchUnreadChatsThunk = createAsyncThunk(
  'user/fetchUnreadChats',
  fetchUnreadChatsPayloadCreator
);

/**
 * Checks for new messages again, unless that was done in the last few minutes (the top bar
 * calls this as pages open). A failed check leaves the dot as it was.
 *
 * @param {Object?} options
 * @param {Object?} options.currentUser the member, when the store may not have them yet
 * @param {boolean?} options.force check now
 */
export const refreshUnreadChats = options => (dispatch, getState) => {
  const { unreadChatCheckedAt } = getState().user;
  const currentUser = options?.currentUser || getState().user.currentUser;
  const isRecent = Date.now() - (unreadChatCheckedAt || 0) < UNREAD_REUSE_MS;
  if (!currentUser?.id || (isRecent && !options?.force)) {
    return Promise.resolve(null);
  }
  return dispatch(fetchUnreadChatsThunk({ currentUser }))
    .unwrap()
    .catch(() => null);
};

/**
 * The member has seen an order's newest message: the dot goes at once, and the time is saved in
 * their account (not while an operator is logged in as them).
 *
 * @param {Object} params
 * @param {string} params.orderId
 * @param {string} params.at the newest message's time (ISO)
 * @returns {Promise<boolean>} whether it was saved
 */
export const markChatSeen = ({ orderId, at }) => (dispatch, getState, sdk) => {
  const state = getState();
  const { currentUser } = state.user;
  if (!currentUser?.id || !orderId || !at || state.auth?.isLoggedInAs) {
    return Promise.resolve(false);
  }
  const seen = withSeen(seenOf(currentUser), orderId, at);
  dispatch(chatSeenLocally({ orderId, seen }));
  return sdk.currentUser
    .updateProfile({ privateData: { [SEEN_KEY]: seen } })
    .then(() => true)
    .catch(() => false);
};

const fetchCurrentUserPayloadCreator = (options, thunkAPI) => {
  const { getState, dispatch, extra: sdk, rejectWithValue } = thunkAPI;
  const state = getState();
  const { currentUserHasListings, currentUserShowTimestamp } = state.user || {};
  const { isAuthenticated } = state.auth;
  const {
    callParams = null,
    updateHasListings = true,
    updateNotifications = true,
    afterLogin,
    enforce = false, // Automatic emailVerification might be called too fast
  } = options || {};

  // Double fetch might happen when e.g. profile page is making a full page load
  const aSecondAgo = new Date().getTime() - 1000;
  if (!enforce && currentUserShowTimestamp > aSecondAgo) {
    return Promise.resolve(state.user.currentUser);
  }

  if (!isAuthenticated && !afterLogin) {
    // Make sure current user is null
    return Promise.resolve(null);
  }

  const parameters = callParams || {
    include: ['effectivePermissionSet', 'profileImage', 'stripeAccount'],
    'fields.image': [
      'variants.square-small',
      'variants.square-small2x',
      'variants.square-xsmall',
      'variants.square-xsmall2x',
    ],
    'imageVariant.square-xsmall': sdkUtil.objectQueryString({
      w: 40,
      h: 40,
      fit: 'crop',
    }),
    'imageVariant.square-xsmall2x': sdkUtil.objectQueryString({
      w: 80,
      h: 80,
      fit: 'crop',
    }),
  };

  return sdk.currentUser
    .show(parameters)
    .then(response => {
      const entities = denormalisedResponseEntities(response);
      if (entities.length !== 1) {
        throw new Error('Expected a resource in the sdk.currentUser.show response');
      }
      const currentUser = entities[0];

      // Save stripeAccount to store.stripe.stripeAccount if it exists
      if (currentUser.stripeAccount) {
        dispatch(updateStripeConnectAccount(currentUser.stripeAccount));
      }

      // set current user id to the logger
      log.setUserId(currentUser.id.uuid);
      return currentUser;
    })
    .then(currentUser => {
      // If currentUser is not active (e.g. in 'pending-approval' state),
      // then they don't have listings or transactions that we care about.
      if (isUserAuthorized(currentUser)) {
        if (currentUserHasListings === false && updateHasListings !== false) {
          dispatch(fetchCurrentUserHasListings());
        }

        if (updateNotifications !== false) {
          dispatch(fetchCurrentUserNotifications());
          // User friction 46: also orders with a new message ("last seen" times are in the account)
          dispatch(refreshUnreadChats({ currentUser }));
        }

        if (!currentUser.attributes.emailVerified) {
          dispatch(fetchCurrentUserHasOrders());
        }
      }

      // Make sure auth info is up to date
      dispatch(authInfo());
      return currentUser;
    })
    .catch(e => {
      const wasLoggedInAs = getState().auth.isLoggedInAs;
      // Login-as tokens expire after ~30 min with no refresh token; expired /
      // missing refresh tokens for normal users produce the same
      // 401 → (SDK refresh/anon retry) → 403 pattern. The app sees 403 after the
      // SDK retries with an anon token. Treat as session end, not an app bug.
      const isExpectedSessionEnd = isForbiddenError(e);

      // Make sure auth info is up to date
      dispatch(authInfo());

      if (isExpectedSessionEnd) {
        dispatch(clearCurrentUser());
        log.clearUserId();
        log.error(e, 'fetch-current-user-failed', { wasLoggedInAs }, { skipSentry: true });
        // Resolve as logged-out instead of rejecting, so Topbar does not show
        // the generic network error for an expected session expiry.
        return null;
      }

      log.error(e, 'fetch-current-user-failed', { wasLoggedInAs });
      return rejectWithValue(storableError(e));
    });
};

export const fetchCurrentUserThunk = createAsyncThunk(
  'user/fetchCurrentUser',
  fetchCurrentUserPayloadCreator
);
// Backward compatible wrapper for the thunk
/**
 * Fetch currentUser API entity.
 *
 * @param {Object} options
 * @param {Object} [options.callParams]           Optional parameters for the currentUser.show().
 * @param {boolean} [options.updateHasListings]   Make extra call for fetchCurrentUserHasListings()?
 * @param {boolean} [options.updateNotifications] Make extra call for fetchCurrentUserNotifications()?
 * @param {boolean} [options.afterLogin]          Fetch is no-op for unauthenticated users except after login() call
 * @param {boolean} [options.enforce]             Enforce the call even if the currentUser entity is freshly fetched.
 */
export const fetchCurrentUser = options => (dispatch, getState, sdk) => {
  return dispatch(fetchCurrentUserThunk(options)).unwrap();
};

/////////////////////////////////////////////
// Send verification email to currentUser //
/////////////////////////////////////////////

const sendVerificationEmailPayloadCreator = (_, { extra: sdk, rejectWithValue }) => {
  return sdk.currentUser
    .sendVerificationEmail()
    .then(() => ({}))
    .catch(e => rejectWithValue(storableError(e)));
};
export const sendVerificationEmailThunk = createAsyncThunk(
  'user/sendVerificationEmail',
  sendVerificationEmailPayloadCreator,
  {
    condition: (_, { getState }) => {
      return !getState()?.user?.sendVerificationEmailInProgress;
    },
  }
);

// Backward compatible wrapper for the thunk
export const sendVerificationEmail = () => (dispatch, getState, sdk) => {
  return dispatch(sendVerificationEmailThunk()).unwrap();
};

// User friction 46: the red dot counts orders that need the member to act and orders with a new
// message, each order once.
const recountNotifications = state => {
  const { saleNotificationIds, orderNotificationIds, unreadChatIds } = state;
  state.currentUserSaleNotificationCount = countWithUnread(saleNotificationIds, unreadChatIds.sale);
  state.currentUserOrderNotificationCount = countWithUnread(
    orderNotificationIds,
    unreadChatIds.order
  );
};

// ================ Slice ================ //

const userSlice = createSlice({
  name: 'user',
  initialState: {
    currentUser: null,
    currentUserShowTimestamp: 0,
    currentUserShowError: null,
    currentUserHasListings: false,
    currentUserHasListingsError: null,
    currentUserSaleNotificationCount: 0,
    currentUserOrderNotificationCount: 0,
    // CapeSwap offers (Build 6): offers that wait for this member (0 while OFFERS is off)
    currentUserOfferNotificationCount: 0,
    currentUserNotificationCountError: null,
    // User friction 46: the counts above are these, each order once
    saleNotificationIds: [],
    orderNotificationIds: [],
    unreadChatIds: { order: [], sale: [] },
    unreadChatCheckedAt: 0,
    currentUserHasOrders: null, // This is not fetched unless unverified emails exist
    currentUserHasOrdersError: null,
    sendVerificationEmailInProgress: false,
    sendVerificationEmailError: null,
  },
  reducers: {
    clearCurrentUser: state => {
      state.currentUser = null;
      state.currentUserShowError = null;
      state.currentUserHasListings = false;
      state.currentUserHasListingsError = null;
      state.currentUserSaleNotificationCount = 0;
      state.currentUserOrderNotificationCount = 0;
      state.currentUserOfferNotificationCount = 0;
      state.currentUserNotificationCountError = null;
      state.saleNotificationIds = [];
      state.orderNotificationIds = [];
      state.unreadChatIds = { order: [], sale: [] };
      state.unreadChatCheckedAt = 0;
      state.currentUserHasOrders = null;
      state.currentUserHasOrdersError = null;
    },
    setCurrentUser: (state, action) => {
      state.currentUser = mergeCurrentUser(state.currentUser, action.payload);
    },
    setCurrentUserHasOrders: state => {
      state.currentUserHasOrders = true;
    },
    // User friction 46: an order's new message was seen
    chatSeenLocally: (state, action) => {
      const { orderId, seen } = action.payload;
      state.unreadChatIds = {
        order: state.unreadChatIds.order.filter(id => id !== orderId),
        sale: state.unreadChatIds.sale.filter(id => id !== orderId),
      };
      if (state.currentUser?.attributes?.profile) {
        const profile = state.currentUser.attributes.profile;
        profile.privateData = { ...profile.privateData, [SEEN_KEY]: seen };
      }
      recountNotifications(state);
    },
  },
  extraReducers: builder => {
    builder
      // fetchCurrentUser
      .addCase(fetchCurrentUserThunk.pending, state => {
        state.currentUserShowError = null;
      })
      .addCase(fetchCurrentUserThunk.fulfilled, (state, action) => {
        state.currentUser = mergeCurrentUser(state.currentUser, action.payload);
        state.currentUserShowTimestamp = action.payload ? new Date().getTime() : 0;
      })
      .addCase(fetchCurrentUserThunk.rejected, (state, action) => {
        console.error(action.payload);
        state.currentUserShowError = action.payload;
      })
      // fetchCurrentUserHasListings
      .addCase(fetchCurrentUserHasListingsThunk.pending, state => {
        state.currentUserHasListingsError = null;
      })
      .addCase(fetchCurrentUserHasListingsThunk.fulfilled, (state, action) => {
        state.currentUserHasListings = action.payload.hasListings;
      })
      .addCase(fetchCurrentUserHasListingsThunk.rejected, (state, action) => {
        console.error(action.payload);
        state.currentUserHasListingsError = action.payload;
      })
      // fetchCurrentUserNotifications
      .addCase(fetchCurrentUserNotificationsThunk.pending, state => {
        state.currentUserNotificationCountError = null;
      })
      .addCase(fetchCurrentUserNotificationsThunk.fulfilled, (state, action) => {
        state.currentUserSaleNotificationCount = action.payload.saleNotificationsCount;
        state.currentUserOrderNotificationCount = action.payload.orderNotificationsCount;
        state.currentUserOfferNotificationCount = action.payload.offerNotificationsCount || 0;
        state.saleNotificationIds = action.payload.saleNotificationIds || [];
        state.orderNotificationIds = action.payload.orderNotificationIds || [];
        recountNotifications(state);
      })
      // fetchUnreadChats (user friction 46)
      .addCase(fetchUnreadChatsThunk.pending, state => {
        state.unreadChatCheckedAt = Date.now();
      })
      .addCase(fetchUnreadChatsThunk.fulfilled, (state, action) => {
        // An order opened while the check ran is seen already
        const seen = seenOf(state.currentUser);
        state.unreadChatIds = {
          order: stillUnread(action.payload?.order, seen),
          sale: stillUnread(action.payload?.sale, seen),
        };
        recountNotifications(state);
      })
      .addCase(fetchCurrentUserNotificationsThunk.rejected, (state, action) => {
        console.error(action.payload);
        state.currentUserNotificationCountError = action.payload;
      })
      // fetchCurrentUserHasOrders
      .addCase(fetchCurrentUserHasOrdersThunk.pending, state => {
        state.currentUserHasOrdersError = null;
      })
      .addCase(fetchCurrentUserHasOrdersThunk.fulfilled, (state, action) => {
        state.currentUserHasOrders = action.payload.hasOrders;
      })
      .addCase(fetchCurrentUserHasOrdersThunk.rejected, (state, action) => {
        console.error(action.payload);
        state.currentUserHasOrdersError = action.payload;
      })
      // sendVerificationEmail
      .addCase(sendVerificationEmailThunk.pending, state => {
        state.sendVerificationEmailInProgress = true;
        state.sendVerificationEmailError = null;
      })
      .addCase(sendVerificationEmailThunk.fulfilled, state => {
        state.sendVerificationEmailInProgress = false;
      })
      .addCase(sendVerificationEmailThunk.rejected, (state, action) => {
        state.sendVerificationEmailInProgress = false;
        state.sendVerificationEmailError = action.payload;
      });
  },
});

export default userSlice.reducer;

export const {
  clearCurrentUser,
  setCurrentUser,
  setCurrentUserHasOrders,
  chatSeenLocally,
} = userSlice.actions;

// ================ Selectors ================ //

export const hasCurrentUserErrors = state => {
  const { user } = state;
  return (
    user.currentUserShowError ||
    user.currentUserHasListingsError ||
    user.currentUserNotificationCountError ||
    user.currentUserHasOrdersError
  );
};
