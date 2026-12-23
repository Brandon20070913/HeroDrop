// ⚠️ If you modify the styling of this component and you're using the SectionListings component in your marketplace (featured listings)
// please reflect those changes in the calculateCarouselHeight function in SectionListing.js to avoid layout issues
import React from 'react';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { runningSaleOf } from '../../util/capeswapDeals';

import { useIntl } from '../../util/reactIntl';
import { requireListingImage } from '../../util/configHelpers';
import { lazyLoadWithDimensions } from '../../util/uiHelpers';
import { createSlug } from '../../util/urlHelpers';
import { getPlaceholderTintIndex } from '../../util/heroDropListing';

import {
  AspectRatioWrapper,
  FavoriteButton,
  NamedLink,
  ResponsiveImage,
  ListingCardThumbnail,
  UserBadges,
} from '../../components';

import { useEstimateFormatter } from '../../context/displayCurrencyContext';
import { PRICE_MARK } from '../../util/displayCurrency';
import { getListingCardTranslations } from './ListingCard.helpers';

import { isCollectionItem } from '../../util/capeswapCollection';
// CapeSwap Photo descriptions: the first photo's description is its alt text
import { altTextFor } from '../../util/capeswapAltTextCore';
import { useFamilyModeMark } from '../../util/capeswapFamilyMode';
import { useBlockLists } from '../../util/capeswapSafety';
import { shipsToLineOf, useShipsToHides, useShipsToLineOn } from '../../util/capeswapShipsTo';
import { useNew12 } from '../../util/capeswapNew12';
import { shipsFromNames, shipsFromOf } from '../../util/capeswapShipsFrom';
import { isSellerProfileLayoutOn } from '../../util/capeswapSellerTrust';

import { useHoldUntil } from '../../util/capeswapOffers';

import RankTag from '../CapeSwapRank/RankTag';

import css from './ListingCard.module.css';

const LazyImage = lazyLoadWithDimensions(ResponsiveImage, { nearViewportMargin: 600 });

/**
 * ListingCardImage
 * Component responsible for rendering the image part of the listing card.
 * It renders the first image from the listing's images array with lazy loading.
 * HeroDrop: the box behind the photo is a pastel dotted tile. It shows while the photo loads,
 * and it is all that shows when the listing has no photo.
 * Also wraps the image in a fixed aspect ratio container for consistent layout.
 * @component
 * @param {Object} props
 * @param {Object} props.listing listing entity with image data
 * @param {Function?} props.setActivePropsMaybe mouse enter/leave handlers for map highlighting
 * @param {string} props.title listing title for alt text
 * @param {string} props.renderSizes img/srcset size rules
 * @param {number} props.aspectWidth aspect ratio width
 * @param {number} props.aspectHeight aspect ratio height
 * @param {string} props.variantPrefix image variant prefix (e.g. "listing-card")
 * @param {boolean} props.showListingImage whether to show actual listing image or not
 * @param {Object?} props.style the background color for the listing card with no image
 * @param {boolean?} props.showNoImage without a photo: the "No image" tile, not the plain one
 * @returns {JSX.Element} listing image with fixed aspect ratio or fallback preview
 */
const ListingCardImage = props => {
  const {
    listing,
    setActivePropsMaybe,
    title,
    renderSizes,
    aspectWidth,
    aspectHeight,
    variantPrefix,
    aspectRatioClassName,
    lazyLoadImage,
    showNoImage,
  } = props;

  const firstImage = listing?.images?.[0] || null;
  const variants = firstImage
    ? Object.keys(firstImage?.attributes?.variants).filter(k => k.startsWith(variantPrefix))
    : [];

  const tintClasses = [css.tintBlue, css.tintRed, css.tintYellow, css.tintPurple];
  const tintClass = tintClasses[getPlaceholderTintIndex(listing?.id?.uuid)];
  const aspectRatioClass = classNames(aspectRatioClassName || css.aspectRatioWrapper, tintClass);
  const ImageComponent = lazyLoadImage ? LazyImage : ResponsiveImage;

  return (
    <AspectRatioWrapper
      className={aspectRatioClass}
      width={aspectWidth}
      height={aspectHeight}
      {...setActivePropsMaybe}
    >
      {firstImage ? (
        <ImageComponent
          rootClassName={css.rootForImage}
          alt={altTextFor(listing, firstImage) || title}
          image={firstImage}
          variants={variants}
          sizes={renderSizes}
        />
      ) : showNoImage ? (
        <ResponsiveImage rootClassName={css.noPhoto} alt={title} image={null} variants={[]} />
      ) : null}
    </AspectRatioWrapper>
  );
};

/**
 * ListingCard
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string?} props.aspectRatioClassName custom className for AspectRatioWrapper component
 * @param {Object} props.listing API entity: listing or ownListing
 * @param {string?} props.renderSizes for img/srcset
 * @param {Function?} props.setActiveListing
 * @param {boolean?} props.showAuthorInfo
 * @param {boolean?} props.isSold HeroDrop: true puts a "Sold" sticker on the photo (Favorites page)
 * @param {('profile')?} props.variant CapeSwap: 'profile' draws the bigger card of the profile page
 * @param {boolean?} props.isExactMatch CapeSwap Exactly this item: an "Exact match" sticker
 * @param {boolean?} props.isPinned CapeSwap Shop makeover (22 features, 16): a "Pinned" sticker
 * @param {boolean?} props.showNoImage CapeSwap round 2, fix 3: a listing without a photo gets the
 *   "No image" tile in place of the plain tinted one (the home shelves)
 * @returns {JSX.Element} listing card to be used in search result panel etc.
 */
export const ListingCard = props => {
  const config = useConfiguration();
  const intl = props.intl || useIntl();

  const {
    className,
    rootClassName,
    aspectRatioClassName,
    darkMode,
    listing,
    renderSizes,
    setActiveListing,
    showAuthorInfo = true,
    lazyLoadImage = true,
    isSold = false,
    variant,
    isExactMatch = false,
    isPinned = false,
    keepWhenNotShipped = false,
    showNoImage = false,
  } = props;

  // HeroDrop display currency: gives an estimate when the visitor picked another currency
  const formatEstimate = useEstimateFormatter(intl);
  // CapeSwap Family Mode (10): a mature listing's card is marked, so it can be hidden
  const familyModeMark = useFamilyModeMark(listing);
  // CapeSwap Block (22 features, 5): listings are hidden between two people with a block
  const blockLists = useBlockLists();
  // CapeSwap Ships to my country (22 features, 12): a visitor outside the United States sees
  // only the listings that ship to them
  const shipsToHides = useShipsToHides();
  // CapeSwap launch basics, Build 1: "Ships to: United States only" under the item's details
  const shipsToLineOn = useShipsToLineOn();
  const shipsToLine =
    shipsToLineOn && !isSold ? shipsToLineOf(listing?.attributes?.publicData, intl) : null;
  // CapeSwap new 12 (4): "from TX" after the shipping cost
  const shipsFromOn = useNew12('shipsFrom');
  const shipsFrom =
    shipsFromOn && !isSold
      ? shipsFromNames(shipsFromOf(listing?.attributes?.publicData), config?.localization?.locale)
      : null;
  // CapeSwap offers (Build 6): a saved item that is held for a buyer whose offer was accepted
  // reads "On hold", not "Sold" (known in the browser only, and only while OFFERS is on)
  const onHold = !!useHoldUntil(isSold ? listing : null);
  const soldText = isSold
    ? intl.formatMessage({ id: onHold ? 'HeroDrop.offers.onHold' : 'HeroDrop.favorites.soldTag' })
    : null;
  const exactText =
    !isSold && isExactMatch ? intl.formatMessage({ id: 'HeroDrop.exactItem.cardTag' }) : null;
  // CapeSwap Shop makeover (22 features, 16): a listing the seller pinned to the top of their shop
  const pinnedText =
    !isSold && !isExactMatch && isPinned
      ? intl.formatMessage({ id: 'HeroDrop.shop.pinnedTag' })
      : null;
  // CapeSwap Shop sales (22 features, 14): a running sale's price, the old one crossed out
  const shopSalesOn = useFeature22('shopSales');
  const sale = shopSalesOn && !isSold ? runningSaleOf(listing) : null;
  const translations = getListingCardTranslations(listing, config, intl, formatEstimate, {
    soldText,
    exactText: exactText || pinnedText,
    sale,
    // Trust rebuild 3-1: a seller profile's cards show the grade and the box
    gradeAndBox: variant === 'profile' && isSellerProfileLayoutOn(),
    shipsToLine,
    // User friction #24: the shipping line under the price
    withShipping: true,
    shipsFrom,
  });
  const {
    titlePlain,
    titleFormatted,
    cardAriaLabel,
    showPrice,
    priceTooltip,
    priceMessage,
    authorName,
    metaLine,
    isNew,
    newTagText,
    wasPrice,
    saleTagText,
    shippingText,
  } = translations;

  const classes = classNames(rootClassName || css.root, className, {
    [css.profile]: variant === 'profile',
  });

  const id = listing?.id?.uuid;
  const { title = '', publicData } = listing?.attributes || {};
  const slug = createSlug(title);

  const { listingType, cardStyle } = publicData || {};
  const validListingTypes = config.listing.listingTypes || [];
  const foundListingTypeConfig = validListingTypes.find(conf => conf.listingType === listingType);
  // Render the listing image only if listing images are enabled in the listing type
  const showListingImage = requireListingImage(foundListingTypeConfig);

  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;

  // Sets the listing as active in the search map when hovered (if the search map is enabled)
  const setActivePropsMaybe = setActiveListing
    ? {
        onMouseEnter: () => setActiveListing(listing?.id),
        onMouseLeave: () => setActiveListing(null),
      }
    : null;

  const hasAuthorLine = showAuthorInfo && !!authorName;
  const hasPriceLine = showPrice && !!priceMessage;
  // User friction #24: "+ $8 shipping" under the price
  const hasShippingLine = hasPriceLine && !!shippingText;

  // CapeSwap: a collection item is never for sale, so it never gets a listing card. Searches
  // leave collection items out already; this is the second lock.
  if (isCollectionItem(listing)) {
    return null;
  }
  if (blockLists.hides(listing?.author?.id?.uuid)) {
    return null;
  }
  if (!keepWhenNotShipped && shipsToHides(listing)) {
    return null;
  }

  // HeroDrop: the card is a box that holds two things side by side: the link to the listing
  // (the photo and all the texts) and the heart. A button cannot sit inside a link.
  return (
    <div className={classes} {...familyModeMark}>
      <NamedLink
        className={css.link}
        name="ListingPage"
        params={{ id, slug }}
        ariaLabel={cardAriaLabel}
      >
        <div className={css.photo}>
          {showListingImage ? (
            <ListingCardImage
              renderSizes={renderSizes}
              title={titlePlain}
              listing={listing}
              setActivePropsMaybe={setActivePropsMaybe}
              aspectWidth={aspectWidth}
              aspectHeight={aspectHeight}
              variantPrefix={variantPrefix}
              aspectRatioClassName={aspectRatioClassName}
              lazyLoadImage={lazyLoadImage}
              showNoImage={showNoImage}
            />
          ) : (
            <ListingCardThumbnail
              style={cardStyle}
              listingTitle={title}
              className={aspectRatioClassName}
              width={aspectWidth}
              height={aspectHeight}
              setActivePropsMaybe={setActivePropsMaybe}
            />
          )}
          {soldText ? (
            <span className={css.soldTag}>{soldText}</span>
          ) : isExactMatch ? (
            <span className={css.exactTag}>
              {intl.formatMessage({ id: 'HeroDrop.exactItem.cardTag' })}
            </span>
          ) : pinnedText ? (
            <span className={css.pinnedTag}>{pinnedText}</span>
          ) : isNew ? (
            <span className={css.newTag}>{newTagText}</span>
          ) : null}
        </div>
        {/* A space between the card's lines (fix #50). Flex boxes never draw it, but checkers like
            axe join the lines' words without one ("NEWLEGO") and then can't find them in the
            link's label. */}{' '}
        {/* HeroDrop order: title, "Universe · Condition", price, seller */}
        <div className={classNames(css.info, { [css.infoWithoutPrice]: !hasPriceLine })}>
          {showListingImage && (
            <div className={classNames(css.title, { [css.lightText]: darkMode })}>
              {titleFormatted}
            </div>
          )}{' '}
          {metaLine ? (
            <div className={classNames(css.meta, { [css.lightText]: darkMode })}>{metaLine}</div>
          ) : null}{' '}
          {shipsToLine ? (
            <>
              <div className={classNames(css.meta, { [css.lightText]: darkMode })}>
                {shipsToLine}
              </div>{' '}
            </>
          ) : null}
          {showPrice ? (
            <div
              className={classNames(css.price, { [css.lightText]: darkMode })}
              title={priceTooltip}
            >
              {priceMessage}
              {wasPrice ? (
                <>
                  {' '}
                  <s className={css.wasPrice} translate="no" {...PRICE_MARK}>
                    {wasPrice}
                  </s>{' '}
                  <span className={css.saleTag}>{saleTagText}</span>
                </>
              ) : null}
            </div>
          ) : null}{' '}
          {hasShippingLine ? (
            <>
              <div
                className={classNames(css.shipping, { [css.lightText]: darkMode })}
                {...PRICE_MARK}
              >
                {shippingText}
              </div>{' '}
            </>
          ) : null}
          {hasAuthorLine ? (
            <div className={classNames(css.authorInfo, { [css.lightText]: darkMode })}>
              <span className={css.authorName} translate="no">
                {authorName}
              </span>{' '}
              {/* RR-5: Hero or Legend, as on the seller's profile */}
              <RankTag user={listing?.author} />
              {/* HeroDrop: the Trusted Seller badge and the PREMIUM sticker, when the seller has them */}
              <UserBadges user={listing?.author} size="card" />
            </div>
          ) : null}
        </div>
      </NamedLink>
      {/* The heart sits at the right end of the price row. It is not part of the link. */}
      <FavoriteButton
        className={classNames(css.heart, {
          [css.heartAboveSeller]: hasAuthorLine,
          [css.heartAboveShipping]: hasShippingLine,
        })}
        listingId={id}
        listingTitle={titlePlain}
        onDark={darkMode}
      />
    </div>
  );
};

export default ListingCard;
