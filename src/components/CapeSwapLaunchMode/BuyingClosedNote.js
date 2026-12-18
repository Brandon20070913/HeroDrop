/**
 * CapeSwap launch switch (LAUNCH_MODE): "Buying opens January 20", where a buy, checkout or
 * offer button would be while buying is closed (sellers_only).
 */
import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatBuyingOpens, useBuyingOpens } from '../../util/capeswapLaunchMode';

import css from './BuyingClosedNote.module.css';

/**
 * @component
 * @param {Object} props
 * @param {'item'|'cart'|'checkout'|'bar'} [props.place] where it stands: under the price on
 *   an item, at the top of the cart, instead of the checkout form, or in the phone's bottom bar
 * @param {string?} [props.className]
 * @returns {JSX.Element}
 */
const BuyingClosedNote = props => {
  const { place = 'item', className } = props;
  const intl = useIntl();
  const buyingOpens = useBuyingOpens();
  const date = formatBuyingOpens(intl, buyingOpens);
  const title = date ? (
    <FormattedMessage id="HeroDrop.launchMode.closed.title" values={{ date }} />
  ) : (
    <FormattedMessage id="HeroDrop.launchMode.closed.titleNoDate" />
  );

  if (place === 'bar') {
    return (
      <p className={classNames(css.bar, className)} role="status">
        {title}
      </p>
    );
  }

  const textId =
    place === 'cart'
      ? 'HeroDrop.launchMode.closed.cartText'
      : place === 'checkout'
      ? 'HeroDrop.launchMode.closed.checkoutText'
      : 'HeroDrop.launchMode.closed.itemText';
  const HeadingTag = place === 'checkout' ? 'h2' : 'p';

  return (
    <div className={classNames(css.root, className)} role="status">
      <HeadingTag className={css.title}>{title}</HeadingTag>
      <p className={css.text}>
        <FormattedMessage id={textId} />
      </p>
    </div>
  );
};

export default BuyingClosedNote;
