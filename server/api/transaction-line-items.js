const { transactionLineItems } = require('../api-util/lineItems');
const { getSdk, handleError, serialize, fetchCommission } = require('../api-util/sdk');
const { constructValidLineItems } = require('../api-util/lineItemHelpers');
const heroDropGold = require('../api-util/heroDropGold');
const capeswapDeals = require('../api-util/capeswapDeals');
const capeswapOffers = require('../api-util/capeswapOffers');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');

module.exports = (req, res) => {
  const { isOwnListing, listingId, orderData } = req.body || {};

  const sdk = getSdk(req, res);

  const listingPromise = () =>
    isOwnListing
      ? sdk.ownListings.show({ id: listingId })
      : // CapeSwap deals (22 features, Batch 3): with the seller, while a money feature is on
        sdk.listings.show(capeswapDeals.listingQuery(listingId));

  // CapeSwap Gold: the server asks Sharetribe whether the signed-in visitor is a Gold member.
  // Nothing from the request body is used for that. While Gold is switched off, this asks
  // nothing and answers "no".
  Promise.all([listingPromise(), fetchCommission(sdk), heroDropGold.fetchIsGoldBuyer(sdk)])
    .then(async ([showListingResponse, fetchAssetsResponse, isGoldBuyer]) => {
      const listing = showListingResponse.data.data;
      // CapeSwap deals (22 features, Batch 3): a running sale, a bundle and the seller's own
      // fee, all read by the server. null while every money feature is off. (Codes are tried
      // at checkout, not in this price preview.)
      let deals = await capeswapDeals.resolveDeals({
        sdk,
        listing,
        author: capeswapDeals.sellerOf(listing, showListingResponse.data.included),
        orderData,
        code: null,
      });
      // Send offer to Hearts (Build 6): the seller's private price, read by the server for
      // this visitor. It never stacks with the seller's own discounts.
      const heartsPrice = isOwnListing
        ? null
        : await capeswapOffers.heartsOrderOptions({
            sdk,
            client: getIntegrationClient(),
            listing,
            orderData,
          });
      if (heartsPrice) {
        deals = capeswapOffers.withoutSellerDeals(deals);
      }
      const commissionAsset = fetchAssetsResponse.data.data[0];

      const { providerCommission, customerCommission } =
        commissionAsset?.type === 'jsonAsset' ? commissionAsset.attributes.data : {};

      const lineItems = transactionLineItems(
        listing,
        orderData,
        providerCommission,
        // CapeSwap: no buyer fee line is made while the buyer fee in configMoney.js is 0
        customerCommission,
        // CapeSwap: Gold member savings, decided by the server only. (The grand opening code is
        // tried at checkout, not in this price preview.)
        { goldBuyer: isGoldBuyer === true, ...(deals ? { deals } : {}), ...(heartsPrice || {}) }
      );

      // Because we are using returned lineItems directly in this template we need to use the helper function
      // to add some attributes like lineTotal and reversal that Marketplace API also adds to the response.
      const validLineItems = constructValidLineItems(lineItems);

      res
        .status(200)
        .set('Content-Type', 'application/transit+json')
        .send(serialize({ data: validLineItems }))
        .end();
    })
    .catch(e => {
      // A bundle that can't be bought as asked is an answer for the buyer: no error log
      handleError(res, e, {
        skipErrorLogging: capeswapDeals.isBundleError(e) || capeswapOffers.isOfferError(e),
      });
    });
};
