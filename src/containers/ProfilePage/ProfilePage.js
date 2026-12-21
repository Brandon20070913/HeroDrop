import React, { useEffect, useRef, useState } from 'react';
import { compose } from 'redux';
import { connect } from 'react-redux';
import { useHistory } from 'react-router-dom';
import classNames from 'classnames';

import { useFamilyMode, withoutFamilyHidden } from '../../util/capeswapFamilyMode';
import { useConfiguration } from '../../context/configurationContext';
import { useDisplayCurrency } from '../../context/displayCurrencyContext';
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
import { formatSellerName } from '../../util/heroDropListing';
import { collectionConditionOptions } from '../../util/capeswapGrades';
import { BADGE_STYLE_KEY, SELLER_STATUS_KEY, isTrustedSeller } from '../../util/heroDropBadges';
import {
  COLLECTION_KEYS,
  HISTORY_KEY,
  KEEP_ALL_UPDATED_KEY,
  OTHER_CATEGORY,
  collectionItemSticker,
  isActiveItem,
  valueByCategory,
} from '../../util/capeswapCollection';
import {
  CATEGORY_QUERY_PARAM,
  TAB_COLLECTION,
  TAB_FOR_SALE,
  TAB_QUERY_PARAM,
  TAB_REVIEWS,
  TAB_WISHLIST,
  categoryFromSearch,
  profileView,
  showsValuesToVisitors,
  tabFromSearch,
} from '../../util/capeswapProfileView';
import { METADATA_KEYS, sellerRatingOf, successfulSalesOf } from '../../util/capeswapSellerStats';
import { wishlistOf, withWish, withoutWish } from '../../util/capeswapWishlist';
// ReportBlock comes first on purpose: it brings the one-tap styles before the safety and shop
// styles, the same order as on the profile settings page. A different order makes the CSS
// bundler warn, and the build on Render stops on warnings.
import ReportBlock from '../../components/CapeSwapSafety/ReportBlock';
import VerifiedLinks from '../../components/CapeSwapSafety/VerifiedLinks';
import ShopBanner from '../../components/CapeSwapShopMakeover/ShopBanner';
import ShopNotice from '../../components/CapeSwapShopMakeover/ShopNotice';
import ShopShelfShots from '../../components/CapeSwapShelfShots/ShopShelfShots';
import { SellerBadgeRules } from '../../components/CapeSwapSellerTrust/SellerTrust';
import SellerBadgeProgressNote, {
  badgeProgressOf,
} from '../../components/CapeSwapSellerTrust/SellerBadgeProgressNote';
import {
  areStarsRetired,
  isSellerProfileLayoutOn,
  savedSellerTrustOf,
} from '../../util/capeswapSellerTrust';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { shopLookOf, withPinnedFirst } from '../../util/capeswapShopMakeover';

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
  refreshCollectionValues,
  removeCollectionItem,
  saveBadgeStyle,
  saveItemValue,
  saveWishlist,
  startSaleFromCollectionItem,
  syncShownValues,
  updateCollectionItem,
} from './ProfileCollection.duck';
import ProfileHeader from './ProfileHeader';
import BadgeCard from './BadgeCard';
import CollectionValue from './CollectionValue';
import CollectionItemForm from './CollectionItemForm';
import ItemValueForm from './ItemValueForm';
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
  // Trust rebuild 3-1: "96% positive" from the server job in place of stars
  const starsRetired = areStarsRetired();
  const rating = starsRetired ? null : sellerRatingOf(user, reviews);
  const positive = starsRetired ? savedSellerTrustOf(user)?.positivePercent : null;
  const sales = successfulSalesOf(user);
  const parts = [
    isTrustedSeller(user) ? intl.formatMessage({ id: 'HeroDrop.profile.stats.trusted' }) : null,
    positive != null
      ? intl.formatMessage({ id: 'HeroDrop.profile.stats.positive' }, { percent: positive })
      : null,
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

// The preview image: the shop's banner when there is one (CapeSwap Shop makeover, 22 features,
// 16), otherwise the profile picture, otherwise the site's own image
const previewImages = (user, shopMakeoverOn) => {
  const bannerUrl = shopMakeoverOn ? shopLookOf(user).banner?.social : null;
  if (bannerUrl) {
    return [{ url: bannerUrl, width: 1200, height: 630 }];
  }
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
    onRefreshValues,
    onSaveItemValue,
    onSyncShownValues,
    onSaveWishlist,
    onSaveBadgeStyle,
    onStartSale,
  } = props;

  // CapeSwap Shop makeover (22 features, 16): the listings the seller pinned come first
  const shopMakeoverOn = useFeature22('shopMakeover');
  const { listings: shopListings, pinnedIds } = withPinnedFirst(
    listings,
    shopMakeoverOn ? shopLookOf(profileUser).pinned : []
  );

  const [editing, setEditing] = useState(null);
  const [sellingId, setSellingId] = useState(null);
  const [sellFailed, setSellFailed] = useState(false);
  const [removingWishId, setRemovingWishId] = useState(null);
  const [savingValueId, setSavingValueId] = useState(null);
  const syncedRef = useRef(false);
  const refreshedRef = useRef(false);
  const shopRef = useRef(null);
  const { active: displayCode, rate: displayRate } = useDisplayCurrency();
  // Values are kept in US dollars and shown in the currency picked in the header
  const display = displayRate ? { code: displayCode, rate: displayRate } : null;

  const view = profileView({ isOwner, user: profileUser });
  // Trust rebuild 3-1: the mockup's order. Reviews are a section under the shop, not a tab, and
  // an old link to the Reviews tab (?tab=reviews) scrolls to that section.
  const layoutOn = isSellerProfileLayoutOn();
  const shopTabs = layoutOn ? view.tabs.filter(t => t !== TAB_REVIEWS) : view.tabs;
  const tab = tabFromSearch(location?.search, shopTabs);
  const reviewsRef = useRef(null);
  const wantsReviews =
    layoutOn && new URLSearchParams(location?.search || '').get(TAB_QUERY_PARAM) === TAB_REVIEWS;
  useEffect(() => {
    if (wantsReviews && reviewsRef.current?.scrollIntoView) {
      reviewsRef.current.scrollIntoView({ block: 'start' });
    }
  }, [wantsReviews]);
  // Trust rebuild 3-1 (decision 8): no Trusted Seller badge, so no "Badge style" card either
  const showBadgeCard =
    view.showBadgeCard && configCapeSwapTrust.switches?.retireTrustedSeller !== true;
  const currency = config.currency;
  const categories = (config.categoryConfiguration?.categories || []).map(c => ({
    id: c.id,
    name: c.name,
  }));
  const listingFields = config.listing?.listingFields || [];
  // CapeSwap trust rebuild (2-1): the collection keeps its own "Professionally graded" choice
  // and score bands, also once Console no longer has them
  const { conditions, grades } = collectionConditionOptions(listingFields, intl);
  const categoryName = id => categories.find(c => c.id === id)?.name || null;
  const conditionName = id => conditions.find(c => `${c.option}` === `${id}`)?.label || null;

  const ownerProfile = currentUser?.attributes?.profile || {};
  const showsValues = showsValuesToVisitors(isOwner ? currentUser : profileUser);
  const valueHistory = ownerProfile.privateData?.[HISTORY_KEY];
  const keepAllUpdated = ownerProfile.privateData?.[KEEP_ALL_UPDATED_KEY] === true;
  // The owner's own copy also has removed and sold items (for the chip); the tab shows the rest
  const shownItems = collectionItems.filter(isActiveItem);
  const ownerReady = isOwner && ownCollectionLoaded;
  // "Where the value is": a row opens the Collection tab for its category
  const categoryFilter = tab === TAB_COLLECTION ? categoryFromSearch(location?.search) : null;
  const namedRows = ownerReady
    ? valueByCategory(collectionItems)
        .map(r => r.category)
        .filter(c => c !== OTHER_CATEGORY)
    : [];
  const inFilter = item => {
    const itemCategory = item.attributes?.publicData?.[COLLECTION_KEYS.category];
    return categoryFilter === OTHER_CATEGORY
      ? !namedRows.includes(itemCategory)
      : itemCategory === categoryFilter;
  };
  const tabItems = categoryFilter ? shownItems.filter(inFilter) : shownItems;
  const filterName = categoryFilter
    ? categoryFilter === OTHER_CATEGORY
      ? intl.formatMessage({ id: 'HeroDrop.profile.value.otherCategory' })
      : categoryName(categoryFilter) || categoryFilter
    : null;
  const wishlist = isOwner ? wishlistOf(currentUser) : [];
  const openSaleIds = listings.map(l => l.id.uuid);
  const rating = sellerRatingOf(profileUser, reviews);
  const hasHistory = Array.isArray(valueHistory) && valueHistory.length > 0;
  // A link to a category from a row: scroll to the tabs once the page shows it
  const scrollToShop = () => {
    if (shopRef.current && typeof shopRef.current.scrollIntoView === 'function') {
      shopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // The owner's own copy of their items carries the private values
  useEffect(() => {
    if (isOwner) {
      onQueryOwnCollection(config);
    }
  }, [isOwner]); // eslint-disable-line react-hooks/exhaustive-deps

  // Once per visit: CapeSwap values, sold items and this week's snapshot (for the chart and
  // "Up $730") are brought up to date by the server; when the server part is off, the page
  // saves the snapshot itself
  useEffect(() => {
    if (ownerReady && !refreshedRef.current && (collectionItems.length > 0 || hasHistory)) {
      refreshedRef.current = true;
      onRefreshValues(config, collectionItems);
    }
  }, [ownerReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // The values visitors may see follow the "Show values" switch
  useEffect(() => {
    if (isOwner && ownCollectionLoaded && !syncedRef.current) {
      syncedRef.current = true;
      onSyncShownValues(collectionItems, showsValues);
    }
  }, [isOwner, ownCollectionLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectTab = nextTab => {
    const params = new URLSearchParams(location?.search || '');
    params.delete(CATEGORY_QUERY_PARAM);
    if (nextTab === TAB_FOR_SALE) {
      params.delete(TAB_QUERY_PARAM);
    } else {
      params.set(TAB_QUERY_PARAM, nextTab);
    }
    const search = params.toString();
    history.replace({ pathname: location.pathname, search: search ? `?${search}` : '' });
  };

  const selectCategory = category => {
    const params = new URLSearchParams(location?.search || '');
    params.set(TAB_QUERY_PARAM, TAB_COLLECTION);
    if (category) {
      params.set(CATEGORY_QUERY_PARAM, category);
    } else {
      params.delete(CATEGORY_QUERY_PARAM);
    }
    history.replace({ pathname: location.pathname, search: `?${params.toString()}` });
    if (category) {
      scrollToShop();
    }
  };

  const closeEditor = () => setEditing(null);

  // "Edit value" and "Use this value": the item's value changes at once, and so do the total
  // and "Where the value is"
  const handleSaveValue = (item, choice) => {
    setSavingValueId(item.id.uuid);
    return onSaveItemValue({ item, choice })
      .then(() => {
        setSavingValueId(null);
        setEditing(null);
      })
      .catch(e => {
        setSavingValueId(null);
        throw e;
      });
  };
  const handleUseValue = item => handleSaveValue(item, { source: 'capeswap' }).catch(() => null);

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
    [TAB_COLLECTION]: ownerReady ? shownItems.length : collectionCount,
    [TAB_WISHLIST]: wishlist.length,
    [TAB_REVIEWS]: rating?.count || 0,
  };

  const forSalePanel =
    userShowError || queryListingsError ? (
      <p className={css.error}>
        <FormattedMessage id="ProfilePage.loadingDataFailed" />
      </p>
    ) : shopListings.length > 0 ? (
      <ItemGrid count={shopListings.length}>
        {shopListings.map(l => (
          <ListingCard
            key={l.id.uuid}
            listing={l}
            showAuthorInfo={false}
            renderSizes={LISTING_CARD_SIZES}
            variant="profile"
            isPinned={pinnedIds.includes(l.id.uuid)}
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

  const collectionCards = tabItems.map(item => (
    <CollectionItemCard
      key={item.id.uuid}
      item={item}
      view={view}
      sticker={collectionItemSticker(item, openSaleIds)}
      categoryName={categoryName}
      conditionName={conditionName}
      display={display}
      onEdit={i => setEditing({ kind: 'item', item: i })}
      onEditValue={i => setEditing({ kind: 'value', item: i })}
      onUseValue={handleUseValue}
      onSell={handleSell}
      sellInProgress={sellingId === item.id.uuid}
      valueInProgress={savingValueId === item.id.uuid}
    />
  ));

  // "Showing Comics · Show all" above the cards while a category from a row is picked
  const filterBar = categoryFilter ? (
    <div className={css.filterBar}>
      <span className={css.filterText}>
        <FormattedMessage
          id="HeroDrop.profile.collection.filtered"
          values={{ category: filterName, count: tabItems.length }}
        />
      </span>
      <button type="button" className={css.filterClear} onClick={() => selectCategory(null)}>
        <FormattedMessage id="HeroDrop.profile.collection.showAll" />
      </button>
    </div>
  ) : null;

  const collectionPanel = view.canEditCollection ? (
    <>
      {sellFailed ? (
        <p className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.profile.collection.sellFailed" />
        </p>
      ) : null}
      {filterBar}
      <ItemGrid count={tabItems.length + 1}>
        <AddTile
          label={intl.formatMessage({ id: 'HeroDrop.profile.collection.add' })}
          onClick={() => setEditing({ kind: 'item', item: null })}
        />
        {collectionCards}
      </ItemGrid>
      {shownItems.length === 0 ? (
        <p className={css.tabNote}>
          <FormattedMessage id="HeroDrop.profile.collection.emptyOwner" />
        </p>
      ) : null}
    </>
  ) : tabItems.length > 0 ? (
    <>
      {filterBar}
      <ItemGrid count={tabItems.length}>{collectionCards}</ItemGrid>
    </>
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
      <>
        {/* CapeSwap Shelf shot reviews (22 features, 22): buyers' approved shelf photos */}
        <ShopShelfShots user={profileUser} />
        <ProfileReviews
          user={profileUser}
          reviews={reviews}
          queryReviewsError={queryReviewsError}
        />
      </>
    ),
  };

  return (
    <div className={css.root}>
      {/* CapeSwap Shop makeover (22 features, 16): the seller's banner above the header and
          their one-line notice under it */}
      <div className={css.shopTop}>
        <ShopBanner user={profileUser} />
        <ProfileHeader
          user={profileUser}
          view={view}
          reviews={reviews}
          forSaleCount={forSaleCount}
          collectionCount={collectionCount}
          rootUrl={config.marketplaceRootURL}
          marketplaceName={config.marketplaceName}
        />
        <ShopNotice user={profileUser} />
      </div>
      {/* CapeSwap Verified collector links (22 features, 2): "Verified Instagram @handle" */}
      <VerifiedLinks user={profileUser} />

      {/* Seller badges: the seller's own progress, for example "3 of 5 completed sales for Truth
          Teller and Speedster." Only the owner sees it (isOwner waits for the page to mount),
          and only once they sell: a listing for sale or a completed sale. */}
      {isOwner && (forSaleCount > 0 || badgeProgressOf(profileUser).sales > 0) ? (
        <SellerBadgeProgressNote user={profileUser} />
      ) : null}

      {showBadgeCard ? (
        <BadgeCard
          user={profileUser}
          onPick={style => onSaveBadgeStyle(style, profileUser.id, config)}
        />
      ) : null}

      {view.showValueCards && ownerReady ? (
        <CollectionValue
          items={collectionItems}
          history={valueHistory}
          categories={categories}
          display={display}
          showValues={showsValues}
          onAddItem={() => setEditing({ kind: 'item', item: null })}
          onSelectCategory={selectCategory}
        />
      ) : null}

      <section className={css.shop} ref={shopRef}>
        <ProfileTabs tabs={shopTabs} current={tab} counts={counts} onSelect={selectTab} />
        <div className={css.panel}>{panels[tab]}</div>
      </section>

      {/* Trust rebuild 3-1: the reviews right after the listings */}
      {layoutOn ? (
        <section
          className={css.reviewsSection}
          ref={reviewsRef}
          aria-labelledby="profile-reviews-title"
        >
          <h2 className={css.reviewsTitle} id="profile-reviews-title">
            <FormattedMessage id="HeroDrop.profile.reviewsTitle" />
          </h2>
          <p className={css.reviewsNote}>
            <FormattedMessage id="HeroDrop.profile.reviewsNote" />
          </p>
          {/* CapeSwap Shelf shot reviews (22 features, 22): buyers' approved shelf photos */}
          <ShopShelfShots user={profileUser} />
          <ProfileReviews
            user={profileUser}
            reviews={reviews}
            queryReviewsError={queryReviewsError}
          />
        </section>
      ) : null}

      {/* Trust rebuild 3-4: each earned badge with its rule. Only the seller (isOwner waits for
          the page to mount) also sees the badges not earned yet, with their progress. Only the
          values the server job saved; nothing while there are none. */}
      {configCapeSwapTrust.switches?.badgeProgress === true ? (
        <SellerBadgeRules user={profileUser} className={css.badgeRules} showProgress={isOwner} />
      ) : null}

      {/* CapeSwap Block and report (22 features, 5): never on the member's own profile */}
      {profileUser?.id?.uuid ? (
        <ReportBlock
          className={css.reportBlock}
          type="user"
          targetId={profileUser.id.uuid}
          userId={profileUser.id.uuid}
          userName={profileUser.attributes?.profile?.displayName}
          showBlockedNote
        />
      ) : null}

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
          ) : editing.kind === 'value' ? (
            <ItemValueForm
              key={editing.item.id.uuid}
              item={editing.item}
              keepAllUpdated={keepAllUpdated}
              onSave={choice => handleSaveValue(editing.item, choice)}
              onCancel={closeEditor}
            />
          ) : (
            <CollectionItemForm
              key={editing.item?.id?.uuid || 'new'}
              item={editing.item}
              categories={categories}
              conditions={conditions}
              grades={grades}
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
  const familyMode = useFamilyMode();
  const [mounted, setMounted] = useState(false);
  // CapeSwap Shop makeover (22 features, 16): the banner is the shop's link preview picture
  const shopMakeoverOn = useFeature22('shopMakeover');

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

  // Fix round 2, fix 5: the tab is named after the page's heading, "@vaultkid | CapeSwap".
  // Link previews keep "@vaultkid on CapeSwap".
  const name = formatSellerName(displayName);
  const marketplaceName = config.marketplaceName;
  const sharingTitle = intl.formatMessage(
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
  // User friction #19: Family Mode hides mature items in someone else's collection too (the owner
  // always sees their own)
  const collectionItems =
    isOwner && ownCollectionLoaded
      ? ownCollectionItems
      : withoutFamilyHidden(publicCollectionItems, familyMode);
  const description = previewDescription(intl, profileUser, shownReviews, name, marketplaceName);
  const images = previewImages(profileUser, shopMakeoverOn);

  return (
    <Page
      scrollingDisabled={scrollingDisabled}
      title={name}
      description={description}
      socialSharing={{
        title: sharingTitle,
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
        name: sharingTitle,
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
  onRefreshValues: (config, items) => dispatch(refreshCollectionValues(config, items)),
  onSaveItemValue: params => dispatch(saveItemValue(params)),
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
