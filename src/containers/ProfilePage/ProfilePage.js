import React, { useEffect, useRef, useState } from 'react';
import { compose } from 'redux';
import { connect } from 'react-redux';
import { useHistory } from 'react-router-dom';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { createResourceLocatorString } from '../../util/routes';
import {
  LISTING_PAGE_PARAM_TYPE_DRAFT,
  NO_ACCESS_PAGE_USER_PENDING_APPROVAL,
  NO_ACCESS_PAGE_VIEW_LISTINGS,
  PROFILE_PAGE_PENDING_APPROVAL_VARIANT,
  createSlug,
} from '../../util/urlHelpers';
import {
  isErrorNoViewingPermission,
  isErrorUserPendingApproval,
  isForbiddenError,
  isNotFoundError,
} from '../../util/errors';
import {
  getDetailCustomFieldValue,
  getFieldValue,
  pickCustomFieldProps,
} from '../../util/fieldHelpers';
import { hasPermissionToViewData, isUserAuthorized } from '../../util/userHelpers';
import { formatSellerName, LISTING_FIELD_CONDITION } from '../../util/heroDropListing';
import { BADGE_STYLE_KEY, SELLER_STATUS_KEY, isTrustedSeller } from '../../util/heroDropBadges';
import { HISTORY_KEY, collectionItemSticker, collectionTotal } from '../../util/capeswapCollection';
import {
  TAB_COLLECTION,
  TAB_FOR_SALE,
  TAB_QUERY_PARAM,
  TAB_REVIEWS,
  TAB_WISHLIST,
  profileView,
  showsValuesToVisitors,
  tabFromSearch,
} from '../../util/capeswapProfileView';
import { METADATA_KEYS, sellerRatingOf, successfulSalesOf } from '../../util/capeswapSellerStats';
import { wishlistOf, withWish, withoutWish } from '../../util/capeswapWishlist';

import { isScrollingDisabled, manageDisableScrolling } from '../../ducks/ui.duck';
import { getMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import {
  Page,
  NamedLink,
  ListingCard,
  LayoutSingleColumn,
  NamedRedirect,
  CustomExtendedDataSection,
  Modal,
} from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../../containers/NotFoundPage/NotFoundPage';

import { queryOwnCollection } from './ProfilePage.duck';
import {
  createCollectionItem,
  removeCollectionItem,
  saveBadgeStyle,
  saveValueSnapshot,
  saveWishlist,
  startSaleFromCollectionItem,
  syncShownValues,
  updateCollectionItem,
} from './ProfileCollection.duck';
import ProfileHeader from './ProfileHeader';
import BadgeCard from './BadgeCard';
import CollectionValue from './CollectionValue';
import CollectionItemForm from './CollectionItemForm';
import WishlistForm from './WishlistForm';
import ProfileReviews from './ProfileReviews';
import { AddTile, CollectionItemCard, EmptyTab, WishCard } from './ProfileItems';

import css from './ProfilePage.module.css';

// How wide a card photo is drawn: one column on a phone, then the mockup's 260px-or-wider grid
const LISTING_CARD_SIZES = [
  '(max-width: 549px) 100vw',
  '(max-width: 1023px) 50vw',
  '(max-width: 1439px) 33vw',
  '400px',
].join(', ');

// CapeSwap: profile fields that are never shown here. The badge style and seller status have
// their own places, and nothing that says where someone lives is ever shown.
const HIDDEN_USER_FIELD_KEYS = [
  BADGE_STYLE_KEY,
  SELLER_STATUS_KEY,
  ...Object.values(METADATA_KEYS),
];
const LOCATION_LIKE_KEY = /city|location|address|country|zip|postal|town|region|geo|state/i;
export const isHiddenUserField = key =>
  HIDDEN_USER_FIELD_KEYS.includes(key) || LOCATION_LIKE_KEY.test(key || '');

export const CustomUserFields = props => {
  const { publicData, metadata, userFieldConfig, intl } = props;
  const shownFieldConfig = (userFieldConfig || []).filter(c => !isHiddenUserField(c?.key));

  const shouldPickUserField = fieldConfig =>
    ['public', 'metadata'].includes(fieldConfig?.scope) &&
    fieldConfig?.showConfig?.displayInProfile !== false;
  const propsForCustomFields =
    pickCustomFieldProps(
      { publicData, metadata },
      shownFieldConfig,
      'userType',
      shouldPickUserField
    ) || [];

  const pickUserFields = (filteredConfigs, config) => {
    const { key, schemaType, enumOptions, userTypeConfig = {}, showConfig = {} } = config;
    const { limitToUserTypeIds, userTypeIds } = userTypeConfig;
    const userType = publicData?.userType;
    const isTargetUserType = !limitToUserTypeIds || userTypeIds.includes(userType);

    const { label, displayInProfile } = showConfig;
    const publicDataValue = getFieldValue(publicData, key);
    const metadataValue = getFieldValue(metadata, key);
    const value = publicDataValue !== null ? publicDataValue : metadataValue;

    if (displayInProfile && isTargetUserType && value !== null && !isHiddenUserField(key)) {
      const detailValue = getDetailCustomFieldValue(
        enumOptions,
        value,
        schemaType,
        key,
        label,
        intl,
        'ProfilePage'
      );
      return detailValue ? filteredConfigs.concat(detailValue) : filteredConfigs;
    }
    return filteredConfigs;
  };
  const sectionDetailsProps = {
    ...props,
    fieldConfigs: shownFieldConfig,
    heading: 'ProfilePage.detailsTitle',
    rootClassName: css.userFieldSection,
  };

  return (
    <CustomExtendedDataSection
      sectionDetailsProps={sectionDetailsProps}
      propsForCustomFields={propsForCustomFields}
      idPrefix="profilePage"
      pickExtendedDataFields={pickUserFields}
      rootClassName={css.userFieldSection}
    />
  );
};

// The mockup's grid. With one or two cards the grid is narrower, so a card never fills the page.
const ItemGrid = props => {
  const { count, children, label } = props;
  const gridClass = classNames(css.grid, {
    [css.gridOne]: count === 1,
    [css.gridTwo]: count === 2,
  });
  return (
    <ul className={gridClass} aria-label={label}>
      {React.Children.map(children, child =>
        child ? <li className={css.gridItem}>{child}</li> : null
      )}
    </ul>
  );
};

/**
 * The pill tabs: "For sale (3)", "Collection (38)", "Wishlist (3)" (owner only), "Reviews (38)".
 */
export const ProfileTabs = props => {
  const { tabs, current, counts, onSelect } = props;
  const intl = useIntl();
  const labelIds = {
    [TAB_FOR_SALE]: 'HeroDrop.profile.tab.forSale',
    [TAB_COLLECTION]: 'HeroDrop.profile.tab.collection',
    [TAB_WISHLIST]: 'HeroDrop.profile.tab.wishlist',
    [TAB_REVIEWS]: 'HeroDrop.profile.tab.reviews',
  };
  return (
    <div
      className={css.tabs}
      role="group"
      aria-label={intl.formatMessage({ id: 'HeroDrop.profile.tab.groupLabel' })}
    >
      {tabs.map(tab => (
        <button
          key={tab}
          type="button"
          className={tab === current ? css.tabCurrent : css.tab}
          aria-pressed={tab === current}
          onClick={() => onSelect(tab)}
        >
          {intl.formatMessage({ id: labelIds[tab] }, { count: counts[tab] || 0 })}
        </button>
      ))}
    </div>
  );
};

// What a link preview says: "Trusted Seller · ★ 4.9 (38 ratings) · 42 sales"
const previewDescription = (intl, user, reviews, name, marketplaceName) => {
  const rating = sellerRatingOf(user, reviews);
  const sales = successfulSalesOf(user);
  const parts = [
    isTrustedSeller(user) ? intl.formatMessage({ id: 'HeroDrop.profile.stats.trusted' }) : null,
    rating
      ? intl.formatMessage(
          { id: 'HeroDrop.profile.stats.rating' },
          { average: rating.average.toFixed(1), count: rating.count }
        )
      : null,
    sales > 0
      ? intl.formatMessage({ id: 'HeroDrop.profile.preview.sales' }, { count: sales })
      : null,
  ].filter(Boolean);
  return parts.length > 0
    ? parts.join(' · ')
    : intl.formatMessage({ id: 'HeroDrop.profile.preview.fallback' }, { name, marketplaceName });
};

// The profile picture as the preview image, when there is one; otherwise the site's own image
const previewImages = user => {
  const variant = user?.profileImage?.attributes?.variants?.['square-small2x'];
  return variant?.url ? [{ url: variant.url, width: variant.width, height: variant.height }] : null;
};

/**
 * CapeSwap: a seller's profile (reference/collection.html). The header, then for the owner the
 * Trusted Seller badge card and the value cards, then the tabs. See capeswapProfileView.js for
 * who sees what.
 */
export const ProfileContent = props => {
  const config = useConfiguration();
  const routes = useRouteConfiguration();
  const history = useHistory();
  const intl = useIntl();
  const {
    profileUser,
    currentUser,
    isOwner,
    location,
    listings,
    forSaleCount,
    queryListingsError,
    userShowError,
    reviews,
    queryReviewsError,
    collectionItems,
    collectionCount,
    ownCollectionLoaded,
    onManageDisableScrolling,
    onQueryOwnCollection,
    onCreateItem,
    onUpdateItem,
    onRemoveItem,
    onSaveSnapshot,
    onSyncShownValues,
    onSaveWishlist,
    onSaveBadgeStyle,
    onStartSale,
  } = props;

  const [editing, setEditing] = useState(null);
  const [sellingId, setSellingId] = useState(null);
  const [sellFailed, setSellFailed] = useState(false);
  const [removingWishId, setRemovingWishId] = useState(null);
  const syncedRef = useRef(false);

  const view = profileView({ isOwner, user: profileUser });
  const tab = tabFromSearch(location?.search, view.tabs);
  const currency = config.currency;
  const categories = (config.categoryConfiguration?.categories || []).map(c => ({
    id: c.id,
    name: c.name,
  }));
  const conditions =
    (config.listing?.listingFields || []).find(f => f.key === LISTING_FIELD_CONDITION)
      ?.enumOptions || [];
  const categoryName = id => categories.find(c => c.id === id)?.name || null;
  const conditionName = id => conditions.find(c => `${c.option}` === `${id}`)?.label || null;

  const ownerProfile = currentUser?.attributes?.profile || {};
  const showsValues = showsValuesToVisitors(isOwner ? currentUser : profileUser);
  const valueHistory = ownerProfile.privateData?.[HISTORY_KEY];
  const total = isOwner ? collectionTotal(collectionItems, currency) : 0;
  const wishlist = isOwner ? wishlistOf(currentUser) : [];
  const openSaleIds = listings.map(l => l.id.uuid);
  const rating = sellerRatingOf(profileUser, reviews);
  const hasHistory = Array.isArray(valueHistory) && valueHistory.length > 0;

  // The owner's own copy of their items carries the private values
  useEffect(() => {
    if (isOwner) {
      onQueryOwnCollection(config);
    }
  }, [isOwner]); // eslint-disable-line react-hooks/exhaustive-deps

  // This week's total goes into the owner's private history, for the chart and "Up $730"
  useEffect(() => {
    if (isOwner && ownCollectionLoaded && (collectionItems.length > 0 || hasHistory)) {
      onSaveSnapshot(total);
    }
  }, [isOwner, ownCollectionLoaded, total]); // eslint-disable-line react-hooks/exhaustive-deps

  // The values visitors may see follow the "Show values" switch
  useEffect(() => {
    if (isOwner && ownCollectionLoaded && !syncedRef.current) {
      syncedRef.current = true;
      onSyncShownValues(collectionItems, showsValues);
    }
  }, [isOwner, ownCollectionLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectTab = nextTab => {
    const params = new URLSearchParams(location?.search || '');
    if (nextTab === TAB_FOR_SALE) {
      params.delete(TAB_QUERY_PARAM);
    } else {
      params.set(TAB_QUERY_PARAM, nextTab);
    }
    const search = params.toString();
    history.replace({ pathname: location.pathname, search: search ? `?${search}` : '' });
  };

  const closeEditor = () => setEditing(null);

  const handleSaveItem = ({ values, keptImageIds, files }) => {
    const item = editing?.item;
    const saving = item
      ? onUpdateItem({ item, values, keptImageIds, files, config })
      : onCreateItem({ values, files, config });
    return saving.then(() => setEditing(null));
  };

  const handleRemoveItem = item => onRemoveItem(item).then(() => setEditing(null));

  const handleSaveWish = ({ title, category, maxAmount }) => {
    const next = withWish(wishlist, { title, category, maxAmount, currency });
    if (!next) {
      return Promise.reject(new Error('wish-not-added'));
    }
    return onSaveWishlist(next).then(() => setEditing(null));
  };

  const handleRemoveWish = wish => {
    setRemovingWishId(wish.id);
    return onSaveWishlist(withoutWish(wishlist, wish.id))
      .catch(() => null)
      .then(() => setRemovingWishId(null));
  };

  // "Sell this": a new draft with the item's title, category and condition, then the editor
  const handleSell = item => {
    setSellingId(item.id.uuid);
    setSellFailed(false);
    return onStartSale({ item, config })
      .then(draft => {
        const path = createResourceLocatorString(
          'EditListingPage',
          routes,
          {
            id: draft.id.uuid,
            slug: createSlug(draft.attributes.title || 'draft'),
            type: LISTING_PAGE_PARAM_TYPE_DRAFT,
            tab: 'details',
          },
          {}
        );
        history.push(path);
      })
      .catch(() => {
        setSellingId(null);
        setSellFailed(true);
      });
  };

  const counts = {
    [TAB_FOR_SALE]: forSaleCount,
    [TAB_COLLECTION]: collectionCount,
    [TAB_WISHLIST]: wishlist.length,
    [TAB_REVIEWS]: rating?.count || 0,
  };

  const forSalePanel =
    userShowError || queryListingsError ? (
      <p className={css.error}>
        <FormattedMessage id="ProfilePage.loadingDataFailed" />
      </p>
    ) : listings.length > 0 ? (
      <ItemGrid count={listings.length}>
        {listings.map(l => (
          <ListingCard
            key={l.id.uuid}
            listing={l}
            showAuthorInfo={false}
            renderSizes={LISTING_CARD_SIZES}
            variant="profile"
          />
        ))}
      </ItemGrid>
    ) : (
      <EmptyTab>
        <p>
          <FormattedMessage
            id={isOwner ? 'HeroDrop.profile.forSale.emptyOwner' : 'HeroDrop.profile.forSale.empty'}
          />
        </p>
        {isOwner ? (
          <NamedLink className={css.emptyLink} name="NewListingPage">
            <FormattedMessage id="HeroDrop.profile.forSale.listItem" />
          </NamedLink>
        ) : null}
      </EmptyTab>
    );

  const collectionCards = collectionItems.map(item => (
    <CollectionItemCard
      key={item.id.uuid}
      item={item}
      view={view}
      sticker={collectionItemSticker(item, openSaleIds)}
      categoryName={categoryName}
      conditionName={conditionName}
      onEdit={i => setEditing({ kind: 'item', item: i })}
      onSell={handleSell}
      sellInProgress={sellingId === item.id.uuid}
    />
  ));

  const collectionPanel = view.canEditCollection ? (
    <>
      {sellFailed ? (
        <p className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.profile.collection.sellFailed" />
        </p>
      ) : null}
      <ItemGrid count={collectionItems.length + 1}>
        <AddTile
          label={intl.formatMessage({ id: 'HeroDrop.profile.collection.add' })}
          onClick={() => setEditing({ kind: 'item', item: null })}
        />
        {collectionCards}
      </ItemGrid>
      {collectionItems.length === 0 ? (
        <p className={css.tabNote}>
          <FormattedMessage id="HeroDrop.profile.collection.emptyOwner" />
        </p>
      ) : null}
    </>
  ) : collectionItems.length > 0 ? (
    <ItemGrid count={collectionItems.length}>{collectionCards}</ItemGrid>
  ) : (
    <EmptyTab>
      <p>
        <FormattedMessage id="HeroDrop.profile.collection.empty" />
      </p>
    </EmptyTab>
  );

  const wishlistPanel = isOwner ? (
    <>
      <ItemGrid count={wishlist.length + 1}>
        <AddTile
          label={intl.formatMessage({ id: 'HeroDrop.profile.wishlist.add' })}
          onClick={() => setEditing({ kind: 'wish' })}
        />
        {wishlist.map(wish => (
          <WishCard
            key={wish.id}
            wish={wish}
            categoryName={categoryName}
            onRemove={handleRemoveWish}
            removeInProgress={removingWishId === wish.id}
          />
        ))}
      </ItemGrid>
      <p className={css.tabNote}>
        <FormattedMessage id="HeroDrop.profile.wishlist.privateNote" />
      </p>
    </>
  ) : null;

  const panels = {
    [TAB_FOR_SALE]: forSalePanel,
    [TAB_COLLECTION]: collectionPanel,
    [TAB_WISHLIST]: wishlistPanel,
    [TAB_REVIEWS]: (
      <ProfileReviews user={profileUser} reviews={reviews} queryReviewsError={queryReviewsError} />
    ),
  };

  return (
    <div className={css.root}>
      <ProfileHeader
        user={profileUser}
        view={view}
        reviews={reviews}
        forSaleCount={forSaleCount}
        collectionCount={collectionCount}
        rootUrl={config.marketplaceRootURL}
        marketplaceName={config.marketplaceName}
      />

      {view.showBadgeCard ? (
        <BadgeCard
          user={profileUser}
          onPick={style => onSaveBadgeStyle(style, profileUser.id, config)}
        />
      ) : null}

      {view.showValueCards && collectionItems.length > 0 ? (
        <CollectionValue
          items={collectionItems}
          history={valueHistory}
          total={total}
          currency={currency}
          categories={categories}
          showsValues={showsValues}
        />
      ) : null}

      <section className={css.shop}>
        <ProfileTabs tabs={view.tabs} current={tab} counts={counts} onSelect={selectTab} />
        <div className={css.panel}>{panels[tab]}</div>
      </section>

      {editing ? (
        <Modal
          id="ProfilePage.editor"
          isOpen
          onClose={closeEditor}
          onManageDisableScrolling={onManageDisableScrolling}
          usePortal
        >
          {editing.kind === 'wish' ? (
            <WishlistForm categories={categories} onSave={handleSaveWish} onCancel={closeEditor} />
          ) : (
            <CollectionItemForm
              key={editing.item?.id?.uuid || 'new'}
              item={editing.item}
              categories={categories}
              conditions={conditions}
              showsValues={showsValues}
              onSave={handleSaveItem}
              onRemove={handleRemoveItem}
              onCancel={closeEditor}
            />
          )}
        </Modal>
      ) : null}
    </div>
  );
};

/**
 * ProfilePageComponent
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.scrollingDisabled - Whether the scrolling is disabled
 * @param {propTypes.currentUser} props.currentUser - The current user
 * @param {boolean} props.useCurrentUser - Whether to use the current user
 * @param {propTypes.user|propTypes.currentUser} props.user - The user
 * @param {propTypes.error} props.userShowError - The user show error
 * @param {propTypes.error} props.queryListingsError - The query listings error
 * @param {Array<propTypes.listing|propTypes.ownListing>} props.listings - The listings
 * @param {Array<propTypes.review>} props.reviews - The reviews
 * @param {propTypes.error} props.queryReviewsError - The query reviews error
 * @returns {JSX.Element} ProfilePageComponent
 */
export const ProfilePageComponent = props => {
  const config = useConfiguration();
  const intl = useIntl();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const {
    scrollingDisabled,
    params: pathParams,
    currentUser,
    useCurrentUser,
    userShowError,
    user,
    reviews = [],
    publicCollectionItems = [],
    ownCollectionItems = [],
    ownCollectionLoaded,
    ...rest
  } = props;
  const isVariant = pathParams.variant?.length > 0;
  const isPreview = isVariant && pathParams.variant === PROFILE_PAGE_PENDING_APPROVAL_VARIANT;

  // Stripe's onboarding needs a business URL for each seller, but the profile page can be
  // too empty for the provider at the time they are creating their first listing.
  // To remedy the situation, we redirect Stripe's crawler to the landing page of the marketplace.
  const searchParams = rest?.location?.search;
  const isStorefront = searchParams
    ? new URLSearchParams(searchParams)?.get('mode') === 'storefront'
    : false;
  if (isStorefront) {
    return <NamedRedirect name="LandingPage" />;
  }

  const isCurrentUser = currentUser?.id && currentUser?.id?.uuid === pathParams.id;
  const profileUser = useCurrentUser ? currentUser : user;
  const { displayName, publicData, metadata } = profileUser?.attributes?.profile || {};
  const { userFields } = config.user;
  const isPrivateMarketplace = config.accessControl.marketplace.private === true;
  const isUnauthorizedUser = currentUser && !isUserAuthorized(currentUser);
  const isUnauthorizedOnPrivateMarketplace = isPrivateMarketplace && isUnauthorizedUser;
  const hasUserPendingApprovalError = isErrorUserPendingApproval(userShowError);
  const hasNoViewingRightsUser = currentUser && !hasPermissionToViewData(currentUser);
  const hasNoViewingRightsOnPrivateMarketplace = isPrivateMarketplace && hasNoViewingRightsUser;

  const isDataLoaded = isPreview
    ? currentUser != null || userShowError != null
    : hasNoViewingRightsOnPrivateMarketplace
    ? currentUser != null || userShowError != null
    : user != null || userShowError != null;

  // "@vaultkid on CapeSwap"
  const name = formatSellerName(displayName);
  const marketplaceName = config.marketplaceName;
  const pageTitle = intl.formatMessage(
    { id: 'HeroDrop.profile.pageTitle' },
    { name, marketplaceName }
  );

  if (!isDataLoaded) {
    return null;
  } else if (!isPreview && isNotFoundError(userShowError)) {
    return <NotFoundPage staticContext={props.staticContext} />;
  } else if (!isPreview && (isUnauthorizedOnPrivateMarketplace || hasUserPendingApprovalError)) {
    return (
      <NamedRedirect
        name="NoAccessPage"
        params={{ missingAccessRight: NO_ACCESS_PAGE_USER_PENDING_APPROVAL }}
      />
    );
  } else if (
    (!isPreview && hasNoViewingRightsOnPrivateMarketplace && !isCurrentUser) ||
    isErrorNoViewingPermission(userShowError)
  ) {
    // Someone without viewing rights on a private marketplace is trying to
    // view a profile page that is not their own – redirect to NoAccessPage
    return (
      <NamedRedirect
        name="NoAccessPage"
        params={{ missingAccessRight: NO_ACCESS_PAGE_VIEW_LISTINGS }}
      />
    );
  } else if (!isPreview && isForbiddenError(userShowError)) {
    // This can happen if private marketplace mode is active, but it's not reflected through asset yet.
    return (
      <NamedRedirect
        name="SignupPage"
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  } else if (isPreview && mounted && !isCurrentUser) {
    // Someone is manipulating the URL, redirect to current user's profile page.
    return isCurrentUser === false ? (
      <NamedRedirect name="ProfilePage" params={{ id: currentUser?.id?.uuid }} />
    ) : null;
  } else if ((isPreview || isPrivateMarketplace) && !mounted) {
    // This preview of the profile page is not rendered on server-side
    // and the first pass on client-side should render the same UI.
    return null;
  }

  // The owner's extras show once the page runs in the browser, so the server's page and the
  // browser's first pass are the same
  const isOwner = !!(mounted && isCurrentUser);
  const shownReviews = hasNoViewingRightsOnPrivateMarketplace ? [] : reviews;
  const collectionItems =
    isOwner && ownCollectionLoaded ? ownCollectionItems : publicCollectionItems;
  const description = previewDescription(intl, profileUser, shownReviews, name, marketplaceName);
  const images = previewImages(profileUser);

  return (
    <Page
      scrollingDisabled={scrollingDisabled}
      title={pageTitle}
      description={description}
      socialSharing={{
        title: pageTitle,
        description,
        ...(images ? { images1200: images, images600: images } : {}),
      }}
      schema={{
        '@context': 'http://schema.org',
        '@type': 'ProfilePage',
        mainEntity: {
          '@type': 'Person',
          name: displayName,
        },
        name: pageTitle,
      }}
    >
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <ProfileContent
          {...rest}
          profileUser={profileUser}
          currentUser={currentUser}
          isOwner={isOwner}
          userShowError={userShowError}
          reviews={shownReviews}
          collectionItems={collectionItems}
          ownCollectionLoaded={ownCollectionLoaded}
        />
        {displayName ? (
          <div className={css.fieldsArea}>
            <CustomUserFields
              publicData={publicData}
              metadata={metadata}
              userFieldConfig={userFields}
              intl={intl}
            />
          </div>
        ) : null}
      </LayoutSingleColumn>
    </Page>
  );
};

const mapStateToProps = state => {
  const { currentUser } = state.user;
  const {
    userId,
    userShowError,
    queryListingsError,
    userListingRefs,
    forSaleCount,
    reviews = [],
    queryReviewsError,
    collectionRefs = [],
    collectionCount,
    ownCollectionRefs = [],
    ownCollectionLoaded,
  } = state.ProfilePage;
  const userMatches = getMarketplaceEntities(state, [{ type: 'user', id: userId }]);
  const user = userMatches.length === 1 ? userMatches[0] : null;

  // Show currentUser's data if it's not approved yet
  const isCurrentUser = userId?.uuid === currentUser?.id?.uuid;
  const useCurrentUser =
    isCurrentUser && !(isUserAuthorized(currentUser) && hasPermissionToViewData(currentUser));
  const listings = getMarketplaceEntities(state, userListingRefs);

  return {
    scrollingDisabled: isScrollingDisabled(state),
    currentUser,
    useCurrentUser,
    user,
    userShowError,
    queryListingsError,
    listings,
    forSaleCount: Math.max(forSaleCount || 0, listings.length),
    reviews,
    queryReviewsError,
    publicCollectionItems: getMarketplaceEntities(state, collectionRefs),
    collectionCount: collectionCount || 0,
    ownCollectionItems: getMarketplaceEntities(state, ownCollectionRefs),
    ownCollectionLoaded,
  };
};

const mapDispatchToProps = dispatch => ({
  onManageDisableScrolling: (componentId, disableScrolling) =>
    dispatch(manageDisableScrolling(componentId, disableScrolling)),
  onQueryOwnCollection: config => dispatch(queryOwnCollection(config)),
  onCreateItem: params => dispatch(createCollectionItem(params)),
  onUpdateItem: params => dispatch(updateCollectionItem(params)),
  onRemoveItem: item => dispatch(removeCollectionItem(item)),
  onSaveSnapshot: total => dispatch(saveValueSnapshot(total)),
  onSyncShownValues: (items, showValues) => dispatch(syncShownValues(items, showValues)),
  onSaveWishlist: list => dispatch(saveWishlist(list)),
  onSaveBadgeStyle: (style, userId, config) => dispatch(saveBadgeStyle(style, userId, config)),
  onStartSale: params => dispatch(startSaleFromCollectionItem(params)),
});

const ProfilePage = compose(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(ProfilePageComponent);

export default ProfilePage;
