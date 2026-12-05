const { transactionLineItems } = require('../api-util/lineItems');
const { getSdk, handleError, serialize, fetchCommission } = require('../api-util/sdk');
const { constructValidLineItems } = require('../api-util/lineItemHelpers');
const heroDropGold = require('../api-util/heroDropGold');

module.exports = (req, res) => {
  const { isOwnListing, listingId, orderData } = req.body || {};

  const sdk = getSdk(req, res);

  const listingPromise = () =>
    isOwnListing ? sdk.ownListings.show({ id: listingId }) : sdk.listings.show({ id: listingId });

  // HeroDrop Gold: the server asks Sharetribe whether the signed-in visitor is a Gold member.
  // Nothing from the request body is used for that. While Gold is switched off, this asks
  // nothing and answers "no".
  Promise.all([listingPromise(), fetchCommission(sdk), heroDropGold.fetchIsGoldBuyer(sdk)])
    .then(([showListingResponse, fetchAssetsResponse, isGoldBuyer]) => {
      const listing = showListingResponse.data.data;
      const commissionAsset = fetchAssetsResponse.data.data[0];

      const { providerCommission, customerCommission } =
        commissionAsset?.type === 'jsonAsset' ? commissionAsset.attributes.data : {};

      const lineItems = transactionLineItems(
        listing,
        orderData,
        providerCommission,
        // HeroDrop Gold: only the buyer's percent can change here, and only for a Gold member
        heroDropGold.buyerCommission(customerCommission, isGoldBuyer)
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
      handleError(res, e);
    });
};
