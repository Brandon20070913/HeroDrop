import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

// Import configs and util modules
import { useConfiguration } from '../../../../context/configurationContext';
import { lazyLoadWithDimensions } from '../../../../util/uiHelpers';
import { FormattedMessage } from '../../../../util/reactIntl';
import { pickFieldOptions } from '../../PageBuilder.helpers';

// Import shared components
import { Link } from 'react-router-dom';
import { useRouteConfiguration } from '../../../../context/routeConfigurationContext';
import { pathByRouteName } from '../../../../util/routes';
import { ListingCard, IconSpinner, ErrorMessage } from '../../../../components';
import { useFamilyMode, withoutFamilyHidden } from '../../../../util/capeswapFamilyMode';
import { featuredListingsNeedFetch } from '../../../../ducks/featuredListings.duck';

import SectionContainer from '../SectionContainer';
import SectionHeader from '../SectionHeader';

import css from './SectionListings.module.css';
import { forwardSign } from '../../../../util/capeswapDirection';

const KEY_ARROW_LEFT = 'ArrowLeft';
const KEY_ARROW_RIGHT = 'ArrowRight';

// HeroDrop: a shelf shows its cards six across at desktop width, whatever "number of columns"
// the section has in Console. These numbers mirror SectionListings.module.css.
const CARDS_ACROSS = 6;
const CARD_GAP = 16;
const CARD_MIN_WIDTH = 170;
// On a narrow phone a card is 42% of the row, so two cards fit and a third one peeks in
const CARD_NARROW_SHARE = 0.42;
// Room around the row of cards, so a card's focus ring and its tilted NEW tag are not cut off
const ROW_PADDING = 8;
// The page column at desktop width. Used for a first guess before the row has been measured.
const DEFAULT_ROW_WIDTH = 1240;
const RESPONSIVE_IMAGE_SIZES = '(max-width: 767px) 45vw, (max-width: 1239px) 180px, 200px';
// CapeSwap (fix #3): a shelf with fewer listings than this fills the rest with
// "Be the first to list one" cards
const MIN_CARDS = 4;

// One "Be the first to list one" card. Only the first of a shelf is read out and reached with
// Tab; the others repeat it for the eye.
const FirstToListCard = ({ isCopy = false }) => {
  const routeConfiguration = useRouteConfiguration();
  return (
    <Link
      to={pathByRouteName('NewListingPage', routeConfiguration)}
      className={css.firstToList}
      {...(isCopy ? { 'aria-hidden': true, tabIndex: -1 } : {})}
    >
      <span className={css.firstToListTitle}>
        <FormattedMessage id="HeroDrop.emptyStates.firstToList" />
      </span>
      <span className={css.firstToListText}>
        <FormattedMessage id="HeroDrop.emptyStates.firstToListText" />
      </span>
      <span className={css.firstToListButton} aria-hidden="true">
        <FormattedMessage id="HeroDrop.emptyStates.startSelling" />
      </span>
    </Link>
  );
};

const parseAspectRatio = aspectRatio => {
  const [width, height] = aspectRatio.split('/').map(Number);
  return width / height;
};

// How wide one card is when the row is this wide
const getCardWidth = rowWidth => {
  const sixAcross = (rowWidth - (CARDS_ACROSS - 1) * CARD_GAP) / CARDS_ACROSS;
  return Math.max(Math.min(CARD_MIN_WIDTH, CARD_NARROW_SHARE * rowWidth), sixAcross);
};

// How many whole cards show at once when the row is this wide
const getCardsInView = rowWidth => {
  const step = getCardWidth(rowWidth) + CARD_GAP;
  return Math.max(1, Math.floor((rowWidth + CARD_GAP + 0.5) / step));
};

// A first guess of how tall the shelf is. It is used while the listings load, so the page
// below does not jump much when they arrive. After that the real height of the row is used.
const estimateCarouselHeight = (config, rowWidth, error) => {
  const errorMessageHeight = 250;
  if (error) {
    return errorMessageHeight;
  }

  // HeroDrop card (ListingCard.module.css): 10px under the photo, then the title (up to two
  // 18px lines), the "Universe · Condition" line (15px), the price (21px), the shipping (18px,
  // user friction #24) and the seller (18px), with 3px between them.
  const cardInfoHeight = 10 + 2 * 18 + 3 + 15 + 3 + 21 + 3 + 18 + 3 + 18;
  const parsedAspectRatio = parseAspectRatio(config.layout.listingImage.aspectRatio);
  const cardImageHeight = getCardWidth(rowWidth || DEFAULT_ROW_WIDTH) / parsedAspectRatio;

  return Math.ceil(cardImageHeight + cardInfoHeight + 2 * ROW_PADDING);
};

const ListingCarouselComponent = props => {
  const {
    listings,
    sliderRef,
    darkMode,
    onFetchFeaturedListings,
    fetched,
    fetchedAt,
    inProgress,
    parentPage,
    sectionId,
    config,
    error,
    allSections,
    isInsideContainer,
    onHeightChange,
  } = props;

  const listingImageConfig = config.layout.listingImage;
  const hasListings = listings.length > 0;

  // Tell the section how tall the row of cards really is, also when it changes
  // (a title that wraps onto a second line, a narrower window).
  useEffect(() => {
    const slider = sliderRef?.current;
    if (!hasListings || !slider || !onHeightChange) {
      return;
    }
    onHeightChange(slider.offsetHeight);
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const resizeObserver = new ResizeObserver(() => onHeightChange(slider.offsetHeight));
    resizeObserver.observe(slider);
    return () => resizeObserver.disconnect();
  }, [hasListings, listings.length]);

  // CapeSwap round 2, fix 3: also when the listings were loaded more than a minute ago (the
  // shelf shown again later in the same visit), so a new listing shows within about a minute
  useEffect(() => {
    if (featuredListingsNeedFetch({ fetched, fetchedAt, inProgress, error })) {
      onFetchFeaturedListings(sectionId, parentPage, listingImageConfig, allSections);
    }
  }, []);

  // While a shelf that has listings asks again, its cards stay
  if (inProgress == true && !hasListings) {
    return <IconSpinner className={css.centeredContent} />;
  }

  if (error) {
    return (
      <div className={css.centeredMessageContainer} role="alert">
        <h4 className={css.genericErrorTitle}>
          <FormattedMessage id="SectionListings.genericErrorTitle" />
        </h4>
        <ErrorMessage error={error} />
      </div>
    );
  }

  // HeroDrop: a shelf without listings is not shown at all (see SectionListings below)
  if (!hasListings) {
    return null;
  }

  const emptySpots = Math.max(0, MIN_CARDS - listings.length);
  return (
    <ul className={css.carousel} ref={sliderRef} role="list">
      {listings.map(listing => (
        <li key={listing.id.uuid} className={css.listItem}>
          <ListingCard
            className={css.card}
            listing={listing}
            darkMode={darkMode}
            renderSizes={RESPONSIVE_IMAGE_SIZES}
            lazyLoadImage={!isInsideContainer}
          />
        </li>
      ))}
      {Array.from({ length: emptySpots }, (_, i) =>
        i === 0 ? (
          <li key="first-to-list" className={css.listItem}>
            <FirstToListCard />
          </li>
        ) : (
          // Copies: hidden from screen readers, and the link can't be reached with Tab
          <li key={`first-to-list-${i}`} className={css.listItem} aria-hidden="true">
            <FirstToListCard isCopy />
          </li>
        )
      )}
    </ul>
  );
};

const LazyListingCarouselComponent = lazyLoadWithDimensions(ListingCarouselComponent);

/**
 * Main component for rendering a listings section with carousel functionality
 *
 * HeroDrop: a shelf of listing cards. The heading row has the section title and description
 * as one two-tone line, and the section button as a blue "See all ›" link at the right.
 * The cards are six across at desktop width, in one row that scrolls sideways.
 * (The "number of columns" picked in Console is not used here.)
 * A shelf that has no listings is not shown at all. A shelf with 1 to 3 fills the rest of the
 * first four places with "Be the first to list one" cards that open the sell flow (fix #3).
 *
 * @param {Object} props - Component properties
 * @param {string} props.sectionId - Unique identifier for this section
 * @param {Object} props.appearance - Styling configuration including text color
 * @param {Object} props.title - Title field data
 * @param {Object} props.description - Description field data
 * @param {Object} props.callToAction - CTA button field data
 * @returns {JSX.Element} Complete listings section with header and carousel
 */
const SectionListings = props => {
  const config = useConfiguration();
  const {
    sectionId,
    className,
    rootClassName,
    defaultClasses,
    appearance,
    title,
    description,
    callToAction,
    options,
    allSections,
    isInsideContainer,
  } = props;

  const { featuredListings } = options;
  const {
    onFetchFeaturedListings,
    getListingEntitiesById,
    parentPage,
    featuredListingData,
  } = featuredListings;

  const listingIds = featuredListingData?.[sectionId]?.listingIds;
  // CapeSwap Family Mode (10): while it is on, mature listings are left out
  const familyMode = useFamilyMode();
  const listingEntities = withoutFamilyHidden(
    listingIds ? getListingEntitiesById(listingIds) : [],
    familyMode
  );

  const fetched = featuredListingData?.[sectionId]?.fetched || false;
  const fetchedAt = featuredListingData?.[sectionId]?.fetchedAt;
  const inProgress = featuredListingData?.[sectionId]?.inProgress;

  // CapeSwap round 2, fix 3: when asking again fails, a shelf that has listings keeps them
  const fetchError = featuredListingData?.[sectionId]?.error;

  const numberOfListings = listingEntities?.length || 0;
  const error = numberOfListings > 0 ? null : fetchError;

  // The width of the row of cards (the page column), once it is on the page
  const [rowWidth, setRowWidth] = useState(null);
  // The real height of the row of cards, once they are on the page
  const [measuredHeight, setMeasuredHeight] = useState(null);

  const containerRef = React.useRef(null);
  const sliderRef = React.useRef(null);

  // HeroDrop: a shelf that has loaded and has no listings is left out of the page (see below)
  const noListingsFound = fetched && !error && listingEntities.length === 0;

  useEffect(() => {
    // we use resizeObserver to accomodate for an edge case when this section is rendered within a modal
    if (containerRef.current && typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(entries => {
        // The container is wider than the row by the room it leaves around the cards
        setRowWidth(Math.max(0, entries[0].contentRect.width - 2 * ROW_PADDING));
      });
      resizeObserver.observe(containerRef.current);

      return () => {
        resizeObserver.disconnect();
      };
    }
    // Runs again when the shelf comes back onto the page, so the new row is measured too
  }, [noListingsFound]);

  // One press of an arrow moves the row by the cards that fit in it (six at desktop width)
  const getSlideWidth = slider => {
    const width = slider.clientWidth - 2 * ROW_PADDING;
    return getCardsInView(width) * (getCardWidth(width) + CARD_GAP);
  };

  const onSlideLeft = e => {
    const slider = sliderRef.current;
    if (!slider) return;
    // New 12 (7): back is to the right on a right-to-left page (the ‹ › flip by themselves)
    slider.scrollLeft = slider.scrollLeft - forwardSign(slider) * getSlideWidth(slider);
    // Fix for Safari
    e.target.focus();
  };

  const onSlideRight = e => {
    const slider = sliderRef.current;
    if (!slider) return;
    slider.scrollLeft = slider.scrollLeft + forwardSign(slider) * getSlideWidth(slider);
    // Fix for Safari
    e.target.focus();
  };

  const onKeyDown = e => {
    // New 12 (7): the arrow keys move the row the way they point, on right-to-left pages too
    const isLeftToRight = forwardSign(e.target) > 0;
    if (e.key === KEY_ARROW_LEFT) {
      // Prevent changing cursor position in input
      e.preventDefault();
      (isLeftToRight ? onSlideLeft : onSlideRight)(e);
    } else if (e.key === KEY_ARROW_RIGHT) {
      // Prevent changing cursor position in input
      e.preventDefault();
      (isLeftToRight ? onSlideRight : onSlideLeft)(e);
    }
  };

  const fieldOptions = pickFieldOptions(options);
  const darkMode = appearance?.textColor === 'white';

  // HeroDrop: a shelf with no listings is left out of the page, heading and all.
  // (It shows while its listings load, since most shelves do have some.)
  if (noListingsFound) {
    return null;
  }

  const hasListings = listingEntities.length > 0;
  const carouselHeight =
    hasListings && measuredHeight && !error
      ? measuredHeight
      : estimateCarouselHeight(config, rowWidth, error);

  // How many cards fit in the row. With more listings than that, the arrows show.
  const cardsInView = rowWidth ? getCardsInView(rowWidth) : CARDS_ACROSS;

  return (
    <SectionContainer
      id={sectionId}
      className={className}
      rootClassName={rootClassName}
      appearance={appearance}
      options={fieldOptions}
      isInsideContainer={isInsideContainer}
    >
      <SectionHeader
        defaultClasses={defaultClasses}
        title={title}
        description={description}
        callToAction={callToAction}
        ctaClassName={defaultClasses.seeAllLink}
        options={fieldOptions}
      />

      <div className={css.carouselContainer}>
        <div
          className={classNames(css.carouselArrows, {
            [css.notEnoughListings]: numberOfListings <= cardsInView,
          })}
        >
          <button className={css.carouselArrowPrev} onClick={onSlideLeft} onKeyDown={onKeyDown}>
            ‹
          </button>
          <button className={css.carouselArrowNext} onClick={onSlideRight} onKeyDown={onKeyDown}>
            ›
          </button>
        </div>
        <div className={css.dynamicContainer} style={{ height: carouselHeight }} ref={containerRef}>
          {/* Lazy-loaded carousel component renders when in viewport. We don't use lazy loading if component is rendered within a modal */}
          {isInsideContainer ? (
            <ListingCarouselComponent
              listings={listingEntities}
              sliderRef={sliderRef}
              darkMode={darkMode}
              onFetchFeaturedListings={onFetchFeaturedListings}
              fetched={fetched}
              fetchedAt={fetchedAt}
              inProgress={inProgress}
              parentPage={parentPage}
              sectionId={sectionId}
              error={error}
              config={config}
              allSections={allSections}
              isInsideContainer={isInsideContainer}
              onHeightChange={setMeasuredHeight}
            />
          ) : (
            <LazyListingCarouselComponent
              listings={listingEntities}
              sliderRef={sliderRef}
              darkMode={darkMode}
              onFetchFeaturedListings={onFetchFeaturedListings}
              fetched={fetched}
              fetchedAt={fetchedAt}
              inProgress={inProgress}
              parentPage={parentPage}
              sectionId={sectionId}
              error={error}
              config={config}
              allSections={allSections}
              isInsideContainer={isInsideContainer}
              onHeightChange={setMeasuredHeight}
            />
          )}
        </div>
      </div>
    </SectionContainer>
  );
};
export default SectionListings;
