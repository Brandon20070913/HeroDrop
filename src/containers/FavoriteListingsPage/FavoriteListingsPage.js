import React, { useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { showCreateListingLinkForUser } from '../../util/userHelpers';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { getListingsById } from '../../ducks/marketplaceData.duck';
import { removeFavorites, selectFavoriteIds } from '../../ducks/favorites.duck';

import { LayoutSingleColumn, ListingCard, NamedLink, Page, UserNav } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './FavoriteListingsPage.module.css';

// The same hints the browse page gives the browser for picking a photo size
const CARD_RENDER_SIZES = [
  '(max-width: 437px) 100vw',
  '(max-width: 767px) 50vw',
  '(max-width: 1023px) 33vw',
  '250px',
].join(', ');

// A saved listing whose one item was bought has no stock left
const isSold = listing => listing?.currentStock?.attributes?.quantity === 0;

/**
 * HeroDrop: the Favorites page. Shows the listings the signed-in user saved with the heart, as
 * normal listing cards, newest saved first.
 *
 * - A saved listing that sold stays on the page with a "SOLD" sticker.
 * - A saved listing that was closed or deleted is left off the page. A note says how many are
 *   missing and offers to take them off the list.
 * - A listing whose heart is clicked off stays on the page until the page is opened again, so
 *   a slip of the finger can be undone.
 *
 * @component
 * @returns {JSX.Element} the page
 */
export const FavoriteListingsPage = () => {
  const config = useConfiguration();
  const intl = useIntl();
  const dispatch = useDispatch();

  const scrollingDisabled = useSelector(isScrollingDisabled);
  const currentUser = useSelector(state => state.user.currentUser);
  const favoriteIds = useSelector(selectFavoriteIds);
  const { queryInProgress, queryError, queried, askedIds, listingIds } = useSelector(
    state => state.FavoriteListingsPage
  );
  // The listings with their seller, photo and stock put back together. Done only when the
  // loaded data changes, not on every redraw.
  const entities = useSelector(state => state.marketplaceData.entities);
  const listings = useMemo(() => getListingsById({ marketplaceData: { entities } }, listingIds), [
    entities,
    listingIds,
  ]);

  const loaded = queried && !queryInProgress && !queryError;
  const shownIds = listings.map(l => l.id.uuid);
  // Saved, asked for, and not handed back: closed or deleted since they were saved
  const goneIds = askedIds.filter(id => !shownIds.includes(id) && favoriteIds.includes(id));
  const isEmpty = loaded && listings.length === 0;

  const title = intl.formatMessage({ id: 'HeroDrop.favorites.page.title' });
  const schemaTitle = intl.formatMessage(
    { id: 'HeroDrop.favorites.page.schemaTitle' },
    { marketplaceName: config.marketplaceName }
  );

  return (
    <Page title={schemaTitle} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn
        topbar={
          <>
            <TopbarContainer />
            <UserNav
              currentPage="FavoriteListingsPage"
              showManageListingsLink={showCreateListingLinkForUser(config, currentUser)}
            />
          </>
        }
        footer={<FooterContainer />}
      >
        <div className={css.content}>
          <h1 className={css.title}>{title}</h1>

          {queryInProgress && !queried ? (
            <p className={css.status} role="status">
              <FormattedMessage id="HeroDrop.favorites.page.loading" />
            </p>
          ) : null}

          {queryError ? (
            <p className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.favorites.page.error" />
            </p>
          ) : null}

          {loaded && goneIds.length > 0 ? (
            <div className={css.gone}>
              <p className={css.goneText}>
                <FormattedMessage
                  id="HeroDrop.favorites.page.gone"
                  values={{ count: goneIds.length }}
                />
              </p>
              <button
                type="button"
                className={css.goneButton}
                onClick={() => dispatch(removeFavorites(goneIds))}
              >
                <FormattedMessage
                  id="HeroDrop.favorites.page.goneClear"
                  values={{ count: goneIds.length }}
                />
              </button>
            </div>
          ) : null}

          {isEmpty ? (
            <div className={css.empty}>
              <h2 className={css.emptyTitle}>
                <FormattedMessage id="HeroDrop.favorites.page.empty.title" />
              </h2>
              <p className={css.emptyText}>
                <FormattedMessage id="HeroDrop.favorites.page.empty.text" />
              </p>
              <NamedLink className={css.emptyButton} name="SearchPage">
                <FormattedMessage id="HeroDrop.favorites.page.empty.button" />
              </NamedLink>
            </div>
          ) : null}

          {listings.length > 0 ? (
            <ul className={css.cards}>
              {listings.map(l => (
                <li key={l.id.uuid} className={css.cardItem}>
                  <ListingCard
                    className={css.card}
                    listing={l}
                    renderSizes={CARD_RENDER_SIZES}
                    isSold={isSold(l)}
                    // A saved item stays on this list wherever it ships
                    keepWhenNotShipped
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default FavoriteListingsPage;
