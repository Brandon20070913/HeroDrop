const sharetribeSdk = require('sharetribe-flex-sdk');
const { assertExpectedPayinTotal } = require('../api-util/assertExpectedPayinTotal');
const { transactionLineItems } = require('../api-util/lineItems');
const { isIntentionToMakeOffer } = require('../api-util/negotiation');
const {
  createCookieTokenStore,
  getSdk,
  getTrustedSdk,
  handleError,
  serialize,
  fetchCommission,
} = require('../api-util/sdk');
const { sanitizePushPaymentBodyParams } = require('../api-util/pushPaymentMethodValidation');
const heroDropPromo = require('../api-util/heroDropPromo');
const heroDropGold = require('../api-util/heroDropGold');
const firstsCheckout = require('../api-util/capeswapFirsts/checkoutChoices');
const { withCheckedGift } = require('../api-util/capeswapGift/checkoutGift');
const { assertShipsToAddress } = require('../api-util/capeswapShipsTo/checkoutCountry');
const { assertUsShippingAddress } = require('../api-util/capeswapAddress/usAddress');
const { assertDeliveryMethod } = require('../api-util/capeswapPickup/pickup');
const capeswapBlocks = require('../api-util/capeswapSafety/blocks');
const { isFeature22On } = require('../api-util/capeswapFeatures22/switches');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const capeswapDeals = require('../api-util/capeswapDeals');
const capeswapBuyerPause = require('../api-util/capeswapNew12/buyerPause');
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const capeswapRewards = require('../api-util/capeswapNew12/rewards');
const labelsPayout = require('../api-util/capeswapLabels/payoutLine');
const settingsBuying = require('../../src/config/configCapeSwapBuying');
const offersCore = require('../../src/util/capeswapOffersCore');
const capeswapOffers = require('../api-util/capeswapOffers');
const capeswapKlarna = require('../api-util/capeswapKlarna/checkout');
const capeswapLaunchMode = require('../api-util/capeswapLaunchMode');
const sealedCheckout = require('../api-util/capeswapClaims/checkout');
const antiScamCheckout = require('../api-util/capeswapAntiScam/checkout');
const sellerCaps = require('../api-util/capeswapProtection/sellerCaps');
const { saveLockedNumbers } = require('../api-util/capeswapAntiScam/lockedNumbers');
const orderVault = require('../api-util/capeswapProtection/vault');

const { Money } = sharetribeSdk.types;

// CapeSwap deals (22 features, Batch 3): with the seller, while a money feature is on. CapeSwap
// labels, seller pays: with the seller too, on a payment request while the deduction is on.
const listingPromise = (sdk, id, transition) => {
  const query = capeswapDeals.listingQuery(id);
  return sdk.listings.show(
    labelsPayout.isWanted(transition) && !query.include ? { ...query, include: ['author'] } : query
  );
};

const getFullOrderData = (orderData, bodyParams, currency) => {
  const { offerInSubunits } = orderData || {};
  const transitionName = bodyParams.transition;

  return isIntentionToMakeOffer(offerInSubunits, transitionName)
    ? {
        ...orderData,
        ...bodyParams.params,
        currency,
        offer: new Money(offerInSubunits, currency),
      }
    : { ...orderData, ...bodyParams.params };
};

const getMetadata = (orderData, transition) => {
  const { actor, offerInSubunits } = orderData || {};
  // NOTE: for now, the actor is always "provider".
  const hasActor = ['provider', 'customer'].includes(actor);
  const by = hasActor ? actor : null;

  return isIntentionToMakeOffer(offerInSubunits, transition)
    ? {
        metadata: {
          offers: [
            {
              offerInSubunits,
              by,
              transition,
            },
          ],
        },
      }
    : {};
};

module.exports = (req, res) => {
  const { isSpeculative, orderData, bodyParams: incomingBodyParams, queryParams } = req.body || {};
  // CapeSwap launch switch (LAUNCH_MODE): while buying is closed, no order starts here. A price
  // preview (speculative) still answers; it makes no order and takes no money.
  if (
    capeswapLaunchMode.isRefusedWhileClosed({
      kind: 'initiate',
      transition: incomingBodyParams?.transition,
      isSpeculative: !!isSpeculative,
    })
  ) {
    return capeswapLaunchMode.sendBuyingClosed(res);
  }
  let bodyParams;
  try {
    // Klarna at checkout (CHECKOUT_KLARNA): a Klarna order is refused while the switch is off.
    // While it is on, the server itself picks the process version with the Klarna steps and
    // the payment type. Any other request comes back as it was.
    // Push payments (redirect): then the payment types are checked against the allowed ones.
    bodyParams = sanitizePushPaymentBodyParams(
      capeswapKlarna.withKlarnaOrder(incomingBodyParams, { isSpeculative: !!isSpeculative })
    );
  } catch (e) {
    return handleError(res, e, { skipErrorLogging: true });
  }
  // CapeSwap Pick Your Arrival (12): a "Ship after" day the buyer couldn't pick is dropped
  bodyParams = firstsCheckout.withCheckedChoices(bodyParams);
  // CapeSwap Send as a gift (22 features, 10): the gift box and its message are checked too
  bodyParams = withCheckedGift(bodyParams);
  // CapeSwap sealed item protection (SEALED_PROTECTION): while it is on, a new order starts on
  // the claims process version (the same steps and prices, plus the return check)
  bodyParams = sealedCheckout.withClaimsAlias(bodyParams);
  const transitionName = bodyParams.transition;
  // CapeSwap offers (Build 6): an offer starts only through /api/capeswap/offers, where the
  // server checks the amount. Never here.
  if (offersCore.isOfferStep(transitionName)) {
    return handleError(res, capeswapOffers.createOfferError('not-allowed', 400), {
      skipErrorLogging: true,
    });
  }
  // CapeSwap US address: a US shipping address needs a state from the list and a 5-digit ZIP
  // code. The checkout page asks for both; this refuses a request that skipped the page, before
  // anything is sent to Sharetribe. A price preview (speculative) is never refused.
  try {
    assertUsShippingAddress(bodyParams?.params?.protectedData, { isSpeculative: !!isSpeculative });
  } catch (e) {
    return handleError(res, e, { skipErrorLogging: true });
  }
  // Send offer to Hearts (Build 6): did the order ask for the seller's private price? The
  // server reads the price and who may have it, further down. A note a browser sent by itself
  // is taken out here.
  const heartsNoteKey = settingsBuying.offers.hearts.orderNote;
  if (bodyParams?.params?.protectedData && heartsNoteKey in bodyParams.params.protectedData) {
    const { [heartsNoteKey]: dropped, ...keptProtectedData } = bodyParams.params.protectedData;
    bodyParams = {
      ...bodyParams,
      params: { ...bodyParams.params, protectedData: keptProtectedData },
    };
  }
  let heartsPrice = null;
  // Share one cookie token store so a refresh during listings.show is reused for exchangeToken.
  const tokenStore = createCookieTokenStore(req, res);
  const sdk = getSdk(req, res, tokenStore);
  let lineItems = null;
  // CapeSwap Add a Protector (13): the listing, for the protector's type
  let orderListing = null;
  let metadataMaybe = {};
  // CapeSwap deals (22 features, Batch 3): what the server found out about sales, codes, a
  // bundle and the seller's fee (null while every money feature is off), and the bundle
  // listings whose stock this request took
  let deals = null;
  let takenStock = [];
  // CapeSwap labels, seller pays: what the seller owes for labels, on a real payment request
  // while the deduction is on (null otherwise). It holds the seller's lock until the order is
  // made or failed.
  let labelsOwed = null;

  // HeroDrop grand opening offer: an order that sends a promo code is checked here on the
  // server (the code, the last day, and that it is the buyer's first order). If the check
  // fails, the request stops with a message for the checkout page. Orders without a code
  // skip this and go on exactly as before.
  const promoCode = heroDropPromo.getRequestedPromoCode(orderData);
  // CapeSwap deals: a code that is not the grand opening's is a seller's or a creator's code,
  // while those are switched on. It is looked up further down, once the seller is known.
  const dealsCode = capeswapDeals.codeForDeals(promoCode);
  const promoPromise =
    promoCode && !dealsCode
      ? heroDropPromo.assertPromoForBuyer(sdk, promoCode, { transition: transitionName })
      : Promise.resolve(false);

  // CapeSwap Gold: the server asks Sharetribe whether the buyer is a Gold member. Nothing
  // from the request body is used for that. While Gold is switched off, this asks nothing
  // and answers "no".
  const goldPromise = heroDropGold.fetchIsGoldBuyer(sdk, { transition: transitionName });

  // CapeSwap Block (22 features, 5): a buyer the seller has blocked can't start an order. The
  // server reads the seller's own block list; nothing from the request body decides it. While
  // the feature is off this asks nothing. It changes no price, fee or line item.
  const blockPromise = capeswapBlocks.assertBuyerNotBlocked({
    sdk,
    client: isFeature22On('blockReport') ? getIntegrationClient() : null,
    listingId: bodyParams?.params?.listingId,
    isOn: isFeature22On('blockReport'),
  });

  // CapeSwap buyer pause (new 12, feature 10): a buyer paused for failed deals (the Terms, 13.4)
  // can't start a purchase. The server reads the buyer's own orders; nothing from the request
  // body decides it. While the feature is off this asks nothing. It changes no price, fee or
  // line item.
  const pausePromise = capeswapBuyerPause.assertBuyerNotPaused({
    sdk,
    transition: transitionName,
    isOn: isNew12On('buyerPause'),
  });
  // CapeSwap Rewards (new 12, 12): while Rewards is on, the buyer (Premium, Gold) and, when
  // they asked to use their rewards, their balance, read by the server. While it is off this
  // asks nothing and answers null.
  let rewards = null;
  const rewardsPromise = capeswapRewards
    .checkoutRewards({
      sdk,
      orderData,
      transition: transitionName,
      isSpeculative: !!isSpeculative,
    })
    .then(found => {
      rewards = found;
      return found;
    });

  Promise.all([
    listingPromise(sdk, bodyParams?.params?.listingId, transitionName),
    fetchCommission(sdk),
    promoPromise,
    goldPromise,
    blockPromise,
    pausePromise,
    rewardsPromise,
  ])
    .then(async ([showListingResponse, fetchAssetsResponse, promoAllowed, isGoldBuyer]) => {
      const listing = showListingResponse.data.data;
      orderListing = listing;
      // CapeSwap sealed item protection: "Only sell to trusted buyers" ($500 and up) is checked
      // from the buyer's own orders, and a factory sealed item needs the buyer's unboxing video
      // box. Nothing changes while the switch is off.
      bodyParams = await sealedCheckout.checkedCheckout({
        sdk,
        listing,
        bodyParams,
        transition: transitionName,
        isSpeculative: !!isSpeculative,
      });
      // CapeSwap anti-scam layers 3 and 5: a banned buyer's address, phone or saved card, and
      // the one-time ID check of a first-time buyer of an item of $250 or more. Nothing is
      // asked while both are off. It changes no price, fee or line item.
      await antiScamCheckout.assertCheckoutAllowed({
        sdk,
        listing,
        bodyParams,
        orderData,
        transition: transitionName,
        isSpeculative: !!isSpeculative,
      });
      deals = await capeswapDeals.resolveDeals({
        sdk,
        listing,
        author: capeswapDeals.sellerOf(listing, showListingResponse.data.included),
        orderData,
        code: dealsCode,
        transition: transitionName,
      });
      // Send offer to Hearts (Build 6): the private price is for one item and never stacks
      // with the seller's own discounts (sale, code, bundle). Throws when it no longer runs for
      // this buyer, so nobody pays a price they did not see.
      heartsPrice = await capeswapOffers.heartsOrderOptions({
        sdk,
        client: getIntegrationClient(),
        listing,
        orderData,
      });
      if (heartsPrice) {
        if (deals?.bundle || orderData?.stockReservationQuantity > 1) {
          throw capeswapOffers.createOfferError('hearts-one-item', 400);
        }
        deals = capeswapOffers.withoutSellerDeals(deals);
      }
      // Every other item of a bundle must ship to the buyer's country too
      (deals?.bundle?.listings || []).forEach(item =>
        assertShipsToAddress(item, bodyParams?.params?.protectedData)
      );
      // CapeSwap Ships to my country (22 features, 12): the address must be in a country the
      // listing ships to. It changes no price, fee or line item.
      assertShipsToAddress(listing, bodyParams?.params?.protectedData);
      // CapeSwap Local pickup (22 features, 9): the order's delivery method must be one the
      // listing offers. It changes no price, fee or line item.
      assertDeliveryMethod(listing, orderData, bodyParams?.params?.protectedData);
      const commissionAsset = fetchAssetsResponse.data.data[0];

      const currency = listing.attributes.price?.currency || orderData.currency;
      const { providerCommission, customerCommission } =
        commissionAsset?.type === 'jsonAsset' ? commissionAsset.attributes.data : {};

      lineItems = transactionLineItems(
        listing,
        getFullOrderData(orderData, bodyParams, currency),
        providerCommission,
        // CapeSwap: no buyer fee line is made while the buyer fee in configMoney.js is 0
        customerCommission,
        // CapeSwap: the one discount (Gold or grand opening), decided by the server only
        {
          heroDropPromo: promoAllowed === true,
          goldBuyer: isGoldBuyer === true,
          ...(deals ? { deals } : {}),
          // CapeSwap Rewards: only when the buyer asked and the server read their balance
          ...capeswapRewards.lineItemsOption(rewards),
          ...(heartsPrice || {}),
        }
      );
      if (promoCode) {
        capeswapDeals.assertCodeLine(lineItems, { deals, code: dealsCode });
      }

      // CapeSwap protection suite 4.2 (PROTECT_SELLER_CAPS): has a new seller room for this order?
      await sellerCaps.assertSellerHasRoom({
        client: getIntegrationClient(),
        sellerId: labelsPayout.sellerIdOf(listing, 'author'),
        transition: transitionName,
        lineItems,
        isSpeculative: !!isSpeculative,
      });

      // CapeSwap labels, seller pays: what the seller owes for CapeSwap labels comes out of what
      // this order pays them (a seller-only line; the buyer pays the same). Only on a real
      // payment request while CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED is on.
      labelsOwed = await labelsPayout.checkoutLabelsOwed({
        sellerId: labelsPayout.sellerIdOf(listing, 'author'),
        transition: transitionName,
        isSpeculative: !!isSpeculative,
        client: getIntegrationClient(),
      });
      lineItems = labelsPayout.withLabelsLine(lineItems, labelsOwed);

      // If the client sends expectedPayinTotal (checkout payment flows), ensure it
      assertExpectedPayinTotal(lineItems, orderData?.expectedPayinTotal);
      // Klarna at checkout (CHECKOUT_KLARNA): a Klarna order must fit Klarna's rules (US
      // dollars, a US shipping address, a total in range). Checked with the server's own total.
      capeswapKlarna.assertKlarnaFits({ bodyParams, lineItems, orderData });

      metadataMaybe = getMetadata(orderData, transitionName);

      return getTrustedSdk(req, res, tokenStore);
    })
    .then(async trustedSdk => {
      const { params } = bodyParams;
      const promoProtectedDataMaybe = heroDropPromo.promoProtectedDataMaybe(
        params?.protectedData,
        lineItems
      );

      // Add lineItems to the body params
      const body = {
        ...bodyParams,
        params: {
          ...params,
          // HeroDrop: a note about the offer on coupon orders. Nothing changes on other orders.
          ...promoProtectedDataMaybe,
          // CapeSwap Add a Protector (13): the protector's type, on orders with a protector
          ...firstsCheckout.protectorProtectedDataMaybe(
            promoProtectedDataMaybe.protectedData || params?.protectedData,
            lineItems,
            orderListing
          ),
          lineItems,
          ...metadataMaybe,
        },
      };
      // CapeSwap deals: a note for reading on orders with a seller's offer, a creator code or
      // a bundle. A note a browser sent by itself is taken out. Nothing changes otherwise.
      if (deals) {
        body.params.protectedData = capeswapDeals.withDealNotes(
          body.params.protectedData,
          lineItems,
          deals
        );
      }
      // Send offer to Hearts: the order's note, so the first payment ends the private price
      if (heartsPrice) {
        body.params.protectedData = { ...body.params.protectedData, [heartsNoteKey]: true };
      }

      if (isSpeculative) {
        return trustedSdk.transactions.initiateSpeculative(body, queryParams);
      }
      // CapeSwap Bundle and save (7): the other items' stock is taken just before the order
      // really starts, and given back at once if it does not start.
      if (deals?.bundle) {
        takenStock = await capeswapDeals.reserveExtraStock(getIntegrationClient(), deals.bundle);
      }
      return trustedSdk.transactions.initiate(body, queryParams).catch(async e => {
        if (takenStock.length > 0) {
          await capeswapDeals.restoreExtraStock(getIntegrationClient(), takenStock);
        }
        throw e;
      });
    })
    .then(apiResponse => {
      const { status, statusText, data } = apiResponse;
      res
        .status(status)
        .set('Content-Type', 'application/transit+json')
        .send(
          serialize({
            status,
            statusText,
            data,
          })
        )
        .end();
      // CapeSwap sealed item protection: the buyer's unboxing video "yes" and its time, on the
      // order (after the answer was sent)
      if (!isSpeculative) {
        sealedCheckout.saveSealedAck({
          client: getIntegrationClient(),
          transactionId: capeswapRewards.transactionIdOf(apiResponse),
          bodyParams,
        });
      }
      // CapeSwap anti-scam layer 2: the listing's cert, edition and serial numbers, frozen on
      // the new order (after the answer was sent)
      if (!isSpeculative) {
        saveLockedNumbers({
          client: getIntegrationClient(),
          transactionId: capeswapRewards.transactionIdOf(apiResponse),
          listing: orderListing,
        });
      }
      // CapeSwap protection suite: the listing as the buyer saw it, in the order vault (after the
      // answer was sent; nothing while PROTECT_ORDER_VAULT is off)
      if (!isSpeculative && sealedCheckout.PAYING_STEPS.includes(transitionName)) {
        orderVault.noteOrderStart({
          client: getIntegrationClient(),
          transactionId: capeswapRewards.transactionIdOf(apiResponse),
          req,
        });
      }
      // CapeSwap Rewards: note on the new order whether the buyer is Premium or Gold right now
      // (after the answer was sent, so the checkout never waits for it)
      if (!isSpeculative && rewards) {
        capeswapRewards.notePayment({
          client: getIntegrationClient(),
          transactionId: capeswapRewards.transactionIdOf(apiResponse),
          status: rewards.status,
        });
      }
    })
    .catch(e => {
      // A refused promo code, a buyer the seller blocked, or a paused buyer is an answer for the
      // buyer, not a server problem: no error log.
      handleError(res, e, {
        skipErrorLogging:
          heroDropPromo.isPromoError(e) ||
          capeswapBlocks.isBlockedError(e) ||
          capeswapDeals.isBundleError(e) ||
          capeswapBuyerPause.isPausedError(e) ||
          capeswapOffers.isOfferError(e) ||
          capeswapKlarna.isKlarnaError(e) ||
          sealedCheckout.isSealedCheckoutError(e) ||
          antiScamCheckout.isAntiScamError(e) ||
          sellerCaps.isSellerCapError(e),
      });
    })
    .then(() => {
      // CapeSwap labels, seller pays: the seller's next order may go on now
      if (labelsOwed) {
        labelsOwed.release();
      }
      // CapeSwap Rewards: the member's next checkout may go on now
      return rewardsPromise.then(found => found && found.release()).catch(() => {});
    });
};
