import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import configBuying from '../../config/configCapeSwapBuying';
import { useConfiguration } from '../../context/configurationContext';
import { useIntl } from '../../util/reactIntl';
import { useBuying } from '../../util/capeswapBuying';
import { useFamilyMode } from '../../util/capeswapFamilyMode';
import * as klarnaCore from '../../util/capeswapKlarnaCore';
import { askWallet } from '../../util/capeswapWallets';
import { canBeAddedToCart } from '../../util/heroDropCart';
import { STRIPE_JS_LOADED_EVENT } from '../../util/includeScripts';

import IconCard from '../PaymentMethodPicker/IconCard/IconCard';

import { ApplePayMark, GooglePayMark, KlarnaMark } from './paymentMarks';
import css from './PaymentIcons.module.css';

// IconCard's own names, where they differ from the ones used here
const ICON_CARD_BRAND = { discover: 'discovery' };
const MARKS = { applePay: ApplePayMark, googlePay: GooglePayMark, klarna: KlarnaMark };

/**
 * Would checkout offer Klarna for this item? Checkout's own rule, asked for the item's price and
 * for the price with shipping: both have to fit, because the order's total isn't known yet.
 */
const klarnaFitsListing = ({ listing, on, familyMode }) => {
  const { price, publicData = {} } = listing?.attributes || {};
  const shipping = Number(publicData.shippingPriceInSubunitsOneItem) || 0;
  const fits = totalInCents =>
    klarnaCore.klarnaFits({
      on,
      currency: price?.currency,
      totalInCents,
      deliveryMethod: publicData.shippingEnabled === false ? 'pickup' : 'shipping',
      familyMode,
    }).ok;
  return !!price && fits(price.amount) && fits(price.amount + shipping);
};

/**
 * CapeSwap (Rival Radar, finding 17): the payment methods checkout takes, as small icons right
 * under "Add to cart" on the item page.
 *
 * An icon shows only for what the buyer really gets at checkout:
 * - Cards: the brands the card form takes (configCapeSwapBuying.js, paymentIcons.cards).
 * - Apple Pay or Google Pay: while the wallet button is on (CHECKOUT_WALLETS) and Stripe says
 *   that this browser has the wallet, the same question checkout's own button asks.
 * - Klarna: while it is on (CHECKOUT_KLARNA) and the item fits checkout's rule for it.
 *
 * Shown wherever "Add to cart" is: not on the visitor's own listing, nor on one that can't be
 * bought.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules for the list
 * @param {Object} props.listing the listing, loaded with its author and its stock
 * @returns {JSX.Element|null}
 */
const PaymentIcons = ({ className, listing }) => {
  const intl = useIntl();
  const { publishableKey, country } = useConfiguration()?.stripe || {};
  const walletsOn = useBuying('checkoutWallets');
  const klarnaOn = useBuying('checkoutKlarna');
  const familyMode = useFamilyMode();
  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated);
  const currentUserId = useSelector(state => state.user?.currentUser?.id?.uuid);
  const [mounted, setMounted] = useState(false);
  const [wallet, setWallet] = useState(null);

  const authorId = listing?.author?.id?.uuid;
  const price = listing?.attributes?.price;
  const isShown =
    canBeAddedToCart(listing) && !(mounted && !!currentUserId && currentUserId === authorId);
  // As with "Add to cart": until it is known who is looking, only the place is kept
  const isPending = !mounted || (isAuthenticated && !currentUserId);
  const asksWallet = isShown && !isPending && walletsOn;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!asksWallet) {
      return undefined;
    }
    let active = true;
    const ask = () =>
      askWallet({ publishableKey, country, price }).then(found => {
        if (active) {
          setWallet(found);
        }
      });
    // Stripe's script may still be on its way
    if (typeof window.Stripe === 'function') {
      ask();
    } else {
      window.addEventListener(STRIPE_JS_LOADED_EVENT, ask);
    }
    return () => {
      active = false;
      window.removeEventListener(STRIPE_JS_LOADED_EVENT, ask);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asksWallet, publishableKey, country, price?.amount, price?.currency]);

  if (!isShown) {
    return null;
  }
  const classes = classNames(css.root, className);
  if (isPending) {
    return <div className={classes} aria-hidden="true" />;
  }

  const methods = [
    ...configBuying.paymentIcons.cards,
    ...(klarnaFitsListing({ listing, on: klarnaOn, familyMode }) ? ['klarna'] : []),
    // Last, because Stripe's answer comes last: the icons before it don't move
    ...(walletsOn && wallet ? [wallet] : []),
  ];

  return (
    <ul
      className={classes}
      aria-label={intl.formatMessage({ id: 'HeroDrop.paymentIcons.label' })}
      data-testid="payment-icons"
    >
      {methods.map(method => {
        const Mark = MARKS[method];
        const name = intl.formatMessage({ id: `HeroDrop.paymentIcons.${method}` });
        return (
          <li key={method} className={css.item} title={name}>
            <span className={css.mark} aria-hidden="true">
              {Mark ? (
                <Mark className={css.icon} />
              ) : (
                <IconCard rootClassName={css.icon} brand={ICON_CARD_BRAND[method] || method} />
              )}
            </span>
            <span className={css.name}>{name}</span>
          </li>
        );
      })}
    </ul>
  );
};

export default PaymentIcons;
