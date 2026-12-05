import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { selectCartCount } from '../../ducks/cart.duck';

import { NamedLink } from '../../components';

import css from './CartLink.module.css';

/**
 * HeroDrop: the round cart button in the dark header. It opens the cart page.
 * When the cart has items, a small yellow circle at its top right shows how many.
 *
 * The number comes from the user data the site has loaded already, so the button makes no
 * server call of its own. A signed-out visitor who clicks it is sent to the sign-in page by the
 * cart page itself, and comes back to the cart after.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules for the button
 * @param {string?} props.id the link's id
 * @returns {JSX.Element} the cart button
 */
export const CartLink = props => {
  const { className, id } = props;
  const intl = useIntl();
  const count = useSelector(selectCartCount);

  // Like the other account links in the header, the number shows a moment after the page loads
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const shownCount = mounted ? count : 0;

  const label =
    shownCount > 0
      ? intl.formatMessage({ id: 'HeroDrop.cart.link.labelWithCount' }, { count: shownCount })
      : intl.formatMessage({ id: 'HeroDrop.cart.link.label' });

  return (
    <NamedLink
      id={id}
      className={classNames(css.root, className)}
      name="CartPage"
      ariaLabel={label}
      title={label}
    >
      <svg
        className={css.icon}
        width="20"
        height="20"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M3 4h2l2.5 11h11L21 7H6.5" />
        <circle cx="9.5" cy="19.5" r="1.5" />
        <circle cx="17" cy="19.5" r="1.5" />
      </svg>
      {shownCount > 0 ? (
        <span className={css.count} aria-hidden="true" data-testid="cart-count">
          {shownCount}
        </span>
      ) : null}
    </NamedLink>
  );
};

export default CartLink;
