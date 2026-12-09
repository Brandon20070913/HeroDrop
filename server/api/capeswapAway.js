/**
 * CapeSwap away mode (fix #34), for the signed-in seller, with their own sign-in:
 *
 *   GET  /api/capeswap/away       { ok, available }  is away mode switched on on this site
 *   POST /api/capeswap/away/on    { until: 'YYYY-MM-DD', reopenAt: ISO time }
 *        Closes the seller's open listings, notes which, and puts "Away until" on the profile.
 *        Answers { ok, closed, failed }. Picking a new date while away keeps the earlier list.
 *   POST /api/capeswap/away/off
 *        Opens those listings again (never one a review or the In-Hand check keeps closed)
 *        and removes "Away until". Answers { ok, reopened, keptClosed }.
 *
 * The date itself is handled by server/api-util/capeswapAway (every 15 minutes).
 */
const { types } = require('sharetribe-flex-sdk');
const { getSdk } = require('../api-util/sdk');
const { isOn } = require('../api-util/capeswapAway');
const core = require('../api-util/capeswapAway/core');

const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const PER_PAGE = 100;
const MAX_PAGES = Math.ceil(core.MAX_LISTINGS / PER_PAGE);

const sendError = (res, status, error) => res.status(status).json({ ok: false, error });

const failWith = (res, e) => {
  if (e && (e.status === 401 || e.status === 403)) {
    return sendError(res, 401, 'signed-out');
  }
  return sendError(res, 500, 'failed');
};

// Both actions need a JSON body: a form on another site can't send one, so it can't switch
// away mode on or off for a signed-in seller
const isJson = req => !!req.is && !!req.is('application/json');

const status = (req, res) => res.status(200).json({ ok: true, available: isOn() });

const publishedListingIds = async sdk => {
  const ids = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await sdk.ownListings.query({
      states: ['published'],
      page,
      perPage: PER_PAGE,
      'fields.listing': ['state', 'publicData'],
    });
    (response?.data?.data || []).forEach(l => {
      // Collection items are never for sale, so away mode leaves them alone
      if (l.attributes?.publicData?.listingType !== COLLECTION_LISTING_TYPE) {
        ids.push(l.id.uuid);
      }
    });
    if (page >= (response?.data?.meta?.totalPages || 1)) {
      break;
    }
  }
  return ids;
};

const turnOn = async (req, res) => {
  if (!isOn()) {
    return sendError(res, 404, 'off');
  }
  if (!isJson(req)) {
    return sendError(res, 400, 'bad-request');
  }
  const checked = core.checkAwayRequest(req.body, Date.now());
  if (!checked.ok) {
    return sendError(res, 400, checked.error);
  }
  try {
    const sdk = getSdk(req, res);
    const me = await sdk.currentUser.show();
    const earlier = core.listingIdsOf(me?.data?.data?.attributes?.profile?.privateData);
    const toClose = await publishedListingIds(sdk);
    const closed = [];
    let failed = 0;
    for (const id of toClose) {
      try {
        await sdk.ownListings.close({ id: new types.UUID(id) });
        closed.push(id);
      } catch (e) {
        failed += 1;
      }
    }
    await sdk.currentUser.updateProfile(
      core.awayProfile({
        until: checked.until,
        reopenAt: checked.reopenAt,
        listingIds: [...new Set([...earlier, ...closed])],
        since: new Date().toISOString(),
      })
    );
    return res.status(200).json({ ok: true, closed: closed.length, failed });
  } catch (e) {
    return failWith(res, e);
  }
};

const turnOff = async (req, res) => {
  if (!isJson(req)) {
    return sendError(res, 400, 'bad-request');
  }
  try {
    const sdk = getSdk(req, res);
    const me = await sdk.currentUser.show();
    const ids = core.listingIdsOf(me?.data?.data?.attributes?.profile?.privateData);
    let reopened = 0;
    let keptClosed = 0;
    for (const id of ids) {
      try {
        const shown = await sdk.ownListings.show({ id: new types.UUID(id) });
        const listing = shown?.data?.data;
        if (core.shouldReopen(listing)) {
          await sdk.ownListings.open({ id: new types.UUID(id) });
          reopened += 1;
        } else if (listing?.attributes?.state === 'closed') {
          keptClosed += 1;
        }
      } catch (e) {
        // Signed out: stop. A listing that is gone (or not this seller's) is skipped.
        if (e && e.status === 401) {
          throw e;
        }
      }
    }
    await sdk.currentUser.updateProfile(core.backProfile());
    return res.status(200).json({ ok: true, reopened, keptClosed });
  } catch (e) {
    return failWith(res, e);
  }
};

module.exports = { status, turnOn, turnOff };
