import React, { useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';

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
import { getPlaceholderTintIndex } from '../../../../util/heroDropListing';
import { timeAgo, isSiteLink } from '../../../../util/capeswapHomeSections';
import { altTextFor } from '../../../../util/capeswapAltTextCore';
import configHomeSections from '../../../../config/configHomeSections';
import { FavoriteButton, NamedLink, ResponsiveImage } from '../../../../components';
import { getListingCardTranslations } from '../../../../components/ListingCard/ListingCard.helpers';

import {
  CarouselArrows,
  HomeHeading,
  SeeAllButton,
  homeSectionCss,
  useCarousel,
} from '../HomeSectionParts/HomeSectionParts';
import css from './SectionFreshDrops.module.css';

// With fewer listings than this, a "Got something to sell?" tile is added
const MIN_TILES = 4;
const NO_IDS = [];
const TILE_IMAGE_SIZES = '(max-width: 767px) 82vw, (max-width: 1023px) 46vw, 300px';

/**
 * "Listed 2h ago". The moment it is measured from is the moment the listings were loaded, so
 * the server and the browser write the same words; once the page runs in the browser, it is
 * measured from the browser's own clock.
 */
const useAgeMoment = loadedAt => {
  const [now, setNow] = useState(null);
  useEffect(() => setNow(Date.now()), []);
  return new Date(now || loadedAt || Date.now());
};

const FreshDropTile = props => {
  const { listing, moment, intl, config, formatEstimate } = props;
  const familyModeMark = useFamilyModeMark(listing);
  const id = listing.id.uuid;
  const title = listing.attributes?.title || '';
  const { priceMessage, priceTooltip } = getListingCardTranslations(
    listing,
    config,
    intl,
    formatEstimate
  );
  const age = timeAgo(listing.attributes?.createdAt, moment);
  const ageText = age
    ? intl.formatMessage({ id: 'HeroDrop.homeSections.freshDrops.listedAgo' }, age)
    : null;

  const image = listing.images?.[0] || null;
  const variantPrefix = config.layout?.listingImage?.variantPrefix || 'listing-card';
  const variants = image
    ? Object.keys(image.attributes?.variants || {}).filter(k => k.startsWith(variantPrefix))
    : [];
  const tints = [css.tintBlue, css.tintRed, css.tintYellow, css.tintPurple];

  return (
    <div className={css.tile} {...familyModeMark}>
      <NamedLink
        className={css.tileLink}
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
              sizes={TILE_IMAGE_SIZES}
              loading="lazy"
            />
          ) : null}
        </span>
        {ageText ? <span className={css.ageTag}>{ageText}</span> : null}
        <span className={css.band}>
          <span className={css.tileTitle}>{title}</span>
          {priceMessage ? (
            <span className={css.tilePrice} title={priceTooltip}>
              {priceMessage}
            </span>
          ) : null}
        </span>
      </NamedLink>
      <FavoriteButton className={css.heart} listingId={id} listingTitle={title} onDark />
    </div>
  );
};

const SellTile = ({ link }) => (
  <Link className={css.sellTile} to={link}>
    <span className={css.sellTitle}>
      <FormattedMessage id="HeroDrop.homeSections.freshDrops.sellTitle" />
    </span>
    <span className={css.sellText}>
      <FormattedMessage id="HeroDrop.homeSections.freshDrops.sellText" />
    </span>
    <span className={css.sellButton} aria-hidden="true">
      <FormattedMessage id="HeroDrop.homeSections.freshDrops.sellButton" />
    </span>
  </Link>
);

/**
 * CapeSwap Fresh Drops: the newest listings as big photo tiles in a row that scrolls sideways.
 * Four tiles across on a computer, two on a tablet, and on a phone one with the next peeking in.
 *
 * Each tile: the listing's photo, "Listed 2h ago" at the top left, a dark see-through band at
 * the bottom with the title and the price, and the heart at the bottom right.
 *
 * The listings are loaded with the page (LandingPage.duck.js), also on the server, so the tiles
 * are in the page as it arrives. With fewer than four listings, a "Got something to sell?"
 * tile is added. The settings are in config/configHomeSections.js.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.sectionId the section's id
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const SectionFreshDrops = props => {
  const { sectionId = 'fresh-drops', className } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const formatEstimate = useEstimateFormatter(intl);
  const settings = configHomeSections.freshDrops || {};

  const landing = useSelector(state => state.LandingPage) || {};
  const ids = landing.freshDropIds || NO_IDS;
  const getListings = useMemo(makeGetListingsByIdSelector, []);
  const allListings = useSelector(state => getListings(state, ids));
  // CapeSwap Family Mode (10): while it is on, mature listings are left out
  const familyMode = useFamilyMode();
  const listings = useMemo(() => withoutFamilyHidden(allListings, familyMode), [
    allListings,
    familyMode,
  ]);
  const moment = useAgeMoment(landing.freshDropsAt);

  const sellLink = isSiteLink(settings.sellLink) ? settings.sellLink : '/l/new';
  const seeAllLink = isSiteLink(settings.seeAllLink) ? settings.seeAllLink : '/s?sort=createdAt';
  const showSellTile = landing.freshDropsFetched && listings.length < MIN_TILES;
  const itemCount = listings.length + (showSellTile ? 1 : 0);
  const carousel = useCarousel(itemCount);

  // Nothing to show: the listings failed to load, or are still on their way
  if (configHomeSections.sections?.freshDrops === false || itemCount === 0) {
    return null;
  }

  const titleId = `${sectionId}-title`;
  const trackId = `${sectionId}-row`;
  const title = intl.formatMessage({ id: 'HeroDrop.homeSections.freshDrops.title' });

  return (
    <section
      id={sectionId}
      className={classNames(homeSectionCss.section, className)}
      aria-labelledby={titleId}
    >
      <div className={homeSectionCss.content}>
        <HomeHeading
          titleId={titleId}
          title={title}
          arrows={<CarouselArrows carousel={carousel} label={title} controlsId={trackId} />}
        />
        <ul
          id={trackId}
          ref={carousel.trackRef}
          className={classNames(homeSectionCss.track, css.track)}
          role="list"
        >
          {listings.map(listing => (
            <li key={listing.id.uuid} className={homeSectionCss.item}>
              <FreshDropTile
                listing={listing}
                moment={moment}
                intl={intl}
                config={config}
                formatEstimate={formatEstimate}
              />
            </li>
          ))}
          {showSellTile ? (
            <li className={homeSectionCss.item}>
              <SellTile link={sellLink} />
            </li>
          ) : null}
        </ul>
        <SeeAllButton
          to={seeAllLink}
          ariaLabel={intl.formatMessage({ id: 'HeroDrop.homeSections.freshDrops.seeAllLabel' })}
        >
          <FormattedMessage id="HeroDrop.homeSections.seeAll" />
        </SeeAllButton>
      </div>
    </section>
  );
};

export default SectionFreshDrops;
