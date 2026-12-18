import React, { useState } from 'react';
import { useLocation, useHistory } from 'react-router-dom';
import { compose } from 'redux';
import { connect, useDispatch } from 'react-redux';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';

import { FormattedMessage, intlShape, useIntl } from '../../util/reactIntl';
import { parse } from '../../util/urlHelpers';
import { getCurrentUserTypeRoles } from '../../util/userHelpers';
import {
  propTypes,
  DATE_TYPE_DATE,
  DATE_TYPE_DATETIME,
  LINE_ITEM_DAY,
  LINE_ITEM_HOUR,
  LISTING_UNIT_TYPES,
  STOCK_MULTIPLE_ITEMS,
  AVAILABILITY_MULTIPLE_SEATS,
  LINE_ITEM_FIXED,
} from '../../util/types';
import { subtractTime } from '../../util/dates';
import { formatSellerName, getPlaceholderTintIndex } from '../../util/heroDropListing';
import { createResourceLocatorString } from '../../util/routes';
import {
  TX_TRANSITION_ACTOR_CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER,
  resolveLatestProcessName,
  getProcess,
  isBookingProcess,
  isPurchaseProcess,
  isNegotiationProcess,
} from '../../transactions/transaction';

import { useNow, useOffersOn } from '../../util/capeswapOffers';
import { isUnpaidOfferStep } from '../../util/capeswapOffersCore';
import {
  UNFINISHED_VIEW,
  isShownUnfinishedCheckout,
  isNeverPaidCheckout,
  isUnfinishedCheckout,
  isUnfinishedView,
} from '../../util/capeswapUnfinishedCheckouts';

import { getMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { fetchCurrentUserNotifications } from '../../ducks/user.duck';
import {
  H2,
  NamedLink,
  NotificationBadge,
  Page,
  PaginationLinks,
  ResponsiveImage,
  TabNav,
  IconSpinner,
  TimeRange,
  UserBadges,
  UserDisplayName,
  LayoutSideNavigation,
} from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../../containers/NotFoundPage/NotFoundPage';
import InboxSearchForm from './InboxSearchForm/InboxSearchForm';

import { OfferRow } from '../../components/CapeSwapOffers';
import offersCss from '../../components/CapeSwapOffers/CapeSwapOffers.module.css';

import { stateDataShape, getStateData } from './InboxPage.stateData';
import { loadData } from './InboxPage.duck';
import SalesReport from './SalesReport';
import css from './InboxPage.module.css';

// Check if the transaction line-items use booking-related units
const getUnitLineItem = lineItems => {
  const unitLineItem = lineItems?.find(
    item => LISTING_UNIT_TYPES.includes(item.code) && !item.reversal
  );
  return unitLineItem;
};

// Booking data (start & end) are bit different depending on display times and
// if "end" refers to last day booked or the first exclusive day
const bookingData = (tx, lineItemUnitType, timeZone) => {
  // Attributes: displayStart and displayEnd can be used to differentiate shown time range
  // from actual start and end times used for availability reservation. It can help in situations
  // where there are preparation time needed between bookings.
  // Read more: https://www.sharetribe.com/api-reference/marketplace.html#bookings
  const { start, end, displayStart, displayEnd } = tx.booking.attributes;
  const bookingStart = displayStart || start;
  const bookingEndRaw = displayEnd || end;

  // LINE_ITEM_DAY uses exclusive end day, so we subtract one day from the end date
  const isDayBooking = [LINE_ITEM_DAY].includes(lineItemUnitType);
  const bookingEnd = isDayBooking
    ? subtractTime(bookingEndRaw, 1, 'days', timeZone)
    : bookingEndRaw;

  return { bookingStart, bookingEnd };
};

const BookingTimeInfoMaybe = props => {
  const { transaction, ...rest } = props;
  const processName = resolveLatestProcessName(transaction?.attributes?.processName);
  const process = getProcess(processName);
  const isInquiry = process.getState(transaction) === process.states.INQUIRY;

  if (isInquiry) {
    return null;
  }

  const hasLineItems = transaction?.attributes?.lineItems?.length > 0;
  const unitLineItem = hasLineItems
    ? transaction.attributes?.lineItems?.find(
        item => LISTING_UNIT_TYPES.includes(item.code) && !item.reversal
      )
    : null;

  const lineItemUnitType = unitLineItem ? unitLineItem.code : null;
  const dateType = [LINE_ITEM_HOUR, LINE_ITEM_FIXED].includes(lineItemUnitType)
    ? DATE_TYPE_DATETIME
    : DATE_TYPE_DATE;

  const timeZone = transaction?.listing?.attributes?.availabilityPlan?.timezone || 'Etc/UTC';
  const { bookingStart, bookingEnd } = bookingData(transaction, lineItemUnitType, timeZone);

  return (
    <TimeRange
      startDate={bookingStart}
      endDate={bookingEnd}
      dateType={dateType}
      timeZone={timeZone}
      {...rest}
    />
  );
};

// Build and push path string for routing - based on sort selection as selected in InboxSearchForm
const handleSortSelect = (tab, routeConfiguration, history) => urlParam => {
  const pathParams = {
    tab: tab,
  };
  const searchParams = {
    sort: urlParam,
  };

  const sortPath = createResourceLocatorString(
    'InboxPage',
    routeConfiguration,
    pathParams,
    searchParams
  );

  history.push(sortPath);
};

/**
 * The InboxItem component.
 *
 * @component
 * @param {Object} props
 * @param {TX_TRANSITION_ACTOR_CUSTOMER | TX_TRANSITION_ACTOR_PROVIDER} props.transactionRole - The transaction role
 * @param {propTypes.transaction} props.tx - The transaction
 * @param {intlShape} props.intl - The intl object
 * @param {stateDataShape} props.stateData - The state data
 * @returns {JSX.Element} inbox item component
 */
export const InboxItem = props => {
  const {
    transactionRole,
    tx,
    intl,
    stateData,
    isBooking,
    isPurchase,
    availabilityType,
    stockType = STOCK_MULTIPLE_ITEMS,
    hasNewMessage = false,
  } = props;
  const { customer, provider, listing } = tx;
  const {
    processName,
    processState,
    actionNeeded,
    isSaleNotification,
    isOrderNotification,
    isFinal,
  } = stateData;
  const isCustomer = transactionRole === TX_TRANSITION_ACTOR_CUSTOMER;

  const lineItems = tx.attributes?.lineItems;
  const hasPricingData = lineItems.length > 0;
  const unitLineItem = getUnitLineItem(lineItems);
  const quantity = hasPricingData && isPurchase ? unitLineItem.quantity.toString() : null;
  const showStock = stockType === STOCK_MULTIPLE_ITEMS || (quantity && unitLineItem.quantity > 1);
  const otherUser = isCustomer ? provider : customer;
  const isOtherUserBanned = otherUser.attributes.banned;
  // HeroDrop: names are written the same way as on the listing cards ("@name" for a handle).
  // A banned or deleted user gets the template's own wording.
  const otherUserName =
    !isOtherUserBanned && !otherUser.attributes.deleted
      ? formatSellerName(otherUser.attributes.profile?.displayName)
      : '';
  const otherUserDisplayName = otherUserName || <UserDisplayName user={otherUser} intl={intl} />;

  // User friction 46: the same dot for an order with a message the member hasn't seen yet
  const rowNotificationDot =
    isSaleNotification || isOrderNotification || hasNewMessage ? (
      <div className={css.notificationDot} />
    ) : null;

  // HeroDrop: the small square picture of the listing. It is decoration: the title is next to it.
  const firstImage = listing?.images?.length > 0 ? listing.images[0] : null;
  const thumbTints = [css.thumbTint0, css.thumbTint1, css.thumbTint2, css.thumbTint3];
  const thumbTint = thumbTints[getPlaceholderTintIndex(listing?.id?.uuid)];

  // HeroDrop: the day of the latest step of the order. The year shows once it is not this year.
  const lastTransitionedAt = tx.attributes?.lastTransitionedAt;
  const hasDate = lastTransitionedAt instanceof Date && !Number.isNaN(lastTransitionedAt.getTime());
  const isThisYear = hasDate && lastTransitionedAt.getFullYear() === new Date().getFullYear();
  const formattedDate = hasDate
    ? intl.formatDate(lastTransitionedAt, {
        month: 'short',
        day: 'numeric',
        ...(isThisYear ? {} : { year: 'numeric' }),
      })
    : null;

  const linkClasses = classNames(css.itemLink, {
    [css.bannedUserLink]: isOtherUserBanned,
  });
  const stateClasses = classNames(css.stateName, {
    [css.stateConcluded]: isFinal,
    [css.stateActionNeeded]: actionNeeded,
    [css.stateNoActionNeeded]: !actionNeeded,
  });

  return (
    <div className={css.item}>
      <NamedLink
        className={linkClasses}
        name={isCustomer ? 'OrderDetailsPage' : 'SaleDetailsPage'}
        params={{ id: tx.id.uuid }}
      >
        <div className={classNames(css.itemThumb, thumbTint)}>
          {firstImage ? (
            <ResponsiveImage
              rootClassName={css.itemThumbImage}
              alt=""
              image={firstImage}
              variants={['square-small', 'square-small2x']}
              sizes="56px"
            />
          ) : null}
        </div>
        <div className={css.itemText}>
          <div className={css.itemTitle}>{listing?.attributes?.title}</div>
          <div className={css.itemUsername}>
            <span className={css.itemUsernameText} translate="no">
              {otherUserDisplayName}
            </span>
            {/* HeroDrop: the Trusted Seller badge, after the name of the seller of an order */}
            {isCustomer ? <UserBadges user={otherUser} size="inbox" showPremium={false} /> : null}
          </div>
          <div className={css.itemDetails}>
            {isBooking ? (
              <BookingTimeInfoMaybe transaction={tx} />
            ) : isPurchase && hasPricingData && showStock ? (
              <FormattedMessage id="InboxPage.quantity" values={{ quantity }} />
            ) : null}
          </div>
          {availabilityType == AVAILABILITY_MULTIPLE_SEATS && unitLineItem?.seats ? (
            <div className={css.itemSeats}>
              <FormattedMessage id="InboxPage.seats" values={{ seats: unitLineItem.seats }} />
            </div>
          ) : null}
          <div className={css.itemState}>
            <div className={stateClasses}>
              <FormattedMessage
                id={`InboxPage.${processName}.${processState}.status`}
                values={{ transactionRole }}
              />
            </div>
          </div>
        </div>
        <div className={css.itemMeta}>
          {formattedDate ? (
            <time className={css.itemDate} dateTime={lastTransitionedAt.toISOString()}>
              {formattedDate}
            </time>
          ) : null}
          <div className={css.rowNotificationDot}>{rowNotificationDot}</div>
          {hasNewMessage ? (
            <span className={css.srOnly}>
              <FormattedMessage id="HeroDrop.inbox.newMessage" />
            </span>
          ) : null}
        </div>
      </NamedLink>
    </div>
  );
};

/**
 * The InboxPage component.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.currentUser - The current user
 * @param {boolean} props.fetchInProgress - Whether the fetch is in progress
 * @param {propTypes.error} props.fetchOrdersOrSalesError - The fetch orders or sales error
 * @param {propTypes.pagination} props.pagination - The pagination object
 * @param {Object} props.params - The params object
 * @param {string} props.params.tab - The tab
 * @param {number} props.providerNotificationCount - The provider notification count
 * @param {number} props.customerNotificationCount - The customer notification count
 * @param {Object} props.unreadChatIds - { order, sale }: orders with a new message (user friction 46)
 * @param {number} props.unfinishedCount - Pre-launch fix 1: the buyer's unfinished checkouts (payments that expired in the last 24 hours)
 * @param {boolean} props.scrollingDisabled - Whether scrolling is disabled
 * @param {Array<propTypes.transaction>} props.transactions - The transactions array
 * @param {Object} props.intl - The intl object
 * @returns {JSX.Element} inbox page component
 */
export const InboxPageComponent = props => {
  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  const history = useHistory();
  const intl = useIntl();
  const location = useLocation();
  const {
    currentUser,
    fetchInProgress,
    fetchOrdersOrSalesError,
    pagination,
    params,
    providerNotificationCount = 0,
    customerNotificationCount = 0,
    offerNotificationCount = 0,
    unreadChatIds = null,
    unfinishedCount = 0,
    scrollingDisabled,
    transactions,
  } = props;
  const { tab } = params;
  // CapeSwap offers (Build 6, OFFERS): the Offers tab
  const offersOn = useOffersOn();
  const dispatch = useDispatch();
  const isOffers = tab === 'offers';
  const now = useNow(30000, isOffers);
  // Build 6B: the offer the seller just accepted that was paid at once (see reloadOffers)
  const [paidOfferId, setPaidOfferId] = useState(null);
  const validTab = tab === 'orders' || tab === 'sales' || isOffers;
  if (!validTab) {
    return <NotFoundPage staticContext={props.staticContext} />;
  }

  const { customer: isCustomerUserType, provider: isProviderUserType } = getCurrentUserTypeRoles(
    config,
    currentUser
  );

  const isOrders = tab === 'orders';
  const hasNoResults = !fetchInProgress && transactions.length === 0 && !fetchOrdersOrSalesError;
  // User friction X9: the stock tab names "As a customer" and "As a provider" (Console texts)
  // are replaced by plain ones, under new keys so the Console's old texts don't win.
  const ordersTitle = intl.formatMessage({ id: 'HeroDrop.inbox.ordersTitle' });
  const salesTitle = intl.formatMessage({ id: 'HeroDrop.inbox.salesTitle' });
  // Fix round 2, fix 5: "Inbox: Offers | CapeSwap", like the other two tabs
  const offersTitle = intl.formatMessage({ id: 'HeroDrop.routeTitle.inboxOffers' });
  const search = parse(location.search);
  // Pre-launch fix 1: a checkout that was started and never paid ("Payment expired") is not a
  // purchase. Purchases leaves these out; a small link under the list opens them
  // (?view=unfinished), for 24 hours after they expired.
  const isUnfinished = isOrders && isUnfinishedView(search);
  const title = isOffers
    ? offersTitle
    : isUnfinished
    ? intl.formatMessage({ id: 'HeroDrop.inbox.unfinished.pageTitle' })
    : isOrders
    ? ordersTitle
    : salesTitle;

  const pickType = lt => conf => conf.listingType === lt;
  const findListingTypeConfig = publicData => {
    const listingTypeConfigs = config.listing?.listingTypes;
    const { listingType } = publicData || {};
    const foundConfig = listingTypeConfigs?.find(pickType(listingType));
    return foundConfig;
  };
  // User friction 46: orders on this tab with a message the member hasn't seen yet
  const newMessageIds = (isOrders ? unreadChatIds?.order : unreadChatIds?.sale) || [];

  const toTxItem = tx => {
    // CapeSwap offers (Build 6): an offer that was not paid is not an order or a sale. It is
    // on the Offers tab (also if OFFERS was on once and is off now).
    if (isUnpaidOfferStep(tx?.attributes?.lastTransition)) {
      return null;
    }
    // Pre-launch fix 1: unfinished checkouts are rows of their own small list only, and only
    // for 24 hours
    if (isOrders && (isUnfinished ? !isShownUnfinishedCheckout(tx) : isUnfinishedCheckout(tx))) {
      return null;
    }
    // Fix round 2, fix 1: a checkout that was never paid is not a sale. (The list asks
    // Sharetribe without them; this keeps one out if it was already in the page's data.)
    if (!isOrders && isNeverPaidCheckout(tx)) {
      return null;
    }
    const transactionRole = isOrders ? TX_TRANSITION_ACTOR_CUSTOMER : TX_TRANSITION_ACTOR_PROVIDER;
    let stateData = null;
    try {
      stateData = getStateData({ transaction: tx, transactionRole, intl });
    } catch (error) {
      // If stateData is missing, omit the transaction from InboxItem list.
    }

    const publicData = tx?.listing?.attributes?.publicData || {};
    const foundListingTypeConfig = findListingTypeConfig(publicData);
    const { transactionType, stockType, availabilityType } = foundListingTypeConfig || {};
    const process = tx?.attributes?.processName || transactionType?.transactionType;
    const transactionProcess = resolveLatestProcessName(process);
    const isBooking = isBookingProcess(transactionProcess);
    const isPurchase = isPurchaseProcess(transactionProcess);
    const isNegotiation = isNegotiationProcess(transactionProcess);

    // Render InboxItem only if the latest transition of the transaction is handled in the `txState` function.
    return stateData ? (
      <li key={tx.id.uuid} className={css.listItem}>
        <InboxItem
          transactionRole={transactionRole}
          tx={tx}
          intl={intl}
          stateData={stateData}
          stockType={stockType}
          availabilityType={availabilityType}
          isBooking={isBooking}
          isPurchase={isPurchase}
          hasNewMessage={newMessageIds.includes(tx.id.uuid)}
        />
      </li>
    ) : null;
  };

  const hasOrderOrSaleTransactions = (tx, isOrdersTab, user) => {
    return isOrdersTab
      ? user?.id && tx && tx.length > 0 && tx[0].customer.id.uuid === user?.id?.uuid
      : user?.id && tx && tx.length > 0 && tx[0].provider.id.uuid === user?.id?.uuid;
  };
  const hasTransactions =
    !fetchInProgress && hasOrderOrSaleTransactions(transactions, isOrders, currentUser);

  const ordersTabMaybe = isCustomerUserType
    ? [
        {
          text: (
            <span>
              <FormattedMessage id="HeroDrop.inbox.ordersTab" />
              {customerNotificationCount > 0 ? (
                <NotificationBadge count={customerNotificationCount} />
              ) : null}
            </span>
          ),
          selected: isOrders,
          linkProps: {
            name: 'InboxPage',
            params: { tab: 'orders' },
          },
        },
      ]
    : [];

  const salesTabMaybe = isProviderUserType
    ? [
        {
          text: (
            <span>
              <FormattedMessage id="HeroDrop.inbox.salesTab" />
              {providerNotificationCount > 0 ? (
                <NotificationBadge count={providerNotificationCount} />
              ) : null}
            </span>
          ),
          selected: tab === 'sales',
          linkProps: {
            name: 'InboxPage',
            params: { tab: 'sales' },
          },
        },
      ]
    : [];

  // CapeSwap offers (Build 6): the tab is there while offers are on (and for anyone who is
  // already on it). Its number counts the offers that wait for this member.
  const offersTabMaybe =
    offersOn || isOffers
      ? [
          {
            text: (
              <span>
                <FormattedMessage id="HeroDrop.offers.inbox.tab" />
                {offerNotificationCount > 0 ? (
                  <NotificationBadge count={offerNotificationCount} />
                ) : null}
              </span>
            ),
            selected: isOffers,
            linkProps: {
              name: 'InboxPage',
              params: { tab: 'offers' },
            },
          },
        ]
      : [];

  const tabs = [...ordersTabMaybe, ...salesTabMaybe, ...offersTabMaybe];
  const reloadOffers = answer => {
    // Build 6B: the seller accepted and the buyer's saved card was charged. The offer is an
    // order now, so it leaves this list.
    if (answer?.autopay === 'paid' && answer.transactionId) {
      setPaidOfferId(answer.transactionId);
    }
    dispatch(loadData(params, location.search));
    dispatch(fetchCurrentUserNotifications());
  };

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled}>
      <LayoutSideNavigation
        sideNavClassName={css.navigation}
        topbar={
          <TopbarContainer
            mobileRootClassName={css.mobileTopbar}
            desktopClassName={css.desktopTopbar}
          />
        }
        sideNav={
          <>
            <H2 as="h1" className={css.title}>
              <FormattedMessage id="InboxPage.title" />
            </H2>
            <TabNav
              rootClassName={css.tabs}
              tabRootClassName={css.tab}
              tabs={tabs}
              ariaLabel={intl.formatMessage({ id: 'InboxPage.screenreader.sidenav' })}
            />{' '}
          </>
        }
        footer={<FooterContainer />}
      >
        {isUnfinished ? (
          <div className={css.unfinishedIntro}>
            <h2 className={css.unfinishedTitle}>
              <FormattedMessage id="HeroDrop.inbox.unfinished.title" />
            </h2>
            <p className={css.unfinishedNote}>
              <FormattedMessage id="HeroDrop.inbox.unfinished.note" />
            </p>
            <NamedLink className={css.unfinishedLink} name="InboxPage" params={{ tab: 'orders' }}>
              <FormattedMessage id="HeroDrop.inbox.unfinished.back" />
            </NamedLink>
          </div>
        ) : null}
        {isOffers || isUnfinished ? null : (
          <InboxSearchForm
            onSubmit={() => {}}
            onSelect={handleSortSelect(tab, routeConfiguration, history)}
            intl={intl}
            tab={tab}
            routeConfiguration={routeConfiguration}
            history={history}
          />
        )}
        {fetchOrdersOrSalesError ? (
          <p className={css.error}>
            <FormattedMessage id="InboxPage.fetchFailed" />
          </p>
        ) : null}
        {/* CapeSwap yearly sales report (fix #35): "Download 2026 sales (CSV)" */}
        {tab === 'sales' ? <SalesReport /> : null}
        {isOffers ? (
          <>
            {/* CapeSwap offers (Build 6): every offer the member made or got, with its
                countdown and its one-tap answers */}
            <p className={offersCss.intro}>
              <FormattedMessage id="HeroDrop.offers.inbox.intro" />
            </p>
            {paidOfferId ? (
              <p className={offersCss.paidNote} role="status">
                <FormattedMessage
                  id="HeroDrop.offers.inbox.paidNow"
                  values={{
                    link: (
                      <NamedLink
                        className={offersCss.link}
                        name="SaleDetailsPage"
                        params={{ id: paidOfferId }}
                      >
                        <FormattedMessage id="HeroDrop.offers.inbox.paidNowLink" />
                      </NamedLink>
                    ),
                  }}
                />
              </p>
            ) : null}
            <ul className={offersCss.list}>
              {fetchInProgress && transactions.length === 0 ? (
                <li className={css.listItemsLoading}>
                  <IconSpinner />
                </li>
              ) : (
                transactions.map(tx => (
                  <OfferRow
                    key={tx.id.uuid}
                    tx={tx}
                    role={
                      tx.customer?.id?.uuid === currentUser?.id?.uuid
                        ? TX_TRANSITION_ACTOR_CUSTOMER
                        : TX_TRANSITION_ACTOR_PROVIDER
                    }
                    now={now}
                    onChanged={reloadOffers}
                  />
                ))
              )}
              {hasNoResults ? (
                <li key="noResults" className={offersCss.empty}>
                  <FormattedMessage id="HeroDrop.offers.inbox.none" />
                </li>
              ) : null}
            </ul>
          </>
        ) : (
          <ul className={css.itemList}>
            {!fetchInProgress ? (
              transactions.map(toTxItem)
            ) : (
              <li className={css.listItemsLoading}>
                <IconSpinner />
              </li>
            )}
            {hasNoResults ? (
              <li key="noResults" className={css.noResults}>
                <FormattedMessage
                  id={
                    isUnfinished
                      ? 'HeroDrop.inbox.unfinished.none'
                      : isOrders
                      ? 'InboxPage.noOrdersFound'
                      : 'InboxPage.noSalesFound'
                  }
                />
              </li>
            ) : null}
          </ul>
        )}
        {(isOffers ? !fetchInProgress && transactions.length > 0 : hasTransactions) &&
        pagination &&
        pagination.totalPages > 1 ? (
          <PaginationLinks
            className={css.pagination}
            pageName="InboxPage"
            pagePathParams={params}
            pageSearchParams={search}
            pagination={pagination}
          />
        ) : null}
        {isOrders && !isUnfinished && !fetchInProgress && unfinishedCount > 0 ? (
          <p className={css.unfinishedLinkRow}>
            <NamedLink
              className={css.unfinishedLink}
              name="InboxPage"
              params={{ tab: 'orders' }}
              to={{ search: `?view=${UNFINISHED_VIEW}` }}
            >
              <FormattedMessage
                id="HeroDrop.inbox.unfinished.link"
                values={{ count: unfinishedCount }}
              />
            </NamedLink>
          </p>
        ) : null}
      </LayoutSideNavigation>
    </Page>
  );
};

const mapStateToProps = state => {
  const {
    fetchInProgress,
    fetchOrdersOrSalesError,
    pagination,
    transactionRefs,
    unfinishedCount,
  } = state.InboxPage;
  const {
    currentUser,
    currentUserSaleNotificationCount,
    currentUserOrderNotificationCount,
    currentUserOfferNotificationCount,
    unreadChatIds,
  } = state.user;
  return {
    currentUser,
    fetchInProgress,
    fetchOrdersOrSalesError,
    pagination,
    providerNotificationCount: currentUserSaleNotificationCount,
    customerNotificationCount: currentUserOrderNotificationCount,
    offerNotificationCount: currentUserOfferNotificationCount,
    unreadChatIds,
    unfinishedCount,
    scrollingDisabled: isScrollingDisabled(state),
    transactions: getMarketplaceEntities(state, transactionRefs),
  };
};

const InboxPage = compose(connect(mapStateToProps))(InboxPageComponent);

export default InboxPage;
