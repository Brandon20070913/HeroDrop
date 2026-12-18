import React, { useEffect, useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useHistory } from 'react-router-dom';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { useEstimateFormatter } from '../../context/displayCurrencyContext';
import { PRICE_MARK } from '../../util/displayCurrency';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import { types as sdkTypes } from '../../util/sdkLoader';
import { createSlug } from '../../util/urlHelpers';
import { formatSellerName, getPlaceholderTintIndex } from '../../util/heroDropListing';
import {
  getDirectBuyValues,
  groupCartBySeller,
  isListingGone,
  sellerGroupTotals,
} from '../../util/heroDropCart';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { getListingsById } from '../../ducks/marketplaceData.duck';
import { initializeCardPaymentData } from '../../ducks/stripe.duck';
import {
  clearCartError,
  removeFromCart,
  selectCartError,
  selectCartIds,
} from '../../ducks/cart.duck';
import { selectGuestCartLoaded } from '../../ducks/guestCart.duck';

import {
  AspectRatioWrapper,
  LayoutSingleColumn,
  NamedLink,
  Page,
  ResponsiveImage,
} from '../../components';
import { getListingCardTranslations } from '../../components/ListingCard/ListingCard.helpers';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
// The item page's own "Buy now" handler. The cart uses the very same one.
import { handleSubmit as startCheckout } from '../ListingPage/ListingPage.shared';

import { loadCartListingsThunk } from './CartPage.duck';
import { CartShelfBudget } from '../../components/CapeSwapFirsts/ShelfBudget';
import { useFirstsPrice } from '../../components/CapeSwapFirsts/firstsPrice';
import { useShelfBudget } from '../../util/capeswapShelfBudget';

import { useFeature22 } from '../../util/capeswapFeatures22';
import { useMountedBeforePaint } from '../../util/capeswapSafety';
import { runningSaleOf } from '../../util/capeswapDeals';
import { bundleBuyValues, bundleForGroup } from '../../util/capeswapBundles';

import { useBuyingClosed } from '../../util/capeswapLaunchMode';
import BuyingClosedNote from '../../components/CapeSwapLaunchMode/BuyingClosedNote';

import css from './CartPage.module.css';

const { UUID, Money } = sdkTypes;

/**
 * CapeSwap (fix #14): one line under a seller's group, "2 items: $300 plus $32 shipping.
 * Subtotal $332". Each item is still paid for on its own; this only adds them up.
 */
const GroupTotals = props => {
  const { totals, intl } = props;
  const price = useFirstsPrice(intl);
  if (!totals) {
    return null;
  }
  const { count, itemsCents, shippingCents, shipsCount, currency } = totals;
  // User friction #16: amounts are left as they are by the browser's translator
  const money = cents => <span translate="no">{price(new Money(cents, currency))}</span>;
  const values = {
    count,
    items: money(itemsCents),
    shipping: money(shippingCents),
    total: money(itemsCents + shippingCents),
  };
  const id =
    shipsCount === 0
      ? 'HeroDrop.cart.page.groupTotalNoShipping'
      : shippingCents === 0
      ? 'HeroDrop.cart.page.groupTotalFreeShipping'
      : 'HeroDrop.cart.page.groupTotal';
  return (
    <p className={css.groupTotals} data-testid="cart-group-totals">
      <FormattedMessage id={id} values={values} />
    </p>
  );
};

/**
 * CapeSwap Bundle and save (22 features, 7): under a seller's group, what buying its items in
 * one order would cost, with a button that takes them all to checkout together. The price
 * here is only shown; the checkout's own lines come from the server.
 */
const BundleOffer = props => {
  const { offer, onBuy, intl } = props;
  const price = useFirstsPrice(intl);
  if (!offer) {
    return null;
  }
  const money = cents => <span translate="no">{price(new Money(cents, offer.currency))}</span>;
  return (
    <div className={css.bundle} data-testid="cart-bundle">
      <p className={css.bundleText}>
        <strong>
          <FormattedMessage
            id="HeroDrop.bundle.cart.title"
            values={{ count: offer.count, saving: money(offer.savingCents) }}
          />
        </strong>{' '}
        <FormattedMessage
          id={
            offer.shippingCents === 0
              ? 'HeroDrop.bundle.cart.textFreeShipping'
              : 'HeroDrop.bundle.cart.text'
          }
          values={{
            items: money(offer.itemsCents - offer.discountCents),
            shipping: money(offer.shippingCents),
            total: money(offer.totalCents),
          }}
        />
      </p>
      <button type="button" className={css.buyNow} onClick={() => onBuy(offer)}>
        <FormattedMessage id="HeroDrop.bundle.cart.button" />
      </button>
    </div>
  );
};

// How long a "could not update" note stays on the page
const ERROR_SHOWN_MS = 8000;

/**
 * One item in the cart: photo, title, "Universe · Condition", the seller's name, the price,
 * "Buy now" and "Remove".
 */
const CartRow = props => {
  const {
    listing,
    isOwnListing,
    buyingClosed,
    onBuyNow,
    onRemove,
    config,
    routeConfiguration,
    intl,
    formatEstimate,
    sale,
  } = props;

  // The same texts and the same price display as on a listing card
  const {
    titlePlain,
    titleFormatted,
    showPrice,
    priceTooltip,
    priceMessage,
    metaLine,
    wasPrice,
    saleTagText,
  } = getListingCardTranslations(listing, config, intl, formatEstimate, { sale });
  const sellerName = formatSellerName(listing.author?.attributes?.profile?.displayName);

  const id = listing.id.uuid;
  const linkParams = { id, slug: createSlug(titlePlain) };
  const isGone = isListingGone(listing);
  // What the item page's "Buy now" would send to checkout, or null when the buyer has to
  // choose something on the item page first
  const buyValues = isGone || isOwnListing ? null : getDirectBuyValues(listing, config);

  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const firstImage = listing.images?.[0] || null;
  const variants = firstImage
    ? Object.keys(firstImage.attributes?.variants || {}).filter(k => k.startsWith(variantPrefix))
    : [];
  const tintClasses = [css.tintBlue, css.tintRed, css.tintYellow, css.tintPurple];
  const tintClass = tintClasses[getPlaceholderTintIndex(id)];

  return (
    <li className={classNames(css.row, { [css.rowGone]: isGone })} data-testid="cart-row">
      {/* The photo opens the listing on a click. The title next to it is the link that
          keyboards and screen readers use, so the same link is not read out twice. */}
      <Link
        className={css.photoLink}
        to={pathByRouteName('ListingPage', routeConfiguration, linkParams)}
        tabIndex={-1}
        aria-hidden="true"
      >
        <AspectRatioWrapper
          className={classNames(css.photoBox, tintClass)}
          width={aspectWidth}
          height={aspectHeight}
        >
          {firstImage ? (
            <ResponsiveImage
              rootClassName={css.photo}
              alt=""
              image={firstImage}
              variants={variants}
              sizes="96px"
            />
          ) : null}
        </AspectRatioWrapper>
      </Link>

      <div className={css.rowInfo}>
        <NamedLink className={css.rowTitle} name="ListingPage" params={linkParams}>
          {titleFormatted}
        </NamedLink>
        {metaLine ? <p className={css.rowMeta}>{metaLine}</p> : null}
        {sellerName ? (
          <p className={css.rowSeller} translate="no">
            {sellerName}
          </p>
        ) : null}
      </div>

      {showPrice && priceMessage ? (
        <p className={css.rowPrice} title={priceTooltip}>
          {priceMessage}
          {wasPrice ? (
            <>
              {' '}
              <s className={css.wasPrice} translate="no" {...PRICE_MARK}>
                {wasPrice}
              </s>{' '}
              <span className={css.saleTag}>{saleTagText}</span>
            </>
          ) : null}
        </p>
      ) : (
        <span className={css.rowPrice} />
      )}

      <div className={css.rowActions}>
        {isGone ? (
          <span className={css.sold} data-testid="cart-sold">
            <FormattedMessage id="HeroDrop.cart.page.sold" />
          </span>
        ) : isOwnListing ? (
          <span className={css.rowNote}>
            <FormattedMessage id="HeroDrop.cart.page.ownListing" />
          </span>
        ) : buyingClosed ? null : buyValues ? (
          // (no Buy button while the launch switch keeps buying closed; the note at the top
          // of the cart says when it opens)
          <button
            type="button"
            className={css.buyNow}
            onClick={() => onBuyNow(listing, buyValues)}
            aria-label={intl.formatMessage(
              { id: 'HeroDrop.cart.page.buyNowLabel' },
              { title: titlePlain }
            )}
          >
            <FormattedMessage id="HeroDrop.cart.page.buyNow" />
          </button>
        ) : (
          <NamedLink
            className={css.buyNow}
            name="ListingPage"
            params={linkParams}
            ariaLabel={intl.formatMessage(
              { id: 'HeroDrop.cart.page.chooseOptionsLabel' },
              { title: titlePlain }
            )}
          >
            <FormattedMessage id="HeroDrop.cart.page.chooseOptions" />
          </NamedLink>
        )}
        <button
          type="button"
          className={css.remove}
          onClick={() => onRemove(id)}
          aria-label={intl.formatMessage(
            { id: 'HeroDrop.cart.page.removeLabel' },
            { title: titlePlain }
          )}
        >
          <FormattedMessage id="HeroDrop.cart.page.remove" />
        </button>
      </div>
    </li>
  );
};

/**
 * HeroDrop: the cart page. A list of the items the visitor plans to buy, in groups by seller, the
 * item added last first. It is open to everyone: for a visitor who is not signed in, it shows the
 * cart kept in this browser, with a line saying so.
 *
 * The cart is only a list. Every item has its own "Buy now" button, which starts the normal
 * checkout for that one item, the very same way the item page's "Buy now" button does. Nothing
 * is paid for together and nothing is reserved.
 *
 * - An item that sold, or that its seller closed, stays in the list as "Sold" with no "Buy now".
 * - An item that was deleted cannot be shown. A note says how many are missing and offers to
 *   take them out of the cart.
 *
 * The server draws every page as signed out, and it cannot read the cart kept in the browser,
 * so what it sends is the visitor's page with "Loading your cart". The browser's first draw
 * has to be the same as the server's, or React throws the server's page away and draws it
 * again (errors 418 and 423 in the browser console). A signed-in browser already knows the
 * member and their cart on that first draw, so everything that depends on who is signed in
 * waits for `mounted`: the "kept in this browser" line, the shelf budget, the empty cart and
 * the reminder line. The member's own page takes the visitor's place before anything is
 * painted.
 *
 * @component
 * @returns {JSX.Element} the page
 */
export const CartPage = () => {
  const shopSalesOn = useFeature22('shopSales');
  const bundlesOn = useFeature22('bundles');
  const cartReminderOn = useFeature22('cartReminder');
  // False on the server and on the browser's first draw (see above)
  const mounted = useMountedBeforePaint();
  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  const intl = useIntl();
  const dispatch = useDispatch();
  const history = useHistory();
  // HeroDrop display currency: gives an estimate when the visitor picked another currency
  const formatEstimate = useEstimateFormatter(intl);
  // CapeSwap Shelf Budget (11): the signed-in buyer's monthly budget and what's left
  const shelfBudget = useShelfBudget();

  const scrollingDisabled = useSelector(isScrollingDisabled);
  // CapeSwap launch switch (LAUNCH_MODE): while buying is closed the cart is a list only
  const buyingClosed = useBuyingClosed();
  const currentUserId = useSelector(state => state.user.currentUser?.id?.uuid);
  const isAuthenticated = useSelector(state => state.auth.isAuthenticated);
  const isGuest = !isAuthenticated && !currentUserId;
  // What a draw may show: the first one is the server's, which knows nobody
  const drawAsGuest = !mounted || isGuest;
  const guestCartLoaded = useSelector(selectGuestCartLoaded);
  const cartIds = useSelector(selectCartIds);
  const cartError = useSelector(selectCartError);
  const { loadInProgress, loadError, loaded, askedIds, listingIds } = useSelector(
    state => state.CartPage
  );
  // The listings with their seller, photo and stock put back together. Done only when the
  // loaded data changes, not on every redraw.
  const entities = useSelector(state => state.marketplaceData.entities);
  const listings = useMemo(
    () => getListingsById({ marketplaceData: { entities } }, listingIds.map(id => new UUID(id))),
    [entities, listingIds]
  );

  useEffect(() => {
    if (!cartError) {
      return undefined;
    }
    const timer = window.setTimeout(() => dispatch(clearCartError()), ERROR_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [cartError, dispatch]);

  // Items that came into the cart after it was loaded: a signed-out visitor's cart, which the
  // server cannot see, or items moved into the account just after logging in
  const newIds = cartIds.filter(id => !askedIds.includes(id));
  const newKey = newIds.join(',');
  const isFirstRun = useRef(true);
  useEffect(() => {
    // The page's own data loading handles the first load
    if (isFirstRun.current) {
      isFirstRun.current = false;
      return;
    }
    if (newKey && loaded && !loadInProgress && !loadError) {
      dispatch(loadCartListingsThunk({ ids: cartIds, config }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newKey, loaded, loadInProgress, loadError]);

  // The browser's cart is not read yet, or new items are on their way. On the first draw the
  // cart is not known at all, as on the server.
  const isWaiting = !loadError && (!mounted || (isGuest && !guestCartLoaded) || newIds.length > 0);
  const isReady = loaded && !loadError;
  // An item leaves the page the moment "Remove" is clicked: only what is in the cart is shown
  const groups = groupCartBySeller(cartIds, listings);
  const shownCount = groups.reduce((sum, g) => sum + g.listings.length, 0);
  // In the cart, asked for, and not readable: deleted since it was added
  const goneIds = askedIds.filter(id => cartIds.includes(id) && !listingIds.includes(id));
  const isEmpty =
    isReady && !loadInProgress && !isWaiting && shownCount === 0 && goneIds.length === 0;
  const showLoading = (loadInProgress && !loaded) || (isWaiting && shownCount === 0);

  const onBuyNow = (listing, values) => {
    const submit = startCheckout({
      history,
      params: { id: listing.id.uuid },
      getListing: () => listing,
      callSetInitialValues: (setInitialValuesFn, initialValues, saveToSessionStorage) =>
        dispatch(setInitialValuesFn(initialValues, saveToSessionStorage)),
      onInitializeCardPaymentData: () => dispatch(initializeCardPaymentData()),
      routes: routeConfiguration,
    });
    submit(values);
  };
  const onRemove = id => dispatch(removeFromCart([id]));
  // CapeSwap Shop sales (22 features, 14): a running sale's price, the old one crossed out
  const saleOf = l => (shopSalesOn && !isListingGone(l) ? runningSaleOf(l) : null);

  const title = intl.formatMessage({ id: 'HeroDrop.cart.page.title' });
  const schemaTitle = intl.formatMessage(
    { id: 'HeroDrop.cart.page.schemaTitle' },
    { marketplaceName: config.marketplaceName }
  );

  return (
    <Page title={schemaTitle} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <div className={css.heading}>
            <h1 className={css.title}>{title}</h1>
            {isReady && shownCount > 0 ? (
              <p className={css.count}>
                <FormattedMessage id="HeroDrop.cart.page.count" values={{ count: shownCount }} />
              </p>
            ) : null}
          </div>

          {/* (only with items in the cart, drawn when the count is, like the count above) */}
          {buyingClosed && isReady && shownCount > 0 ? (
            <BuyingClosedNote place="cart" className={css.buyingClosed} />
          ) : null}

          <p className={css.note}>
            <svg
              className={css.noteIcon}
              width="18"
              height="18"
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5.5M12 7.6v.4" />
            </svg>
            <span>
              <FormattedMessage id="HeroDrop.cart.page.note" />
              {drawAsGuest ? (
                <>
                  {' '}
                  <FormattedMessage id="HeroDrop.cart.page.guestNote" />
                </>
              ) : null}
            </span>
          </p>

          {mounted ? <CartShelfBudget budget={shelfBudget} /> : null}

          {showLoading ? (
            <p className={css.status} role="status">
              <FormattedMessage id="HeroDrop.cart.page.loading" />
            </p>
          ) : null}

          {loadError ? (
            <p className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.cart.page.error" />
            </p>
          ) : null}

          {cartError ? (
            <p className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.cart.error.save" />
            </p>
          ) : null}

          {isReady && goneIds.length > 0 ? (
            <div className={css.gone}>
              <p className={css.goneText}>
                <FormattedMessage id="HeroDrop.cart.page.gone" values={{ count: goneIds.length }} />
              </p>
              <button
                type="button"
                className={css.goneButton}
                onClick={() => dispatch(removeFromCart(goneIds))}
              >
                <FormattedMessage
                  id="HeroDrop.cart.page.goneClear"
                  values={{ count: goneIds.length }}
                />
              </button>
            </div>
          ) : null}

          {isEmpty ? (
            <div className={css.empty}>
              <h2 className={css.emptyTitle}>
                <FormattedMessage id="HeroDrop.cart.page.empty.title" />
              </h2>
              <p className={css.emptyText}>
                <FormattedMessage id="HeroDrop.cart.page.empty.text" />
              </p>
              <NamedLink className={css.emptyButton} name="SearchPage">
                <FormattedMessage id="HeroDrop.cart.page.empty.button" />
              </NamedLink>
            </div>
          ) : null}

          {isReady
            ? groups.map(group => {
                const sellerName = formatSellerName(group.seller?.attributes?.profile?.displayName);
                return (
                  <section
                    key={group.sellerId || 'unknown-seller'}
                    className={css.group}
                    data-testid="cart-group"
                  >
                    <h2 className={css.groupTitle}>
                      {sellerName ? (
                        <FormattedMessage
                          id="HeroDrop.cart.page.sellerHeading"
                          values={{ seller: sellerName }}
                        />
                      ) : (
                        <FormattedMessage id="HeroDrop.cart.page.sellerUnknown" />
                      )}
                    </h2>
                    <ul className={css.rows}>
                      {group.listings.map(l => (
                        <CartRow
                          key={l.id.uuid}
                          listing={l}
                          isOwnListing={!!currentUserId && l.author?.id?.uuid === currentUserId}
                          buyingClosed={buyingClosed}
                          onBuyNow={onBuyNow}
                          onRemove={onRemove}
                          config={config}
                          routeConfiguration={routeConfiguration}
                          intl={intl}
                          formatEstimate={formatEstimate}
                          sale={saleOf(l)}
                        />
                      ))}
                    </ul>
                    <GroupTotals
                      intl={intl}
                      totals={sellerGroupTotals(
                        group.listings,
                        l =>
                          !isListingGone(l) &&
                          !(currentUserId && l.author?.id?.uuid === currentUserId),
                        l => saleOf(l)?.priceCents ?? l.attributes.price.amount
                      )}
                    />
                    {/* CapeSwap Bundle and save (22 features, 7) */}
                    {bundlesOn && !buyingClosed ? (
                      <BundleOffer
                        intl={intl}
                        offer={bundleForGroup(group, {
                          config,
                          currentUserId,
                          salesOn: shopSalesOn,
                        })}
                        onBuy={offer => onBuyNow(offer.main, bundleBuyValues(offer))}
                      />
                    ) : null}
                  </section>
                );
              })
            : null}
          {/* CapeSwap Cart reminder email (22 features, 11): what to expect, and how to stop */}
          {cartReminderOn && mounted && !isGuest && groups?.length > 0 ? (
            <p className={css.reminderNote} data-testid="cart-reminder-note">
              <FormattedMessage
                id="HeroDrop.cartReminder.cartNote"
                values={{
                  link: (
                    <NamedLink name="CapeSwapEmailSettingsPage">
                      <FormattedMessage id="HeroDrop.cartReminder.cartNoteLink" />
                    </NamedLink>
                  ),
                }}
              />
            </p>
          ) : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CartPage;
