import React from 'react';
import classNames from 'classnames';

import { useConfiguration } from '../../../../context/configurationContext';
import { useEstimateFormatter } from '../../../../context/displayCurrencyContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { createSlug } from '../../../../util/urlHelpers';
import { useFamilyModeMark } from '../../../../util/capeswapFamilyMode';
import {
  formatSellerName,
  getListingCategoryPath,
  getPlaceholderTintIndex,
} from '../../../../util/heroDropListing';
import { isSiteLink } from '../../../../util/capeswapHomeSections';
import { altTextFor } from '../../../../util/capeswapAltTextCore';
import configHomeSections from '../../../../config/configHomeSections';
import { FavoriteButton, NamedLink, ResponsiveImage, UserBadges } from '../../../../components';
import RankTag from '../../../../components/CapeSwapRank/RankTag';
import { getListingCardTranslations } from '../../../../components/ListingCard/ListingCard.helpers';

import {
  CarouselArrows,
  HomeHeading,
  SeeAllButton,
  homeSectionCss,
  useCarousel,
} from '../HomeSectionParts/HomeSectionParts';
import { PICKS_FROM_HEARTS, PICKS_FROM_HEROES, PICKS_FROM_VIEWED } from './pickedForYou';
import usePickedForYou from './usePickedForYou';
import css from './SectionPickedForYou.module.css';

const SKELETON_CARDS = 6;
const CARD_IMAGE_SIZES = '(max-width: 767px) 46vw, (max-width: 1023px) 31vw, 200px';

// (Also drawn by the shelf "From sellers you follow": SectionFollowedSellers.)
export const PickCard = props => {
  const { listing, intl, config, formatEstimate } = props;
  const familyModeMark = useFamilyModeMark(listing);
  const id = listing.id.uuid;
  const title = listing.attributes?.title || '';
  const publicData = listing.attributes?.publicData || {};
  const { priceMessage, priceTooltip } = getListingCardTranslations(
    listing,
    config,
    intl,
    formatEstimate
  );
  const itemType = getListingCategoryPath(config.categoryConfiguration, publicData)[0]?.name;
  const seller = formatSellerName(listing.author?.attributes?.profile?.displayName);

  const image = listing.images?.[0] || null;
  const variantPrefix = config.layout?.listingImage?.variantPrefix || 'listing-card';
  const variants = image
    ? Object.keys(image.attributes?.variants || {}).filter(k => k.startsWith(variantPrefix))
    : [];
  const tints = [css.tintBlue, css.tintRed, css.tintYellow, css.tintPurple];

  return (
    <div className={css.card} {...familyModeMark}>
      <NamedLink
        className={css.cardLink}
        name="ListingPage"
        params={{ id, slug: createSlug(title) }}
      >
        {/* Without a photo: the "No image" tile, as on every home shelf (round 2, fix 3) */}
        <span className={classNames(css.photo, tints[getPlaceholderTintIndex(id)])}>
          <ResponsiveImage
            rootClassName={variants.length > 0 ? css.image : css.noPhoto}
            alt={image ? altTextFor(listing, image) : title}
            image={variants.length > 0 ? image : null}
            variants={variants}
            sizes={CARD_IMAGE_SIZES}
            loading="lazy"
          />
        </span>
        <span className={css.name}>{title}</span>
        {itemType ? <span className={css.itemType}>{itemType}</span> : null}
        {priceMessage ? (
          <span className={css.price} title={priceTooltip}>
            {priceMessage}
          </span>
        ) : null}
        {seller ? (
          <span className={css.seller}>
            <span className={css.sellerName}>{seller}</span>
            <RankTag user={listing.author} />
            <UserBadges user={listing.author} size="card" />
          </span>
        ) : null}
      </NamedLink>
      <FavoriteButton className={css.heart} listingId={id} listingTitle={title} />
    </div>
  );
};

export const SkeletonCard = () => (
  <span className={css.skeletonCard} aria-hidden="true">
    <span className={classNames(homeSectionCss.skeleton, css.skeletonPhoto)} />
    <span className={classNames(homeSectionCss.skeleton, css.skeletonLine)} />
    <span className={classNames(homeSectionCss.skeleton, css.skeletonLineShort)} />
  </span>
);

/**
 * CapeSwap Picked For You: a row of cards picked for this visitor, with a line under the title
 * that says why: "Because you hearted …", "Based on what you've looked at", or new listings
 * from every universe. How they are picked is in pickedForYou.js.
 *
 * The picks depend on who is looking, so they are found once the page runs in the browser.
 * Gray cards hold their place meanwhile. With fewer picks than the minimum in
 * config/configHomeSections.js, the section is hidden.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.sectionId the section's id
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const SectionPickedForYou = props => {
  const { sectionId = 'picked-for-you', className } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const formatEstimate = useEstimateFormatter(intl);
  const settings = configHomeSections.pickedForYou || {};

  const { picks, listings } = usePickedForYou({
    enabled: configHomeSections.sections?.pickedForYou !== false,
  });
  const isLoading = picks === null;
  const carousel = useCarousel(isLoading ? SKELETON_CARDS : listings.length);

  const minimum = settings.minimum || 4;
  if (configHomeSections.sections?.pickedForYou === false) {
    return null;
  }
  if (!isLoading && (!picks.kind || listings.length < minimum)) {
    return null;
  }

  const titleId = `${sectionId}-title`;
  const trackId = `${sectionId}-row`;
  const title = intl.formatMessage({ id: 'HeroDrop.homeSections.pickedForYou.title' });
  const subtitle = isLoading ? (
    <span className={css.subtitlePlaceholder} aria-hidden="true">
      &nbsp;
    </span>
  ) : picks.kind === PICKS_FROM_HEARTS ? (
    <FormattedMessage
      id="HeroDrop.homeSections.pickedForYou.because"
      values={{ title: picks.title }}
    />
  ) : picks.kind === PICKS_FROM_VIEWED ? (
    <FormattedMessage id="HeroDrop.homeSections.pickedForYou.viewed" />
  ) : picks.kind === PICKS_FROM_HEROES ? (
    <FormattedMessage id="HeroDrop.homeSections.pickedForYou.heroes" />
  ) : (
    <FormattedMessage id="HeroDrop.homeSections.pickedForYou.trending" />
  );
  const seeAllLink = isSiteLink(settings.seeAllLink) ? settings.seeAllLink : '/s?sort=createdAt';

  return (
    <section
      id={sectionId}
      className={classNames(homeSectionCss.section, className)}
      aria-labelledby={titleId}
      aria-busy={isLoading}
    >
      <div className={homeSectionCss.content}>
        <HomeHeading
          titleId={titleId}
          title={title}
          subtitle={subtitle}
          arrows={
            isLoading ? null : (
              <CarouselArrows carousel={carousel} label={title} controlsId={trackId} />
            )
          }
        />
        <ul
          id={trackId}
          ref={carousel.trackRef}
          className={classNames(homeSectionCss.track, css.track)}
          role="list"
        >
          {isLoading
            ? [...Array(SKELETON_CARDS).keys()].map(i => (
                <li key={i} className={homeSectionCss.item}>
                  <SkeletonCard />
                </li>
              ))
            : listings.map(listing => (
                <li key={listing.id.uuid} className={homeSectionCss.item}>
                  <PickCard
                    listing={listing}
                    intl={intl}
                    config={config}
                    formatEstimate={formatEstimate}
                  />
                </li>
              ))}
        </ul>
        {isLoading ? (
          <p className={homeSectionCss.visuallyHidden} role="status">
            <FormattedMessage id="HeroDrop.homeSections.pickedForYou.loading" />
          </p>
        ) : (
          <SeeAllButton
            to={seeAllLink}
            ariaLabel={intl.formatMessage({
              id: 'HeroDrop.homeSections.pickedForYou.seeAllLabel',
            })}
          >
            <FormattedMessage id="HeroDrop.homeSections.seeAll" />
          </SeeAllButton>
        )}
      </div>
    </section>
  );
};

export { css as pickedForYouCss };

export default SectionPickedForYou;
