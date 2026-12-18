import React from 'react';
import { Link } from 'react-router-dom';
import classNames from 'classnames';

import { FormattedMessage } from '../../../util/reactIntl';
import { useSoldItems, useSoldOffered } from '../../../util/capeswapPriceCheck';
import { soldFiltersOf, withSold } from './soldParam';
import { soldAddressOf } from './soldView';
import SoldCard from './SoldCard';

import css from './SoldResults.module.css';

// At most this many sold items show under an empty search
export const MAX_SOLD_MATCHES = 4;

/**
 * CapeSwap pre-launch fix 2: under the "couldn't find" message of a search that found nothing
 * for sale, the newest items that sold and fit the same search: "Recently sold on CapeSwap",
 * one line that says they are not for sale, up to 4 sold cards, and "See all sold items" when
 * there are more (it opens the "Sold" switch for the same search).
 *
 * The sold items follow the search's own category, universe, condition and words, like the
 * "Sold" switch does. They are asked from this site's server once the page runs in the browser.
 * Nothing shows while they load, when none fit, or when they can't be read: the message above
 * already says that nothing was found, and this is only extra. So nothing above it ever moves.
 *
 * Shown only while Price Check is on, and never while the visitor has Family Mode on
 * (useSoldOffered says why).
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.show the search has loaded and found nothing for sale
 * @param {string?} props.className
 * @param {Object} props.location
 * @param {Array} props.routeConfiguration
 * @param {Object} props.config the marketplace's settings (photo shape, the grades' names)
 * @returns {JSX.Element|null}
 */
const SoldMatches = props => {
  const { show, className, location, routeConfiguration, config } = props;
  const offered = useSoldOffered();
  const filters = soldFiltersOf(location?.search);
  const asks = !!show && offered;
  const { loading, failed, items, total } = useSoldItems(
    asks ? { ...filters, page: '', limit: `${MAX_SOLD_MATCHES}` } : null
  );
  const shown = asks && !loading && !failed ? (items || []).slice(0, MAX_SOLD_MATCHES) : [];
  if (shown.length === 0) {
    return null;
  }

  // Did the search have anything the sold items follow? Then the line says what they match.
  const followsSearch = ['category', 'universe', 'condition', 'keywords'].some(
    name => filters[name] !== ''
  );
  const { aspectWidth = 1, aspectHeight = 1 } = config?.layout?.listingImage || {};
  const listingFields = config?.listing?.listingFields;
  const hasMore = total > shown.length;

  return (
    <section
      className={classNames(css.matches, className)}
      aria-labelledby="capeswap-sold-matches-title"
      data-testid="capeswap-sold-matches"
    >
      <div className={css.head}>
        <h2 id="capeswap-sold-matches-title" className={css.heading}>
          <FormattedMessage id="HeroDrop.soldFill.search.title" />
        </h2>
        {hasMore ? (
          <Link
            className={css.back}
            to={soldAddressOf(routeConfiguration, location, withSold(location.search, true))}
          >
            <FormattedMessage id="HeroDrop.soldFill.search.seeAll" values={{ total }} />
          </Link>
        ) : null}
      </div>
      <p className={css.matchesNote}>
        <FormattedMessage
          id={
            followsSearch ? 'HeroDrop.soldFill.search.noteMatches' : 'HeroDrop.soldFill.search.note'
          }
        />
      </p>
      <ul className={css.cards}>
        {shown.map((item, i) => (
          <li key={`${item.soldOn}-${i}-${item.title}`} className={css.item}>
            <SoldCard
              item={item}
              listingFields={listingFields}
              aspectWidth={aspectWidth}
              aspectHeight={aspectHeight}
            />
          </li>
        ))}
      </ul>
    </section>
  );
};

export default SoldMatches;
