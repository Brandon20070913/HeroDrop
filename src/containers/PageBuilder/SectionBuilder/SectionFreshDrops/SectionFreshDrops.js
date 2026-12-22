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
import { SELL_FORM_PATH, isSellFormPath } from '../../../../util/capeswapSellLink';
import { altTextFor } from '../../../../util/capeswapAltTextCore';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { useSoldItems, useSoldOffered } from '../../../../util/capeswapPriceCheck';
import { useFirstsPrice } from '../../../../components/CapeSwapFirsts/firstsPrice';
import configHomeSections from '../../../../config/configHomeSections';
import { FavoriteButton, NamedLink, ResponsiveImage, SellLink } from '../../../../components';
import { getListingCardTranslations } from '../../../../components/ListingCard/ListingCard.helpers';

import {
  CarouselArrows,
  HomeHeading,
  SeeAllButton,
  homeSectionCss,
  useCarousel,
} from '../HomeSectionParts/HomeSectionParts';
import {
  PICKS_FROM_HEARTS,
  PICKS_FROM_HEROES,
  PICKS_FROM_VIEWED,
} from '../SectionPickedForYou/pickedForYou';
import usePickedForYou from '../SectionPickedForYou/usePickedForYou';
import css from './SectionFreshDrops.module.css';

const { Money } = sdkTypes;

// With fewer listings than this, the row is filled up: recently sold items marked SOLD, and
// when still short, one "Be the first to list one" card (pre-launch fix 2, round 2 fix 3)
const MIN_TILES = 4;
const NO_IDS = [];
// The two tabs: the newest listings, and the ones picked for this visitor
const TAB_FRESH = 'fresh';
const TAB_PICKED = 'picked';
const TABS = [TAB_FRESH, TAB_PICKED];
// Only picks that come from this visitor's own hearts or views get a tab of their own. The
// "trending" picks for a new visitor are new listings too, so they would repeat Fresh Drops.
// CapeSwap Pick your heroes (22 features, 24): picks from a member's heroes are their own too
const OWN_PICKS = [PICKS_FROM_HEARTS, PICKS_FROM_VIEWED, PICKS_FROM_HEROES];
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
        {/* Without a photo the listing still shows, on the "No image" tile (round 2, fix 3).
            ResponsiveImage draws that tile when it gets no photo. */}
        <span className={classNames(css.photo, tints[getPlaceholderTintIndex(id)])}>
          <ResponsiveImage
            rootClassName={variants.length > 0 ? css.image : css.noPhoto}
            alt={image ? altTextFor(listing, image) : title}
            image={variants.length > 0 ? image : null}
            variants={variants}
            sizes={TILE_IMAGE_SIZES}
            loading="lazy"
          />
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

/**
 * CapeSwap pre-launch fix 2: a recently sold item in a spot that would be empty. It looks like
 * a Fresh Drops tile with a dark "Sold" sticker where the age is, and "Sold for $55" where the
 * price is. It is not for sale, so it is not a link and has no heart. Without a photo, or when
 * the photo doesn't load, the "No image" tile shows (round 2, fix 3).
 */
const SoldTile = ({ item, intl }) => {
  const { title, amount, photoUrl } = item;
  const priceText = useFirstsPrice(intl);
  // The photo that didn't load, kept by its address
  const [brokenUrl, setBrokenUrl] = useState(null);
  const hasPhoto = !!photoUrl && brokenUrl !== photoUrl;
  const tints = [css.tintBlue, css.tintRed, css.tintYellow, css.tintPurple];
  return (
    <div className={classNames(css.tile, css.soldTile)} data-testid="fresh-drops-sold-tile">
      <span className={classNames(css.photo, tints[getPlaceholderTintIndex(title || '')])}>
        {hasPhoto ? (
          <img
            className={css.image}
            src={photoUrl}
            alt={title || ''}
            loading="lazy"
            decoding="async"
            onError={() => setBrokenUrl(photoUrl)}
          />
        ) : (
          <ResponsiveImage
            rootClassName={css.noPhoto}
            alt={title || ''}
            image={null}
            variants={[]}
          />
        )}
      </span>
      <span className={css.soldTag}>
        <FormattedMessage id="HeroDrop.priceCheck.sold.tag" />
      </span>
      <span className={classNames(css.band, css.soldBand)}>
        <span className={css.tileTitle}>{title}</span>
        <span className={css.tilePrice}>
          <FormattedMessage
            id="HeroDrop.priceCheck.sold.cardPrice"
            values={{ price: priceText(new Money(amount, 'USD')) }}
          />
        </span>
      </span>
    </div>
  );
};

// CapeSwap (fix #3): a short row gets this card. Since pre-launch fix 2 there is at most one.
// Since round 2, fix 3 the empty spots go to recently sold items first; the card only shows
// when the row is still short after them.
// The sell form's address follows the site's sell link rule (util/capeswapSellLink.js); any other
// page typed in configHomeSections.js opens as it is.
const SellTile = ({ link }) => {
  const TileLink = isSellFormPath(link) ? SellLink : Link;
  return (
    <TileLink className={css.sellTile} to={link}>
      <span className={css.sellTitle}>
        <FormattedMessage id="HeroDrop.homeSections.freshDrops.sellTitle" />
      </span>
      <span className={css.sellText}>
        <FormattedMessage id="HeroDrop.homeSections.freshDrops.sellText" />
      </span>
      <span className={css.sellButton} aria-hidden="true">
        <FormattedMessage id="HeroDrop.homeSections.freshDrops.sellButton" />
      </span>
    </TileLink>
  );
};

/**
 * CapeSwap Fresh Drops: the newest listings as big photo tiles in a row that scrolls sideways.
 * Four tiles across on a computer, two on a tablet, and on a phone one with the next peeking in.
 *
 * Since the "50 fixes" job (#2) this is also where Picked For You lives: a visitor who hearted
 * or looked at listings gets two tabs over the row, "Fresh drops" and "Picked for you", with a
 * line that says why. The picks are found once the page runs in the browser (pickedForYou.js);
 * the tab shows only with enough picks (configHomeSections.js, pickedForYou.minimum).
 *
 * Each tile: the listing's photo, "Listed 2h ago" at the top left, a dark see-through band at
 * the bottom with the title and the price, and the heart at the bottom right.
 *
 * The listings are loaded with the page (LandingPage.duck.js), also on the server and again on
 * every visit, so the tiles are in the page as it arrives. Every live listing shows, newest
 * first, also one without a photo (the pastel dotted tile, as on the search page). With fewer
 * than four listings the row is filled up (fix #3, pre-launch fix 2, round 2 fix 3): after the
 * listings come recently sold items marked SOLD, and only when the row is still short ONE "Be
 * the first to list one" card that opens the sell flow, never more. A listing on the row is
 * never also a sold item, and no sold listing shows twice. The sold items are asked from this
 * site's server once the page runs in the browser (only while Price Check is on, and never in
 * Family Mode); gray tiles hold the empty spots until they arrive. With fewer sold items than
 * spots the row is shorter. The settings are in config/configHomeSections.js.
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

  // Picked For You, as a second tab
  const pickedSettings = configHomeSections.pickedForYou || {};
  const pickedIsOn = configHomeSections.sections?.pickedForYou !== false;
  const picked = usePickedForYou({ enabled: pickedIsOn });
  const hasPicks =
    pickedIsOn &&
    !picked.isLoading &&
    OWN_PICKS.includes(picked.picks?.kind) &&
    picked.listings.length >= (pickedSettings.minimum || 4);
  const [tab, setTab] = useState(TAB_FRESH);
  const showing = hasPicks && tab === TAB_PICKED ? TAB_PICKED : TAB_FRESH;

  const sellLink = isSiteLink(settings.sellLink) ? settings.sellLink : SELL_FORM_PATH;
  const seeAllLink = isSiteLink(settings.seeAllLink) ? settings.seeAllLink : '/s?sort=createdAt';
  // A short row (round 2, fix 3): recently sold items in the empty spots, and one "Be the
  // first to list one" card only when the row is still short after them. Every listing for
  // sale is on the row then, so their sales are left out: a live listing is never also SOLD.
  const emptySpots = landing.freshDropsFetched ? Math.max(0, MIN_TILES - listings.length) : 0;
  const soldOffered = useSoldOffered();
  const asksSold = soldOffered && emptySpots > 0;
  const liveIds = listings.map(l => l.id.uuid).join(',');
  const sold = useSoldItems(
    asksSold ? { limit: `${emptySpots}`, skipListings: liveIds, onePerListing: '1' } : null
  );
  const soldItems = asksSold && !sold.failed ? (sold.items || []).slice(0, emptySpots) : [];
  // Until the sold items arrive, gray tiles hold the empty spots
  const soldWaiting = asksSold && sold.loading && soldItems.length === 0 ? emptySpots : 0;
  const sellTiles =
    emptySpots > 0 && soldWaiting === 0 && listings.length + soldItems.length < MIN_TILES ? 1 : 0;

  const freshCount = listings.length + emptySpots;
  const rowListings = showing === TAB_PICKED ? picked.listings : listings;
  const rowSellTiles = showing === TAB_FRESH ? sellTiles : 0;
  const rowSoldItems = showing === TAB_FRESH ? soldItems : [];
  const rowSoldWaiting = showing === TAB_FRESH ? soldWaiting : 0;
  const carousel = useCarousel(
    `${showing}-${rowListings.length + rowSellTiles + rowSoldItems.length + rowSoldWaiting}`
  );

  // Nothing to show: the listings failed to load, or are still on their way
  if (configHomeSections.sections?.freshDrops === false || freshCount === 0) {
    return null;
  }

  const titleId = `${sectionId}-title`;
  const trackId = `${sectionId}-row`;
  const panelId = `${sectionId}-panel`;
  const tabId = t => `${sectionId}-tab-${t}`;
  const title = intl.formatMessage({ id: 'HeroDrop.homeSections.freshDrops.title' });

  // Left and right arrows (and Home and End) move between the tabs, as in every tab list
  const handleTabKey = event => {
    const at = TABS.indexOf(showing);
    const next =
      event.key === 'ArrowRight'
        ? TABS[(at + 1) % TABS.length]
        : event.key === 'ArrowLeft'
        ? TABS[(at - 1 + TABS.length) % TABS.length]
        : event.key === 'Home'
        ? TABS[0]
        : event.key === 'End'
        ? TABS[TABS.length - 1]
        : null;
    if (next) {
      event.preventDefault();
      setTab(next);
      document.getElementById(tabId(next))?.focus();
    }
  };

  const tabs = hasPicks ? (
    <div className={css.tabs} role="tablist" aria-label={title}>
      {TABS.map(t => (
        <button
          key={t}
          id={tabId(t)}
          type="button"
          role="tab"
          aria-selected={showing === t}
          aria-controls={panelId}
          tabIndex={showing === t ? 0 : -1}
          className={classNames(css.tab, { [css.tabActive]: showing === t })}
          onClick={() => setTab(t)}
          onKeyDown={handleTabKey}
        >
          <FormattedMessage
            id={
              t === TAB_PICKED
                ? 'HeroDrop.homeSections.pickedForYou.title'
                : 'HeroDrop.homeSections.freshDrops.tab'
            }
          />
        </button>
      ))}
    </div>
  ) : null;

  const pickedReason =
    showing !== TAB_PICKED ? null : picked.picks.kind === PICKS_FROM_HEARTS ? (
      <FormattedMessage
        id="HeroDrop.homeSections.pickedForYou.because"
        values={{ title: picked.picks.title }}
      />
    ) : picked.picks.kind === PICKS_FROM_HEROES ? (
      <FormattedMessage id="HeroDrop.homeSections.pickedForYou.heroes" />
    ) : (
      <FormattedMessage id="HeroDrop.homeSections.pickedForYou.viewed" />
    );

  const seeAll =
    showing === TAB_PICKED
      ? {
          to: isSiteLink(pickedSettings.seeAllLink) ? pickedSettings.seeAllLink : seeAllLink,
          label: 'HeroDrop.homeSections.pickedForYou.seeAllLabel',
        }
      : { to: seeAllLink, label: 'HeroDrop.homeSections.freshDrops.seeAllLabel' };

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
        {tabs}
        <div
          id={panelId}
          {...(hasPicks ? { role: 'tabpanel', 'aria-labelledby': tabId(showing) } : {})}
        >
          {pickedReason ? <p className={css.reason}>{pickedReason}</p> : null}
          <ul
            id={trackId}
            ref={carousel.trackRef}
            className={classNames(homeSectionCss.track, css.track)}
            role="list"
          >
            {rowListings.map(listing => (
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
            {rowSoldItems.map((item, i) => (
              <li
                key={`sold-${i}-${item.title}`}
                className={classNames(homeSectionCss.item, css.soldItem)}
              >
                <SoldTile item={item} intl={intl} />
              </li>
            ))}
            {Array.from({ length: rowSoldWaiting }, (_, i) => (
              <li
                key={`sold-waiting-${i}`}
                className={classNames(homeSectionCss.item, css.soldItem)}
                aria-hidden="true"
                data-testid="fresh-drops-sold-waiting"
              >
                <div className={classNames(css.tile, css.soldWaiting)} />
              </li>
            ))}
            {rowSellTiles > 0 ? (
              <li key="sell" className={homeSectionCss.item}>
                <SellTile link={sellLink} />
              </li>
            ) : null}
          </ul>
        </div>
        <SeeAllButton to={seeAll.to} ariaLabel={intl.formatMessage({ id: seeAll.label })}>
          <FormattedMessage id="HeroDrop.homeSections.seeAll" />
        </SeeAllButton>
      </div>
    </section>
  );
};

export default SectionFreshDrops;
