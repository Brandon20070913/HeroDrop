import React, { useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../../../context/configurationContext';
import { useEstimateFormatter } from '../../../../context/displayCurrencyContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { createSlug } from '../../../../util/urlHelpers';
import { makeGetListingsByIdSelector } from '../../../../ducks/marketplaceData.duck';
import {
  useFamilyMode,
  useFamilyModeMark,
  withoutFamilyHidden,
} from '../../../../util/capeswapFamilyMode';
import { selectFavoriteIds } from '../../../../ducks/favorites.duck';
import {
  formatSellerName,
  getListingCategoryPath,
  getPlaceholderTintIndex,
} from '../../../../util/heroDropListing';
import { isSiteLink, readRecentlyViewed } from '../../../../util/capeswapHomeSections';
import { altTextFor } from '../../../../util/capeswapAltTextCore';
import configHomeSections from '../../../../config/configHomeSections';
import { FavoriteButton, NamedLink, ResponsiveImage, UserBadges } from '../../../../components';
import { getListingCardTranslations } from '../../../../components/ListingCard/ListingCard.helpers';

import {
  CarouselArrows,
  HomeHeading,
  SeeAllButton,
  homeSectionCss,
  useCarousel,
} from '../HomeSectionParts/HomeSectionParts';
import { PICKS_FROM_HEARTS, PICKS_FROM_VIEWED, loadPicks } from './pickedForYou';
import css from './SectionPickedForYou.module.css';

const SKELETON_CARDS = 6;
const CARD_IMAGE_SIZES = '(max-width: 767px) 46vw, (max-width: 1023px) 31vw, 200px';

const PickCard = props => {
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
        <span className={classNames(css.photo, tints[getPlaceholderTintIndex(id)])}>
          {image && variants.length > 0 ? (
            <ResponsiveImage
              rootClassName={css.image}
              alt={altTextFor(listing, image)}
              image={image}
              variants={variants}
              sizes={CARD_IMAGE_SIZES}
              loading="lazy"
            />
          ) : null}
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
            <UserBadges user={listing.author} size="card" />
          </span>
        ) : null}
      </NamedLink>
      <FavoriteButton className={css.heart} listingId={id} listingTitle={title} />
    </div>
  );
};

const SkeletonCard = () => (
  <span className={css.skeletonCard} aria-hidden="true">
    <span className={classNames(homeSectionCss.skeleton, css.skeletonPhoto)} />
    <span className={classNames(homeSectionCss.skeleton, css.skeletonLine)} />
    <span className={classNames(homeSectionCss.skeleton, css.skeletonLineShort)} />
  </span>
);

const NO_IDS = [];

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
  const dispatch = useDispatch();
  const formatEstimate = useEstimateFormatter(intl);
  const settings = configHomeSections.pickedForYou || {};

  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const currentUser = useSelector(state => state.user?.currentUser);
  const heartedIds = useSelector(selectFavoriteIds);
  const ownUserId = currentUser?.id?.uuid || null;
  // A signed-in visitor's hearts are known once their account has loaded
  const isUserKnown = !isAuthenticated || !!ownUserId;

  // { kind, title, ids } once the picks are found; null while they are being found
  const [picks, setPicks] = useState(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // The picks are found once for each visitor: hearting a card does not reshuffle the row
  const loadedFor = useRef(null);
  useEffect(() => {
    const visitor = ownUserId || 'signed-out';
    if (!mounted || !isUserKnown || loadedFor.current === visitor) {
      return;
    }
    loadedFor.current = visitor;
    setPicks(null);
    dispatch(
      loadPicks({
        config,
        ownUserId,
        heartedIds: ownUserId ? heartedIds : [],
        viewedIds: readRecentlyViewed(settings.recentlyViewedKept || 20),
        settings,
      })
    ).then(result => {
      // A visitor who signed in or out meanwhile gets their own picks instead
      if (loadedFor.current === visitor) {
        setPicks(result);
      }
    });
  }, [mounted, isUserKnown, ownUserId]);

  const getListings = useMemo(makeGetListingsByIdSelector, []);
  const ids = picks?.ids || NO_IDS;
  const allPicks = useSelector(state => getListings(state, ids));
  // CapeSwap Family Mode (10): while it is on, mature listings are left out
  const familyMode = useFamilyMode();
  const listings = useMemo(() => withoutFamilyHidden(allPicks, familyMode), [allPicks, familyMode]);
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

export default SectionPickedForYou;
