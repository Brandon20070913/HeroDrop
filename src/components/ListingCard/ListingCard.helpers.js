import { displayPrice, isPriceVariationsEnabled } from '../../util/configHelpers';
import { formatMoneyShort } from '../../util/currency';
import { PRICE_MARK } from '../../util/displayCurrency';
import { FormattedMessage } from '../../util/reactIntl';
import {
  formatSellerName,
  getGradeAndBoxLabels,
  getListingMetaLabels,
  isNewListing,
} from '../../util/heroDropListing';
import { isTrustedSeller } from '../../util/heroDropBadges';
import { isPremiumMember } from '../../util/heroDropPremium';
import { FRAMED_RANKS, savedRankOf } from '../../util/capeswapRanks';
import { richText } from '../../util/richText';
import { types as sdkTypes } from '../../util/sdkLoader';
import { isBookingProcessAlias } from '../../transactions/transaction';

import css from './ListingCard.module.css';

const { Money } = sdkTypes;

const MIN_LENGTH_FOR_LONG_WORDS = 10;

const priceData = (price, currency, intl, formatEstimate) => {
  if (price && price.currency === currency) {
    // HeroDrop: "$149", not "$149.00". A price with cents keeps them.
    const formattedPrice = formatMoneyShort(intl, price);
    // HeroDrop display currency: the visitor picked another currency, so the card shows an
    // estimate in it. The real price stays one hover away, and in the card's spoken label.
    const estimate = formatEstimate ? formatEstimate(price) : null;
    if (estimate) {
      const priceTooltip = intl.formatMessage(
        { id: 'HeroDrop.currency.realPriceTooltip' },
        { price: formattedPrice, currency }
      );
      return {
        formattedPrice: estimate,
        isEstimate: true,
        priceTooltip,
        // The label says the estimate as the card shows it ("About €184.30"), and the real price
        // last, in the hover note's words (fix #50: the shown words stay together in the label)
        pricePlain: intl.formatMessage({ id: 'HeroDrop.currency.about' }, { price: estimate }),
        realPriceText: priceTooltip,
      };
    }
    return { formattedPrice, priceTooltip: formattedPrice };
  } else if (price) {
    return {
      formattedPrice: intl.formatMessage(
        { id: 'ListingCard.unsupportedPrice' },
        { currency: price.currency }
      ),
      priceTooltip: intl.formatMessage(
        { id: 'ListingCard.unsupportedPriceTitle' },
        { currency: price.currency }
      ),
    };
  }
  return {};
};

/**
 * User friction #24: the shipping line of a card, as on the item page: "+ $8 shipping" (an
 * estimate while the visitor picked another currency), "Free shipping", or "Local pickup only".
 * Null when the listing says nothing about delivery.
 *
 * @param {Object?} publicData the listing's public data
 * @param {string} currency the listing's currency
 * @param {Object} intl
 * @param {Function?} formatEstimate (price) => "CA$11.20", or null
 * @returns {string|null}
 */
export const cardShippingText = (publicData, currency, intl, formatEstimate) => {
  const shippingInCents = publicData?.shippingPriceInSubunitsOneItem;
  if (publicData?.shippingEnabled && typeof shippingInCents === 'number') {
    if (shippingInCents <= 0) {
      return intl.formatMessage({ id: 'HeroDrop.money.item.freeShipping' });
    }
    const money = new Money(shippingInCents, currency);
    const estimate = formatEstimate ? formatEstimate(money) : null;
    const price = estimate
      ? intl.formatMessage({ id: 'HeroDrop.currency.about' }, { price: estimate })
      : formatMoneyShort(intl, money);
    return intl.formatMessage({ id: 'HeroDrop.money.item.shipping' }, { price });
  }
  if (!publicData?.shippingEnabled && publicData?.pickupEnabled === true) {
    return intl.formatMessage({ id: 'HeroDrop.card.pickupOnly' });
  }
  return null;
};

/**
 * Returns all translated and formatted strings for ListingCard so the
 * presentational component can stay simple and aria-labels use the same copy.
 *
 * @param {Object} listing - API entity: listing or ownListing
 * @param {Object} config - app configuration (e.g. from useConfiguration())
 * @param {Object} intl - React Intl instance (e.g. from useIntl())
 * @param {Function?} formatEstimate - HeroDrop display currency: (price) => "CA$213.90", or
 *   null while prices show in the marketplace's own currency (see useEstimateFormatter)
 * @param {Object?} options
 * @param {boolean?} options.withShipping - User friction #24: the card shows the shipping line,
 *   so the label says it too
 * @param {string?} options.soldText - HeroDrop: the text of the "Sold" sticker when the card
 *   shows one. It takes the place of the NEW tag in the card's label.
 * @param {string?} options.exactText - CapeSwap: the text of the "Exact match" sticker, when shown
 * @param {Object?} options.shipsFrom - CapeSwap new 12 (4): { long, short } names of where it
 *   ships from (capeswapShipsFrom.js shipsFromNames), added to the shipping line
 * @param {Object?} options.sale - CapeSwap Shop sales (22 features, 14): the listing's running
 *   sale, { percent, priceCents }. The card then shows the sale price, with the listing's own
 *   price crossed out after it.
 * @returns {Object} translations and derived values:
 *   - titlePlain: raw title string (for aria/alt)
 *   - titleFormatted: React nodes from richText(title) for display
 *   - showPrice: whether to show the price block
 *   - priceTooltip: string for the price element's title attribute (tooltip on hover)
 *   - priceMessage: React nodes for the price block content (styled amount + per-unit)
 *   - cardAriaLabel: ready-to-use aria-label for the card link, in the order shown (sold, exact
 *     match or NEW tag, listing title, meta line, "Ships to" line, plain price line, seller, their
 *     rank and badges, then the real price when the card shows an estimate in another currency)
 *   - authorName: "ListingCard.author" string containing the seller's name, or '' when it is not known
 *   - metaLine: "Universe · Condition" built from the listing's own Console fields, or '' when it has neither
 *   - isNew: true when the listing was posted in the last 7 days
 *   - newTagText: the text of the NEW sticker tag
 *   - wasPrice: with a running sale, the listing's own price as text ("$100"), else null
 *   - saleTagText: with a running sale, "20% off", else null
 */
export const getListingCardTranslations = (listing, config, intl, formatEstimate, options = {}) => {
  const { title = '', price: listPrice, publicData, createdAt } = listing?.attributes || {};
  // CapeSwap Shop sales (22 features, 14): with a running sale, the price shown is the sale
  // price. The checkout still starts from the listing's own price and takes the sale off.
  const sale = options.sale && listPrice?.currency === config.currency ? options.sale : null;
  const price = sale ? new Money(sale.priceCents, listPrice.currency) : listPrice;

  // HeroDrop: "@name" when the display name has no spaces, the plain name otherwise
  const sellerName = formatSellerName(listing?.author?.attributes?.profile?.displayName);
  const authorName = sellerName
    ? intl.formatMessage({ id: 'ListingCard.author' }, { authorName: sellerName })
    : '';

  // Trust rebuild 3-1: on a seller's profile, "Like New · Opened" (grade and box)
  const metaLabels = options.gradeAndBox
    ? getGradeAndBoxLabels(config.listing.listingFields, publicData, intl)
    : getListingMetaLabels(config.listing.listingFields, publicData, intl);
  const metaLine = metaLabels.join(' · ');
  const isNew = isNewListing(createdAt);
  const newTagText = intl.formatMessage({ id: 'HeroDrop.listingCard.newTag' });

  const validListingTypes = config.listing.listingTypes || [];
  const { listingType } = publicData || {};
  const listingTypeConfig = validListingTypes.find(conf => conf.listingType === listingType);

  const showPrice = displayPrice(listingTypeConfig);
  const { formattedPrice, priceTooltip, isEstimate, pricePlain, realPriceText } = priceData(
    price,
    config.currency,
    intl,
    formatEstimate
  );

  const isPriceVariationsInUse = isPriceVariationsEnabled(publicData, listingTypeConfig);
  const hasMultiplePriceVariants = isPriceVariationsInUse && publicData?.priceVariants?.length > 1;
  const isBookable = isBookingProcessAlias(publicData?.transactionProcessAlias);

  const priceMessageId = hasMultiplePriceVariants
    ? 'ListingCard.priceStartingFrom'
    : 'ListingCard.price';

  const perUnitString = isBookable
    ? intl.formatMessage({ id: 'ListingCard.perUnit' }, { unitType: publicData?.unitType })
    : '';

  // Visible price block uses JSX spans for styling; aria-label needs a plain string.
  // An estimate reads "About €184" (fix #13 of the "50 fixes" job)
  // User friction #18: marked, so it waits for the picked currency instead of showing dollars
  const priceValue = isEstimate ? (
    <span className={css.priceValue} {...PRICE_MARK}>
      {/* User friction #16: the browser's translator leaves amounts as they are */}
      <FormattedMessage
        id="HeroDrop.currency.about"
        values={{ price: <span translate="no">{formattedPrice}</span> }}
      />
    </span>
  ) : (
    <span className={css.priceValue} translate="no" {...PRICE_MARK}>
      {formattedPrice}
    </span>
  );
  const pricePerUnit = isBookable ? <span className={css.perUnit}>{perUnitString}</span> : '';
  const priceMessage =
    showPrice && formattedPrice != null
      ? intl.formatMessage({ id: priceMessageId }, { priceValue, pricePerUnit })
      : '';

  // Trimmed, so the label does not read "$149 ," when there is no per-unit text after the price
  const priceMessagePlain =
    showPrice && formattedPrice != null
      ? intl
          .formatMessage(
            { id: priceMessageId },
            { priceValue: pricePlain || formattedPrice, pricePerUnit: perUnitString }
          )
          .trim()
      : '';

  // The whole card is one link, so its label carries everything a sighted visitor can read on
  // it, in the order it is shown (CapeSwap fix #50: a screen reader user who says what they see,
  // like "LEGO ... Marvel", must hear the same words in the same order)
  const tagText = options.soldText || options.exactText || (isNew ? newTagText : null);
  const wasPrice =
    sale && showPrice
      ? (formatEstimate && formatEstimate(listPrice)) || formatMoneyShort(intl, listPrice)
      : null;
  const saleTagText = wasPrice
    ? intl.formatMessage({ id: 'HeroDrop.sale.percentOff' }, { percent: sale.percent })
    : null;
  const salePlain = wasPrice
    ? intl.formatMessage({ id: 'HeroDrop.sale.cardLabel' }, { percent: sale.percent, wasPrice })
    : null;
  // User friction #24: what shipping costs, under the price (only on cards that show it)
  const shippingCost =
    options.withShipping && showPrice && listPrice?.currency === config.currency
      ? cardShippingText(publicData, listPrice.currency, intl, formatEstimate)
      : null;
  // CapeSwap new 12 (4): "+ $6 shipping · from TX" (the label says "Texas, United States")
  const shipsFrom = shippingCost && publicData?.shippingEnabled ? options.shipsFrom : null;
  const shippingText = shipsFrom
    ? intl.formatMessage(
        { id: 'HeroDrop.new12.shipsFrom.card' },
        { shipping: shippingCost, place: shipsFrom.short }
      )
    : shippingCost;
  const shippingLabel = shipsFrom
    ? intl.formatMessage(
        { id: 'HeroDrop.new12.shipsFrom.cardLabel' },
        { shipping: shippingCost, place: shipsFrom.long }
      )
    : shippingCost;
  // The seller's badges are pictures after the name, so the label names them in words
  const author = listing?.author;
  const trustedText =
    authorName && isTrustedSeller(author)
      ? intl.formatMessage({ id: 'HeroDrop.badge.trustedSeller' })
      : null;
  // RR-5: "Hero" or "Legend", the words on the tag after the name
  const rank = authorName ? savedRankOf(author) : null;
  const rankText = FRAMED_RANKS.includes(rank)
    ? intl.formatMessage({ id: `HeroDrop.rank.${rank}` })
    : null;
  const premiumText =
    authorName && isPremiumMember(author)
      ? intl.formatMessage({ id: 'HeroDrop.premium.memberLabel' })
      : null;
  const cardAriaLabel = [
    tagText,
    title,
    metaLine,
    // CapeSwap launch basics, Build 1: "Ships to: United States only", under the meta line
    options.shipsToLine || null,
    priceMessagePlain,
    salePlain,
    shippingLabel,
    authorName,
    // The rank and the PREMIUM sticker have words on the card, so they come first, in that order
    rankText,
    premiumText,
    trustedText,
    showPrice ? realPriceText : null,
  ]
    .filter(part => !!part)
    .join(', ');

  return {
    titlePlain: title,
    titleFormatted: richText(title, {
      longWordMinLength: MIN_LENGTH_FOR_LONG_WORDS,
      longWordClass: css.longWord,
    }),
    authorName,
    metaLine,
    isNew,
    newTagText,
    showPrice,
    priceTooltip,
    priceMessage,
    cardAriaLabel,
    wasPrice,
    saleTagText,
    shippingText,
  };
};
