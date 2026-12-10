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
const capeswapBlocks = require('../api-util/capeswapSafety/blocks');
const { isFeature22On } = require('../api-util/capeswapFeatures22/switches');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');

const { Money } = sharetribeSdk.types;

const listingPromise = (sdk, id) => sdk.listings.show({ id });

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
  let bodyParams;
  try {
    // Push payments (redirect): an example how to validate push payment method types. Unused by default.
    bodyParams = sanitizePushPaymentBodyParams(incomingBodyParams);
  } catch (e) {
    return handleError(res, e, { skipErrorLogging: true });
  }
  // CapeSwap Pick Your Arrival (12): a "Ship after" day the buyer couldn't pick is dropped
  bodyParams = firstsCheckout.withCheckedChoices(bodyParams);
  // CapeSwap Send as a gift (22 features, 10): the gift box and its message are checked too
  bodyParams = withCheckedGift(bodyParams);
  const transitionName = bodyParams.transition;
  // Share one cookie token store so a refresh during listings.show is reused for exchangeToken.
  const tokenStore = createCookieTokenStore(req, res);
  const sdk = getSdk(req, res, tokenStore);
  let lineItems = null;
  // CapeSwap Add a Protector (13): the listing, for the protector's type
  let orderListing = null;
  let metadataMaybe = {};

  // HeroDrop grand opening offer: an order that sends a promo code is checked here on the
  // server (the code, the last day, and that it is the buyer's first order). If the check
  // fails, the request stops with a message for the checkout page. Orders without a code
  // skip this and go on exactly as before.
  const promoCode = heroDropPromo.getRequestedPromoCode(orderData);
  const promoPromise = promoCode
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

  Promise.all([
    listingPromise(sdk, bodyParams?.params?.listingId),
    fetchCommission(sdk),
    promoPromise,
    goldPromise,
    blockPromise,
  ])
    .then(([showListingResponse, fetchAssetsResponse, promoAllowed, isGoldBuyer]) => {
      const listing = showListingResponse.data.data;
      orderListing = listing;
      // CapeSwap Ships to my country (22 features, 12): the address must be in a country the
      // listing ships to. It changes no price, fee or line item.
      assertShipsToAddress(listing, bodyParams?.params?.protectedData);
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
        { heroDropPromo: promoAllowed === true, goldBuyer: isGoldBuyer === true }
      );
      if (promoCode) {
        heroDropPromo.assertDiscountLine(lineItems);
      }

      // If the client sends expectedPayinTotal (checkout payment flows), ensure it
      assertExpectedPayinTotal(lineItems, orderData?.expectedPayinTotal);

      metadataMaybe = getMetadata(orderData, transitionName);

      return getTrustedSdk(req, res, tokenStore);
    })
    .then(trustedSdk => {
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

      if (isSpeculative) {
        return trustedSdk.transactions.initiateSpeculative(body, queryParams);
      }
      return trustedSdk.transactions.initiate(body, queryParams);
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
    })
    .catch(e => {
      // A refused promo code, or a buyer the seller blocked, is an answer for the buyer, not a
      // server problem: no error log.
      handleError(res, e, {
        skipErrorLogging: heroDropPromo.isPromoError(e) || capeswapBlocks.isBlockedError(e),
      });
    });
};
