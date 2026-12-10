import React from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { shopLookOf } from '../../util/capeswapShopMakeover';

import css from './CapeSwapShopMakeover.module.css';

/**
 * CapeSwap Shop makeover (22 features, 16): the seller's one-line notice on their shop, like
 * "New drops every Friday". Nothing shows when there is none.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.user the shop's seller
 * @returns {JSX.Element|null}
 */
const ShopNotice = ({ user }) => {
  const isOn = useFeature22('shopMakeover');
  const notice = isOn ? shopLookOf(user).notice : '';
  if (!notice) {
    return null;
  }
  return (
    <p className={css.notice}>
      <span className={css.noticeLabel}>
        <FormattedMessage id="HeroDrop.shop.noticeLabel" />
      </span>
      <span className={css.noticeText}>{notice}</span>
    </p>
  );
};

export default ShopNotice;
