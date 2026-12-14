import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { MAX_CART_ITEMS, canBeAddedToCart } from '../../util/heroDropCart';
import {
  CART_ERROR_LIMIT,
  addToCart,
  clearCartError,
  selectCartError,
  selectIsInCart,
} from '../../ducks/cart.duck';

import { NamedLink } from '../../components';

import css from './AddToCartButton.module.css';
import { EVENTS, trackEvent } from '../../util/capeswapAnalytics';

// How long a "could not add" note stays under the button
const ERROR_SHOWN_MS = 8000;

/**
 * HeroDrop: the "Add to cart" button on the item page, under "Buy now".
 * After a click it turns into "In cart" with a link to the cart page.
 *
 * The cart is only a list of items the buyer plans to buy. Adding an item pays for nothing and
 * reserves nothing.
 *
 * The button is left out for the visitor's own listing and for a listing that cannot be bought
 * (sold, closed, or without a "Buy now" button). It works the same for a visitor who is not
 * signed in: their cart is kept in this browser and moves to their account when they log in or
 * sign up.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules for the wrapper
 * @param {Object} props.listing the listing, loaded with its author and its stock
 * @returns {JSX.Element|null} the button, the "In cart" row, or nothing
 */
export const AddToCartButton = props => {
  const { className, listing } = props;

  const intl = useIntl();
  const dispatch = useDispatch();

  const listingId = listing?.id?.uuid;
  const isAuthenticated = useSelector(state => state.auth.isAuthenticated);
  const currentUserId = useSelector(state => state.user.currentUser?.id?.uuid);
  const isInCart = useSelector(state => selectIsInCart(state, listingId));
  const error = useSelector(selectCartError);
  const hasError = !!error && error.listingId === listingId;

  // Who is looking is only known for sure in the browser, so the button shows after the page
  // has loaded there. The owner of the listing never sees it flash by.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!hasError) {
      return undefined;
    }
    const timer = window.setTimeout(() => dispatch(clearCartError()), ERROR_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [hasError, dispatch]);

  const authorId = listing?.author?.id?.uuid;
  const isOwnListing = !!currentUserId && currentUserId === authorId;
  // Signed in, but the user data is still on its way: wait, so the owner is not offered the button
  const isUserPending = isAuthenticated && !currentUserId;

  // User friction #10: until it is known who is looking, the button's place is kept, so the page
  // doesn't jump down when it appears under "Buy now". Only for a listing that can be added.
  if (!mounted || isUserPending) {
    return listingId && canBeAddedToCart(listing) ? (
      <div className={classNames(css.root, className)} aria-hidden="true">
        <div className={css.placeholder} data-testid="add-to-cart-placeholder" />
      </div>
    ) : null;
  }
  if (!listingId || isOwnListing) {
    return null;
  }

  const classes = classNames(css.root, className);

  if (isInCart) {
    return (
      <div className={classes}>
        <div className={css.inCart} data-testid="in-cart">
          <span className={css.inCartText}>
            <svg
              className={css.check}
              width="18"
              height="18"
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            <FormattedMessage id="HeroDrop.cart.inCart" />
          </span>
          <NamedLink className={css.viewCart} name="CartPage">
            <FormattedMessage id="HeroDrop.cart.viewCart" />
          </NamedLink>
        </div>
      </div>
    );
  }

  if (!canBeAddedToCart(listing)) {
    return null;
  }

  const onClick = () => {
    dispatch(addToCart(listing));
    // CapeSwap (fix #46): the "Added to cart" analytics event
    trackEvent(EVENTS.addedToCart);
  };

  const errorMessage = hasError
    ? error.type === CART_ERROR_LIMIT
      ? intl.formatMessage({ id: 'HeroDrop.cart.error.limit' }, { max: MAX_CART_ITEMS })
      : intl.formatMessage({ id: 'HeroDrop.cart.error.save' })
    : null;

  return (
    <div className={classes}>
      <button type="button" className={css.button} onClick={onClick}>
        <FormattedMessage id="HeroDrop.cart.add" />
      </button>
      {errorMessage ? (
        <p className={css.error} role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
};

export default AddToCartButton;
