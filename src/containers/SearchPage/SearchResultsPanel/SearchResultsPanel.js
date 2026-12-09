import React from 'react';
import classNames from 'classnames';

import { propTypes } from '../../../util/types';
import { ListingCard, PaginationLinks } from '../../../components';
import { useAiFeatures } from '../../../util/capeswapAi';
import { ITEM_NUMBER_FIELD, isExactMatch } from '../../../util/capeswapExactItemCore';

import css from './SearchResultsPanel.module.css';

// CapeSwap (fix #12): how many search results get their photo right away (about one row)
const EAGER_CARD_IMAGES = 4;

/**
 * SearchResultsPanel component
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that extends the default class for the root element
 * @param {Array<propTypes.listing>} props.listings - The listings
 * @param {propTypes.pagination} props.pagination - The pagination
 * @param {Object} props.search - The search
 * @param {Function} props.setActiveListing - The function to handle the active listing
 * @param {boolean} [props.isMapVariant] - Whether the map variant is enabled
 * @param {string} [props.exactItemNumber] - CapeSwap Exactly this item: the searched item number
 * @returns {JSX.Element}
 */
const SearchResultsPanel = props => {
  const {
    className,
    rootClassName,
    listings = [],
    pagination,
    search,
    setActiveListing,
    isMapVariant = true,
    listingTypeParam,
    intl,
    exactItemNumber,
  } = props;
  // CapeSwap Exactly this item: the "Exact match" sticker, while the feature is on
  const features = useAiFeatures();
  const exactNumber = features.exactItem ? exactItemNumber : null;
  const classes = classNames(rootClassName || css.root, className);
  const pageName = listingTypeParam ? 'SearchPageWithListingType' : 'SearchPage';

  const paginationLinks =
    pagination && pagination.totalPages > 1 ? (
      <PaginationLinks
        className={css.pagination}
        pageName={pageName}
        pagePathParams={{ listingType: listingTypeParam }}
        pageSearchParams={search}
        pagination={pagination}
        aria-label={intl.formatMessage({ id: 'SearchResultsPanel.screenreader.pagination' })}
      />
    ) : null;

  const cardRenderSizes = isMapVariant => {
    if (isMapVariant) {
      // Panel width relative to the viewport
      const panelMediumWidth = 50;
      const panelLargeWidth = 62.5;
      return [
        '(max-width: 767px) 100vw',
        `(max-width: 1023px) ${panelMediumWidth}vw`,
        `(max-width: 1920px) ${panelLargeWidth / 2}vw`,
        `${panelLargeWidth / 3}vw`,
      ].join(', ');
    } else {
      // HeroDrop: the grid fits as many cards as it can, none narrower than 190px.
      // One card across on a narrow phone, and about 220px wide in the full page column.
      return [
        '(max-width: 437px) 100vw',
        '(max-width: 767px) 50vw',
        '(max-width: 1023px) 33vw',
        '250px',
      ].join(', ');
    }
  };

  return (
    <div className={classes}>
      <ul className={isMapVariant ? css.listingCardsMapVariant : css.listingCards}>
        {listings.map((l, i) => (
          <li key={l.id.uuid} className={css.resultItem}>
            <ListingCard
              className={css.listingCard}
              listing={l}
              renderSizes={cardRenderSizes(isMapVariant)}
              // CapeSwap (fix #12): the first row's photos are in the page from the start, so
              // they show without waiting for the page's code. The rest load as they come near.
              lazyLoadImage={i >= EAGER_CARD_IMAGES}
              setActiveListing={setActiveListing}
              isExactMatch={
                !!exactNumber &&
                isExactMatch(l.attributes?.publicData?.[ITEM_NUMBER_FIELD], exactNumber)
              }
            />
          </li>
        ))}
        {props.children}
      </ul>
      {paginationLinks}
    </div>
  );
};

export default SearchResultsPanel;
