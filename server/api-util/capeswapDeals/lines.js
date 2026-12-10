/**
 * CapeSwap deals (22 features, Batch 3): an order's price lines when one of the four money
 * features is switched on (Bundle and save, Shop sales and codes, Creator codes, Seller
 * invite reward). While all four are off this file is never used and every order's lines are
 * made exactly as before (server/api-util/lineItems.js).
 *
 * The rules (the math is in src/util/capeswapDealsCore.js):
 * - An order gets ONE discount: the one that saves the buyer the most.
 * - A seller's own offer (sale, code, bundle discount) is paid by the seller. It lowers what
 *   the buyer pays and what the seller gets, and CapeSwap's fee is worked out on the lower
 *   price: "the fee is on what the buyer actually pays for the items".
 * - CapeSwap's offers (grand opening, creator code, Gold) lower what the buyer pays only, and
 *   are never more than CapeSwap's fee on the order. The seller's money does not change.
 * - Shipping is never discounted and never part of the fee.
 *
 * Everything in "deals" is found out by the server (resolve.js). Nothing the browser sends
 * is read here except which listings are in the bundle, and those are loaded and checked by
 * the server before they get here.
 */
const { types } = require('sharetribe-flex-sdk');
const defaultMoneySettings = require('../../../src/config/configMoney');
const defaultSettings = require('../../../src/config/configFeatures22');
const core = require('../../../src/util/capeswapDealsCore');
const {
  calculateLineTotal,
  calculateTotalForCustomer,
  calculateTotalForProvider,
  getProviderCommissionMaybe,
  getCustomerCommissionMaybe,
} = require('../lineItemHelpers');
const { LINE_ITEM_GOLD_SAVINGS, LINE_ITEM_GRAND_OPENING_DISCOUNT } = require('../capeswapMoney');

const { Money } = types;

// "Sale (20% off)": the seller's sale. It lowers what the buyer pays and what the seller gets.
const LINE_ITEM_SHOP_SALE = 'line-item/shop-sale';
// "Code FIGUREFAN10 (10% off)": the seller's own code. Paid by the seller.
const LINE_ITEM_SHOP_CODE = 'line-item/shop-code';
// "Bundle discount (10%)": the seller's discount on 2 or more items. Paid by the seller.
const LINE_ITEM_BUNDLE_DISCOUNT = 'line-item/bundle-discount';
// "Creator code": money off a first order. Paid by CapeSwap, out of its fee.
const LINE_ITEM_CREATOR_CODE = 'line-item/creator-code';
// Every other item of a bundle has its own line: this, then the listing's ID. Only the
// server makes price lines, so the IDs in them can be trusted later (to mark the items sold).
const BUNDLE_ITEM_PREFIX = 'line-item/bundle-item-';
const SHIPPING_LINE = 'line-item/shipping-fee';

const LINE_OF_KIND = {
  [core.KIND_SALE]: LINE_ITEM_SHOP_SALE,
  [core.KIND_SHOP_CODE]: LINE_ITEM_SHOP_CODE,
  [core.KIND_BUNDLE]: LINE_ITEM_BUNDLE_DISCOUNT,
  [core.KIND_CREATOR_CODE]: LINE_ITEM_CREATOR_CODE,
  [core.KIND_GRAND_OPENING]: LINE_ITEM_GRAND_OPENING_DISCOUNT,
  [core.KIND_GOLD]: LINE_ITEM_GOLD_SAVINGS,
};
const KIND_OF_LINE = Object.keys(LINE_OF_KIND).reduce(
  (all, kind) => ({ ...all, [LINE_OF_KIND[kind]]: kind }),
  {}
);
// The discount lines this file added to the ones an order could already have
const DEAL_LINES = [
  LINE_ITEM_SHOP_SALE,
  LINE_ITEM_SHOP_CODE,
  LINE_ITEM_BUNDLE_DISCOUNT,
  LINE_ITEM_CREATOR_CODE,
];

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id?.uuid : ref) || null;

const isBundleItemLine = line => `${line?.code || ''}`.startsWith(BUNDLE_ITEM_PREFIX);

/**
 * The listing IDs of the other items in a bundle order, read from its price lines.
 *
 * @param {Array<Object>} lineItems
 * @returns {Array<string>}
 */
const bundleListingIds = lineItems =>
  (lineItems || [])
    .filter(line => isBundleItemLine(line) && !line.reversal)
    .map(line => line.code.slice(BUNDLE_ITEM_PREFIX.length));

const bothSides = ['customer', 'provider'];

/**
 * The seller fee lines on an amount, with the seller's own fee percent when they have one.
 */
const feeLines = (providerCommission, feePercent, baseInCents, currency) => {
  const hasPercent = typeof providerCommission?.percentage === 'number';
  const commission =
    hasPercent && typeof feePercent === 'number'
      ? {
          ...providerCommission,
          percentage: core.feePercentToUse(providerCommission.percentage, feePercent),
        }
      : providerCommission;
  const base = { unitPrice: new Money(baseInCents, currency), quantity: 1 };
  return getProviderCommissionMaybe(commission, base, currency);
};

/**
 * An order's price lines.
 *
 * @param {Object} params
 * @param {Object} params.listing the listing the order is for
 * @param {Object} params.order its item line, as lineItems.js made it
 * @param {Array<Object>} params.deliveryLines the shipping line lineItems.js made, if any
 * @param {Array<Object>} params.protectorLines the Add a Protector line, if any
 * @param {Object?} params.providerCommission from Console
 * @param {Object?} params.buyerCommission from Console, null while buyers pay no fee
 * @param {string} params.currency
 * @param {Object} params.buyer { isGold, grandOpening }, decided by the server
 * @param {Object} params.deals what the server found out (resolve.js):
 *   feePercent (number|null), salePercents ({ listingId: percent }), shopCode ({ code,
 *   percent }|null), creatorCode ({ code }|null), bundle ({ listings, percent,
 *   extraShippingCents }|null)
 * @param {boolean} params.isShipping the buyer chose shipping
 * @param {Object?} params.moneySettings defaults to src/config/configMoney.js
 * @param {Object?} params.settings defaults to src/config/configFeatures22.js
 * @returns {Array<Object>} lineItems
 */
const orderLineItems = params => {
  const {
    listing,
    order,
    deliveryLines = [],
    protectorLines = [],
    providerCommission,
    buyerCommission,
    currency,
    buyer = {},
    deals = {},
    isShipping,
    moneySettings = defaultMoneySettings,
    settings = defaultSettings,
  } = params;
  const bundle = deals.bundle && deals.bundle.listings?.length > 0 ? deals.bundle : null;

  // The items: the order's own, then every other item of the bundle
  const bundleLines = bundle
    ? bundle.listings.map(l => ({
        code: `${BUNDLE_ITEM_PREFIX}${idOf(l.id)}`,
        unitPrice: new Money(l.attributes.price.amount, currency),
        quantity: 1,
        includeFor: bothSides,
      }))
    : [];
  const itemLines = [order, ...bundleLines];
  const itemListings = [listing, ...(bundle ? bundle.listings : [])];
  const itemTotals = itemLines.map(line => calculateLineTotal(line).amount);
  const itemTotal = itemTotals.reduce((sum, amount) => sum + amount, 0);

  // Shipping: a bundle pays one shipping fee plus the seller's extra-item fee for the others
  const bundleShipping =
    bundle && isShipping
      ? core.bundleShippingCents(
          itemListings.map(l => l.attributes.publicData?.shippingPriceInSubunitsOneItem),
          bundle.extraShippingCents
        )
      : null;
  const shippingLines =
    bundle && isShipping
      ? bundleShipping === null
        ? []
        : [
            {
              code: SHIPPING_LINE,
              unitPrice: new Money(bundleShipping, currency),
              quantity: 1,
              includeFor: bothSides,
            },
          ]
      : deliveryLines;
  // A bundle gets no protector line: the protector is chosen on one item's own page
  const otherLines = [...shippingLines, ...(bundle ? [] : protectorLines)];
  const buyerFeeLines = getCustomerCommissionMaybe(buyerCommission, order, currency);
  const linesWithFeeOn = base => [
    ...itemLines,
    ...otherLines,
    ...feeLines(providerCommission, deals.feePercent, base, currency),
    ...buyerFeeLines,
  ];

  // CapeSwap's fee on the order before any discount: what CapeSwap's own offers can use
  const plain = linesWithFeeOn(itemTotal);
  const feeInCents = Math.max(
    0,
    calculateTotalForCustomer(plain).amount - calculateTotalForProvider(plain).amount
  );

  const salePercents = deals.salePercents || {};
  const saleInCents = itemListings.reduce(
    (sum, l, i) => sum + core.percentOff(itemTotals[i], salePercents[idOf(l.id)] || 0),
    0
  );
  const chosen = core.chooseDeal(moneySettings, {
    itemTotalInCents: itemTotal,
    feeInCents,
    saleInCents,
    shopCodeInCents: deals.shopCode ? core.percentOff(itemTotal, deals.shopCode.percent) : 0,
    bundleInCents: bundle ? core.percentOff(itemTotal, bundle.percent) : 0,
    grandOpening: buyer.grandOpening === true,
    creatorCodeInCents: deals.creatorCode ? core.creatorCodeOffInCents(settings, itemTotal) : 0,
    isGold: buyer.isGold === true,
  });
  if (!chosen.kind) {
    return plain;
  }

  const discountLine = {
    code: LINE_OF_KIND[chosen.kind],
    unitPrice: new Money(chosen.amountInCents, currency),
    quantity: -1,
    includeFor: chosen.paidBy === 'seller' ? bothSides : ['customer'],
  };
  const lines =
    chosen.paidBy === 'seller'
      ? [
          ...itemLines,
          discountLine,
          ...otherLines,
          ...feeLines(
            providerCommission,
            deals.feePercent,
            itemTotal - chosen.amountInCents,
            currency
          ),
          ...buyerFeeLines,
        ]
      : [...plain, discountLine];

  // A safety check that can only fail if the rules above were broken: Sharetribe needs the
  // buyer to pay more than 0 and at least what the seller gets.
  const payin = calculateTotalForCustomer(lines).amount;
  const payout = calculateTotalForProvider(lines).amount;
  return payin > 0 && payin >= payout ? lines : plain;
};

/**
 * The discount an order's lines carry: { kind, amountInCents }, or null.
 *
 * @param {Array<Object>} lineItems
 * @returns {Object|null}
 */
const dealOfLines = lineItems => {
  const line = (lineItems || []).find(item => KIND_OF_LINE[item.code] && !item.reversal);
  return line
    ? { kind: KIND_OF_LINE[line.code], amountInCents: Math.abs(calculateLineTotal(line).amount) }
    : null;
};

/**
 * The notes saved on the order for reading (its protected data): which seller offer or
 * creator code it got, and the titles of a bundle's other items. A note a browser tried to
 * send by itself is taken out. The price lines are what counts.
 *
 * @param {Object?} protectedData what the checkout page sent
 * @param {Array<Object>} lineItems the order's final price lines
 * @param {Object?} deals what the server found out
 * @returns {Object} the protected data to save
 */
const withDealNotes = (protectedData, lineItems, deals = {}) => {
  const { [core.DEAL_KEY]: sentDeal, [core.BUNDLE_ITEMS_KEY]: sentItems, ...rest } =
    protectedData || {};
  const deal = dealOfLines(lineItems);
  const isOurs = deal && DEAL_LINES.includes(LINE_OF_KIND[deal.kind]);
  const percentOfKind = {
    [core.KIND_SHOP_CODE]: deals.shopCode?.percent,
    [core.KIND_BUNDLE]: deals.bundle?.percent,
  };
  const codeOfKind = {
    [core.KIND_SHOP_CODE]: deals.shopCode?.code,
    [core.KIND_CREATOR_CODE]: deals.creatorCode?.code,
  };
  // A sale's percent is named only when every item on sale has the same one
  const salePercents = Object.values(deals.salePercents || {}).filter(p => p > 0);
  const onePercent = salePercents.every(p => p === salePercents[0]) ? salePercents[0] : null;
  const dealNote = isOurs
    ? {
        [core.DEAL_KEY]: {
          kind: deal.kind,
          amountCents: deal.amountInCents,
          ...(codeOfKind[deal.kind] ? { code: codeOfKind[deal.kind] } : {}),
          ...(deal.kind === core.KIND_SALE && onePercent ? { percent: onePercent } : {}),
          ...(percentOfKind[deal.kind] ? { percent: percentOfKind[deal.kind] } : {}),
        },
      }
    : {};
  const ids = bundleListingIds(lineItems);
  const bundleListings = deals.bundle?.listings || [];
  const itemsNote =
    ids.length > 0
      ? {
          [core.BUNDLE_ITEMS_KEY]: {
            items: ids.map(id => {
              const l = bundleListings.find(x => idOf(x.id) === id);
              return {
                id,
                title: `${l?.attributes?.title || ''}`.slice(0, 120),
                priceCents: l?.attributes?.price?.amount ?? null,
              };
            }),
          },
        }
      : {};
  return { ...rest, ...dealNote, ...itemsNote };
};

module.exports = {
  LINE_ITEM_SHOP_SALE,
  LINE_ITEM_SHOP_CODE,
  LINE_ITEM_BUNDLE_DISCOUNT,
  LINE_ITEM_CREATOR_CODE,
  BUNDLE_ITEM_PREFIX,
  DEAL_LINES,
  LINE_OF_KIND,
  isBundleItemLine,
  bundleListingIds,
  orderLineItems,
  dealOfLines,
  withDealNotes,
};
