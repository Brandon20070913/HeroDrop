import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { useSoldItems } from '../../../util/capeswapPriceCheck';
import { AspectRatioWrapper } from '../../../components';
import { PillButton } from '../../../components/CapeSwapOneTap/CapeSwapOneTap';
import { soldFiltersOf, withPage, withSold } from './soldParam';
import { soldAddressOf } from './soldView';
import SoldCard from './SoldCard';

import css from './SoldResults.module.css';

// While the first page loads, this many card-shaped boxes hold the grid's place
const LOADING_BOXES = 12;

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): what the search page shows in place of the items
 * for sale while the "Sold" switch is on: "Sold on CapeSwap", how many items sold in the last
 * 12 months, and a grid of sold cards, newest first, with Previous and Next.
 *
 * The sold items follow the search's own category, universe, condition and words, and the
 * address's page number. They are asked from this site's server once the page runs in the
 * browser. A sold card is not a link and has nothing to buy.
 *
 * The grid has the columns and gaps of the items for sale (SearchResultsPanel.module.css), and
 * the line above it keeps its height while it changes from "Loading" to the count, so the page
 * doesn't jump.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {Object} props.location
 * @param {Object} props.history
 * @param {Array} props.routeConfiguration
 * @param {Object} props.config the marketplace's settings (photo shape, the grades' names)
 * @returns {JSX.Element}
 */
const SoldResults = props => {
  const { className, location, history, routeConfiguration, config } = props;
  const intl = useIntl();
  const { loading, failed, items, page, pages, total } = useSoldItems(
    soldFiltersOf(location.search)
  );
  const rootRef = useRef(null);
  const headingRef = useRef(null);
  const moveToTop = useRef(false);

  // After Previous or Next: back to the top of the sold items, and the heading is where a
  // keyboard or a screen reader goes on from. It runs after the site's own "new page address"
  // step, which scrolls to the very top of the page.
  useEffect(() => {
    if (!moveToTop.current) {
      return;
    }
    moveToTop.current = false;
    if (typeof headingRef.current?.focus === 'function') {
      headingRef.current.focus({ preventScroll: true });
    }
    if (typeof rootRef.current?.scrollIntoView === 'function') {
      rootRef.current.scrollIntoView({ block: 'start' });
    }
  }, [location.search]);

  const addressOf = params => soldAddressOf(routeConfiguration, location, params);
  const goToPage = nextPage => {
    moveToTop.current = true;
    history.push(addressOf(withPage(location.search, nextPage)));
  };

  const { aspectWidth = 1, aspectHeight = 1 } = config?.layout?.listingImage || {};
  const listingFields = config?.listing?.listingFields;

  const hasItems = items.length > 0;
  const isFirstLoad = loading && !hasItems;
  const showsCount = !loading && !failed && hasItems;
  const count = <FormattedMessage id="HeroDrop.priceCheck.sold.intro" values={{ total }} />;

  return (
    <section
      ref={rootRef}
      className={classNames(css.root, className)}
      aria-labelledby="capeswap-sold-title"
      data-testid="capeswap-sold-results"
    >
      <div className={css.head}>
        <h2 id="capeswap-sold-title" ref={headingRef} className={css.heading} tabIndex={-1}>
          <FormattedMessage id="HeroDrop.priceCheck.sold.heading" />
        </h2>
        <Link className={css.back} to={addressOf(withSold(location.search, false))}>
          <FormattedMessage id="HeroDrop.priceCheck.sold.back" />
        </Link>
      </div>

      {/* One line that changes: loading, the count, nothing found, or not available. The count
          is also there unseen while another text shows, so the line is already as tall as the
          count needs and the cards below don't move when it arrives. */}
      <div className={css.statusSlot}>
        <p className={css.status} role="status">
          {loading ? (
            <FormattedMessage id="HeroDrop.priceCheck.sold.loading" />
          ) : failed ? (
            <FormattedMessage id="HeroDrop.priceCheck.sold.unavailable" />
          ) : hasItems ? (
            count
          ) : (
            <FormattedMessage id="HeroDrop.priceCheck.sold.empty" />
          )}
        </p>
        {showsCount ? null : (
          <p className={css.statusSpace} aria-hidden="true">
            {count}
          </p>
        )}
      </div>
      <p className={css.note}>
        <FormattedMessage id="HeroDrop.priceCheck.sold.filtersNote" />
      </p>

      {isFirstLoad ? (
        <ul className={css.cards} aria-hidden="true" data-testid="capeswap-sold-loading">
          {Array.from({ length: LOADING_BOXES }, (unused, i) => (
            <li key={i} className={css.item}>
              <div className={css.card}>
                <AspectRatioWrapper
                  className={css.photoBox}
                  width={aspectWidth}
                  height={aspectHeight}
                />
                <div className={classNames(css.info, css.infoWaiting)}>
                  <span className={css.waitingTitle} />
                  <span className={css.waitingPrice} />
                  <span className={css.waitingDate} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : hasItems && !failed ? (
        <ul className={classNames(css.cards, { [css.cardsLoading]: loading })} aria-busy={loading}>
          {items.map((item, i) => (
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
      ) : null}

      {pages > 1 && hasItems && !failed ? (
        <nav
          className={css.pager}
          aria-label={intl.formatMessage({ id: 'SearchResultsPanel.screenreader.pagination' })}
        >
          <PillButton
            variant="secondary"
            disabled={loading || page <= 1}
            onClick={() => goToPage(page - 1)}
          >
            <FormattedMessage id="HeroDrop.priceCheck.sold.previous" />
          </PillButton>
          <p className={css.pageOf}>
            <FormattedMessage id="HeroDrop.priceCheck.sold.pageOf" values={{ page, pages }} />
          </p>
          <PillButton
            variant="secondary"
            disabled={loading || page >= pages}
            onClick={() => goToPage(page + 1)}
          >
            <FormattedMessage id="HeroDrop.priceCheck.sold.next" />
          </PillButton>
        </nav>
      ) : null}
    </section>
  );
};

export default SoldResults;
