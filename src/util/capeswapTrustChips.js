import configFirsts from '../config/configFirsts';
import { isTrustedSeller } from './heroDropBadges';
import { cleanBoxFlaws, retailCompare } from './capeswapFirstsCore';
import { categoryHasBox } from './capeswapCondition';
import { STICKER_SHOWN, brandNamesOf, firstsDataOf, labelledImageOf } from './capeswapFirstsFields';
import { editionKeyOf, editionOf, receiptShownOf, stickerBrandOf } from './capeswapProofCore';
import { editionHoldOf } from './capeswapReview';
import { packingBadgeOf } from './capeswapPackingScoreCore';

/**
 * CapeSwap trust chips (fix #18 of the "50 fixes" job): the few short chips next to a listing's
 * price. They follow the same rules as the full parts in the "Trust details" panel, so a chip
 * never says more than the part under it.
 */

// The owner's order: the first ones that apply are the ones shown
export const TRUST_CHIP_ORDER = [
  'trustedSeller',
  'inHand',
  'boxFlaws',
  'stickerShown',
  'uniqueEdition',
  'receiptOnFile',
  'packsLikeAPro',
  'retailCheck',
];

// At most this many chips next to the price
export const MAX_TRUST_CHIPS = 3;

/**
 * The chips that apply to a listing, in the owner's order, at most `max` of them.
 *
 * @param {Object} options
 * @param {Object} options.listing the listing, with its author, images and current stock
 * @param {Object?} options.author the seller, when the page has it apart from the listing
 * @param {Array<Object>?} options.listingFields Console listing fields (for the sticker brands)
 * @param {Function?} options.isOn (switchName) => boolean, the 20 firsts switches
 * @param {number?} options.max how many chips at most
 * @returns {Array<{ id: string, count: number? }>} the chips. "boxFlaws" has the flaw count
 *   (0 means the seller marked the box as having no flaws).
 */
export const trustChipsOf = ({
  listing,
  author: authorGiven,
  listingFields,
  isOn = () => true,
  max = MAX_TRUST_CHIPS,
}) => {
  if (!listing?.attributes) {
    return [];
  }
  const { publicData = {}, metadata = {}, state, price } = listing.attributes;
  const author = authorGiven || listing.author;
  const found = {};

  found.trustedSeller = isTrustedSeller(author);

  const stock = listing.currentStock?.attributes?.quantity;
  const inStock = typeof stock !== 'number' || stock > 0;
  found.inHand = isOn('inHand') && publicData.inHand === true && state === 'published' && inStock;

  // Not for an item without a box (comics), even with a box map saved earlier
  if (isOn('boxMap') && categoryHasBox(publicData)) {
    const flaws = cleanBoxFlaws(publicData.boxFlaws, {
      maxDots: configFirsts.boxMapMaxDots,
      noteMax: configFirsts.boxMapNoteMaxLength,
      imageCount: (listing.images || []).length,
    });
    found.boxFlaws =
      flaws.length > 0 ? { count: flaws.length } : publicData.boxNoFlaws === true && { count: 0 };
  }

  found.stickerShown =
    isOn('stickerCheck') &&
    publicData.noSticker !== true &&
    !!stickerBrandOf(brandNamesOf(publicData, listingFields), configFirsts.stickerBrands) &&
    !!labelledImageOf(listing, STICKER_SHOWN);

  if (isOn('editionGuard')) {
    const edition = editionOf(publicData);
    const check = metadata.editionCheck;
    found.uniqueEdition =
      !!edition &&
      !!check &&
      check.unique === true &&
      check.key === editionKeyOf(edition) &&
      !editionHoldOf(metadata);
  }

  found.receiptOnFile = isOn('receiptOnFile') && !!receiptShownOf(metadata);

  found.packsLikeAPro =
    isOn('packingScore') &&
    !!packingBadgeOf(author?.attributes?.profile?.metadata?.packingScore)?.pro;

  const { retailPrice } = firstsDataOf(publicData);
  found.retailCheck =
    isOn('retailCheck') &&
    !!retailPrice &&
    typeof price?.amount === 'number' &&
    price.currency === 'USD' &&
    !!retailCompare(price.amount, retailPrice, configFirsts.retailAboutPercent);

  return TRUST_CHIP_ORDER.filter(id => !!found[id])
    .map(id => (typeof found[id] === 'object' ? { id, ...found[id] } : { id }))
    .slice(0, max);
};
