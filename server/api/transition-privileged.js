const sharetribeSdk = require('sharetribe-flex-sdk');
const { assertExpectedPayinTotal } = require('../api-util/assertExpectedPayinTotal');
const { transactionLineItems } = require('../api-util/lineItems');
const {
  addOfferToMetadata,
  getAmountFromPreviousOffer,
  isIntentionToMakeCounterOffer,
  isIntentionToMakeOffer,
  isIntentionToRevokeCounterOffer,
  isIntentionToUpdateOffer,
  throwErrorIfNegotiationOfferHasInvalidHistory,
} = require('../api-util/negotiation');
const { sanitizePushPaymentBodyParams } = require('../api-util/pushPaymentMethodValidation');
const {
  createCookieTokenStore,
  getSdk,
  getTrustedSdk,
  handleError,
  serialize,
  fetchCommission,
} = require('../api-util/sdk');
const heroDropPromo = require('../api-util/heroDropPromo');
const heroDropGold = require('../api-util/heroDropGold');
const firstsCheckout = require('../api-util/capeswapFirsts/checkoutChoices');
const { withCheckedGift } = require('../api-util/capeswapGift/checkoutGift');
const { assertShipsToAddress } = require('../api-util/capeswapShipsTo/checkoutCountry');
const { assertUsShippingAddress } = require('../api-util/capeswapAddress/usAddress');
const { assertDeliveryMethod } = require('../api-util/capeswapPickup/pickup');
const capeswapDeals = require('../api-util/capeswapDeals');
const capeswapBuyerPause = require('../api-util/capeswapNew12/buyerPause');
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const capeswapRewards = require('../api-util/capeswapNew12/rewards');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const labelsPayout = require('../api-util/capeswapLabels/payoutLine');
const offersCore = require('../../src/util/capeswapOffersCore');
const capeswapOffers = require('../api-util/capeswapOffers');
const capeswapKlarna = require('../api-util/capeswapKlarna/checkout');
const capeswapLaunchMode = require('../api-util/capeswapLaunchMode');
const sealedCheckout = require('../api-util/capeswapClaims/checkout');
const antiScamCheckout = require('../api-util/capeswapAntiScam/checkout');
const sellerCaps = require('../api-util/capeswapProtection/sellerCaps');
const { saveLockedNumbers } = require('../api-util/capeswapAntiScam/lockedNumbers');
const orderVault = require('../api-util/capeswapProtection/vault');
const { isServerRunStep } = require('../../src/util/capeswapClaimsCore');

const { Money } = sharetribeSdk.types;

// CapeSwap deals (22 features, Batch 3): with the seller, while a money feature is on
// CapeSwap labels, seller pays: with the seller on a payment request while the deduction is on
const transactionPromise = (sdk, id, transition) =>
  sdk.transactions.show({
    id,
    include:
      capeswapDeals.anyOn() || labelsPayout.isWanted(transition)
        ? ['listing', 'provider']
        : ['listing'],
  });
const getListingRelationShip = transactionShowAPIData => {
  const { data, included } = transactionShowAPIData;
  const { relationships } = data;
  const { listing: listingRef } = relationships;
  return included.find(i => i.id.uuid === listingRef.data.id.uuid);
};

// When a provider is making an offer, make sure that customer related
// protected data is not being saved
const getRoleBasedBodyParams = (orderData, bodyParams) => {
  const { offerInSubunits } = orderData || {};
  const transitionName = bodyParams?.transition;
  const isProviderOffer =
    isIntentionToMakeOffer(offerInSubunits, transitionName) ||
    isIntentionToUpdateOffer(offerInSubunits, transitionName);

  if (!isProviderOffer) {
    return bodyParams;
  } else {
    const protectedData = bodyParams?.params?.protectedData || {};

    const filteredProtectedData = Object.entries(protectedData).reduce(
      (validEntries, [key, value]) => {
        if (key === 'customerDefaultMessage' || key.startsWith('customer_')) {
          return validEntries;
        } else {
          return { ...validEntries, [key]: value };
        }
      },
      {}
    );

    return {
      ...bodyParams,
      params: {
        ...bodyParams.params,
        protectedData: filteredProtectedData,
      },
    };
  }
};

const getFullOrderData = (orderData, bodyParams, currency, offers) => {
  const { offerInSubunits } = orderData || {};
  const transitionName = bodyParams.transition;

  const roleBasedBodyParams = getRoleBasedBodyParams(orderData, bodyParams);
  const orderDataAndParams = { ...orderData, ...roleBasedBodyParams.params, currency };

  const isNewOffer =
    isIntentionToMakeOffer(offerInSubunits, transitionName) ||
    isIntentionToMakeCounterOffer(offerInSubunits, transitionName) ||
    isIntentionToUpdateOffer(offerInSubunits, transitionName);

  return isNewOffer
    ? {
        ...orderDataAndParams,
        offer: new Money(offerInSubunits, currency),
      }
    : isIntentionToRevokeCounterOffer(transitionName)
    ? {
        ...orderDataAndParams,
        offer: new Money(getAmountFromPreviousOffer(offers), currency),
      }
    : orderDataAndParams;
};

const getUpdatedMetadata = (orderData, transition, existingMetadata) => {
  const { actor, offerInSubunits } = orderData || {};
  // NOTE: for default-negotiation process, the actor is always "provider" when making an offer.
  const hasActor = ['provider', 'customer'].includes(actor);
  const by = hasActor ? actor : null;

  const isNewOffer =
    isIntentionToMakeOffer(offerInSubunits, transition) ||
    isIntentionToMakeCounterOffer(offerInSubunits, transition) ||
    isIntentionToUpdateOffer(offerInSubunits, transition);

  return isNewOffer
    ? addOfferToMetadata(existingMetadata, {
        offerInSubunits,
        by,
        transition,
      })
    : isIntentionToRevokeCounterOffer(transition)
    ? addOfferToMetadata(existingMetadata, {
        offerInSubunits: getAmountFromPreviousOffer(existingMetadata.offers),
        by,
        transition,
      })
    : addOfferToMetadata(existingMetadata, null);
};

module.exports = (req, res) => {
  const { isSpeculative, orderData, bodyParams: incomingBodyParams, queryParams } = req.body || {};
  // CapeSwap launch switch (LAUNCH_MODE): while buying is closed, a step that starts or pays a
  // purchase or an offer is refused. Steps after payment (shipping, received, disputes,
  // refunds, reviews) and declining or withdrawing an offer still run.
  if (
    capeswapLaunchMode.isRefusedWhileClosed({
      kind: 'transition',
      transition: incomingBodyParams?.transition,
      isSpeculative: !!isSpeculative,
    })
  ) {
    return capeswapLaunchMode.sendBuyingClosed(res);
  }
  let bodyParams;
  try {
    // Klarna at checkout (CHECKOUT_KLARNA): a Klarna order only ever starts as a new order
    // (initiate-privileged.js). No Klarna step is taken here.
    capeswapKlarna.assertNoKlarnaStep(incomingBodyParams?.transition);
    // Push payments (redirect): an example how to validate push payment method types. Unused by default.
    bodyParams = sanitizePushPaymentBodyParams(incomingBodyParams);
  } catch (e) {
    return handleError(res, e, { skipErrorLogging: true });
  }

  // CapeSwap Pick Your Arrival (12): a "Ship after" day the buyer couldn't pick is dropped
  bodyParams = firstsCheckout.withCheckedChoices(bodyParams);
  // CapeSwap Send as a gift (22 features, 10): the gift box and its message are checked too
  bodyParams = withCheckedGift(bodyParams);

  // Share one cookie token store so a refresh during transactions.show is reused for exchangeToken.
  const tokenStore = createCookieTokenStore(req, res);
  const sdk = getSdk(req, res, tokenStore);
  const transitionName = bodyParams.transition;
  // CapeSwap sealed item protection: marking shipped, filing a claim and the return steps run
  // only through /api/capeswap/claims/step, with the server's checks
  if (isServerRunStep(transitionName)) {
    return handleError(res, sealedCheckout.notHereError(), { skipErrorLogging: true });
  }
  // CapeSwap offers (Build 6): an offer's own steps (make, accept, counter) run only through
  // /api/capeswap/offers, where the server checks the amount. Here only the payment of an
  // accepted offer is taken, and its price is the amount the server saved on the order.
  const isOfferPayment = transitionName === offersCore.REQUEST_PAYMENT_FOR_OFFER;
  if (offersCore.isOfferStep(transitionName) && !isOfferPayment) {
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
  let lineItems = null;
  // CapeSwap Add a Protector (13): the listing, for the protector's type
  let orderListing = null;
  let metadataMaybe = {};
  // CapeSwap labels, seller pays: see the same lines in initiate-privileged.js
  let labelsOwed = null;

  // HeroDrop grand opening offer: see the same lines in initiate-privileged.js.
  // The order being paid is left out when the buyer's earlier orders are checked.
  const promoCode = heroDropPromo.getRequestedPromoCode(orderData);
  const currentTransactionId = bodyParams?.id?.uuid || bodyParams?.id;
  // CapeSwap deals: see the same lines in initiate-privileged.js
  const dealsCode = capeswapDeals.codeForDeals(promoCode);
  let deals = null;
  const promoPromise =
    promoCode && !dealsCode
      ? heroDropPromo.assertPromoForBuyer(sdk, promoCode, {
          transition: transitionName,
          currentTransactionId,
        })
      : Promise.resolve(false);

  // HeroDrop Gold: see the same lines in initiate-privileged.js.
  const goldPromise = heroDropGold.fetchIsGoldBuyer(sdk, { transition: transitionName });

  // CapeSwap buyer pause (new 12, feature 10): see the same lines in initiate-privileged.js.
  // Here it is paying after an inquiry (transition/request-payment-after-inquiry); other steps
  // ask nothing.
  const pausePromise = capeswapBuyerPause.assertBuyerNotPaused({
    sdk,
    transition: transitionName,
    isOn: isNew12On('buyerPause'),
  });
  // CapeSwap Rewards (new 12, 12): see the same lines in initiate-privileged.js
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
    transactionPromise(sdk, bodyParams?.id, transitionName),
    fetchCommission(sdk),
    promoPromise,
    goldPromise,
    pausePromise,
    rewardsPromise,
  ])
    .then(async responses => {
      const [showTransactionResponse, fetchAssetsResponse, promoAllowed, isGoldBuyer] = responses;
      const transaction = showTransactionResponse.data.data;
      const listing = getListingRelationShip(showTransactionResponse.data);
      orderListing = listing;
      // CapeSwap sealed item protection: "Only sell to trusted buyers" and, on a factory sealed
      // item, the unboxing video box (see initiate-privileged.js)
      bodyParams = await sealedCheckout.checkedCheckout({
        sdk,
        listing,
        bodyParams,
        transition: transitionName,
        isSpeculative: !!isSpeculative,
      });
      // CapeSwap anti-scam layers 3 and 5 (see initiate-privileged.js)
      await antiScamCheckout.assertCheckoutAllowed({
        sdk,
        listing,
        bodyParams,
        orderData,
        transition: transitionName,
        isSpeculative: !!isSpeculative,
      });
      // CapeSwap deals (22 features, Batch 3): null while every money feature is off. A
      // bundle can only be started as a new order, never by a later step.
      deals = await capeswapDeals.resolveDeals({
        sdk,
        listing,
        author: capeswapDeals.sellerOf(
          transaction,
          showTransactionResponse.data.included,
          'provider'
        ),
        orderData,
        code: dealsCode,
        transition: transitionName,
        currentTransactionId,
        allowBundle: false,
      });
      // CapeSwap offers (Build 6): the accepted amount is the item's price, and the seller's
      // own discounts (sale, code, bundle) never stack with an offer
      const offerOptions = isOfferPayment ? capeswapOffers.paymentOptionsOf(transaction) : {};
      if (isOfferPayment) {
        deals = capeswapOffers.withoutSellerDeals(deals);
      }
      // CapeSwap Ships to my country (22 features, 12): the address must be in a country the
      // listing ships to. It changes no price, fee or line item.
      assertShipsToAddress(listing, bodyParams?.params?.protectedData);
      // CapeSwap Local pickup (22 features, 9): a payment's delivery method must be one the
      // listing offers
      if (heroDropPromo.REQUEST_PAYMENT_TRANSITIONS.includes(transitionName)) {
        assertDeliveryMethod(listing, orderData, bodyParams?.params?.protectedData);
      }
      const commissionAsset = fetchAssetsResponse.data.data[0];

      const existingMetadata = transaction?.attributes?.metadata;
      const existingOffers = existingMetadata?.offers || [];
      const transitions = transaction.attributes.transitions;

      // Check if the transition is related to negotiation offers and if the offers are valid
      throwErrorIfNegotiationOfferHasInvalidHistory(transitionName, existingOffers, transitions);

      const currency =
        transaction.attributes.payinTotal?.currency ||
        listing.attributes.price?.currency ||
        orderData.currency;
      const { providerCommission, customerCommission } =
        commissionAsset?.type === 'jsonAsset' ? commissionAsset.attributes.data : {};

      lineItems = transactionLineItems(
        listing,
        getFullOrderData(orderData, bodyParams, currency, existingOffers),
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
          ...offerOptions,
        }
      );
      if (promoCode) {
        capeswapDeals.assertCodeLine(lineItems, { deals, code: dealsCode });
      }

      // CapeSwap protection suite 4.2 (PROTECT_SELLER_CAPS): has a new seller room for this order?
      await sellerCaps.assertSellerHasRoom({
        client: getIntegrationClient(),
        sellerId: labelsPayout.sellerIdOf(transaction, 'provider'),
        transition: transitionName,
        lineItems,
        isSpeculative: !!isSpeculative,
      });

      // CapeSwap labels, seller pays: see the same lines in initiate-privileged.js. Here it is
      // paying after an inquiry (transition/request-payment-after-inquiry).
      labelsOwed = await labelsPayout.checkoutLabelsOwed({
        sellerId: labelsPayout.sellerIdOf(transaction, 'provider'),
        transition: transitionName,
        isSpeculative: !!isSpeculative,
        client: getIntegrationClient(),
      });
      lineItems = labelsPayout.withLabelsLine(lineItems, labelsOwed);

      // If the client sends expectedPayinTotal (checkout payment flows), ensure it
      assertExpectedPayinTotal(lineItems, orderData?.expectedPayinTotal);

      // CapeSwap offers (Build 6): the payment step of an offer saves no metadata (the offer's
      // note stays as the server wrote it when the offer was accepted)
      metadataMaybe = isOfferPayment
        ? {}
        : getUpdatedMetadata(orderData, transitionName, existingMetadata);

      return getTrustedSdk(req, res, tokenStore);
    })
    .then(trustedSdk => {
      // Pass role based params to make sure that protectedData only contains protected data
      // for the correct role.
      // - For the default-negotiation process, this removes any customer
      //   related protected data fields if the transition is from a provider
      // - If you customize the transaction process to allow customers to update protected data
      //   after a provider's offer, you can add that logic in this same function.
      const roleBasedBodyParams = getRoleBasedBodyParams(orderData, bodyParams);
      // Omit listingId from params (transition/request-payment-after-inquiry does not need it)
      const { listingId, ...paramsWithoutListing } = roleBasedBodyParams?.params || {};
      // CapeSwap offers (Build 6): the unit was held when the offer was accepted; the payment
      // step holds no stock
      const { stockReservationQuantity, ...paramsWithoutStock } = paramsWithoutListing;
      const restParams = isOfferPayment ? paramsWithoutStock : paramsWithoutListing;
      const promoProtectedDataMaybe = heroDropPromo.promoProtectedDataMaybe(
        restParams.protectedData,
        lineItems
      );

      // Add lineItems to the body params
      const body = {
        ...bodyParams,
        params: {
          ...restParams,
          // HeroDrop: a note about the offer on coupon orders. Nothing changes on other orders.
          ...promoProtectedDataMaybe,
          // CapeSwap Add a Protector (13): the protector's type, on orders with a protector
          ...firstsCheckout.protectorProtectedDataMaybe(
            promoProtectedDataMaybe.protectedData || restParams.protectedData,
            lineItems,
            orderListing
          ),
          lineItems,
          ...metadataMaybe,
        },
      };
      // CapeSwap deals: the note for reading. Only on steps that can save it with the order.
      if (deals && heroDropPromo.REQUEST_PAYMENT_TRANSITIONS.includes(transitionName)) {
        body.params.protectedData = capeswapDeals.withDealNotes(
          body.params.protectedData,
          lineItems,
          deals
        );
      }

      if (isSpeculative) {
        return trustedSdk.transactions.transitionSpeculative(body, queryParams);
      }
      return trustedSdk.transactions.transition(body, queryParams);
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
      // CapeSwap sealed item protection: see the same lines in initiate-privileged.js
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
      // CapeSwap Rewards: see the same lines in initiate-privileged.js
      if (!isSpeculative && rewards) {
        capeswapRewards.notePayment({
          client: getIntegrationClient(),
          transactionId: capeswapRewards.transactionIdOf(apiResponse),
          status: rewards.status,
        });
      }
    })
    .catch(e => {
      // A refused promo code, or a paused buyer, is an answer for the buyer, not a server
      // problem: no error log.
      handleError(res, e, {
        skipErrorLogging:
          heroDropPromo.isPromoError(e) ||
          capeswapBuyerPause.isPausedError(e) ||
          capeswapOffers.isOfferError(e) ||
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
      return rewardsPromise.then(found => found && found.release()).catch(() => {});
    });
};
