import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import {
  BUNDLE_ITEMS_KEY,
  DEAL_KEY,
  SELLER_OFFER_LINES,
  bundleItemIdOf,
  isBundleItemCode,
} from '../../util/capeswapDeals';
import {
  LINE_ITEM_BUNDLE_DISCOUNT,
  LINE_ITEM_CREATOR_CODE,
  LINE_ITEM_SHOP_CODE,
  LINE_ITEM_SHOP_SALE,
  propTypes,
} from '../../util/types';

import css from './OrderBreakdown.module.css';

// What the server noted about the order's one discount: { kind, code?, percent? }. It is only
// read for the name of the line. The amount is always the order's own line.
const noteOf = protectedData => {
  const note = protectedData?.[DEAL_KEY];
  return note && typeof note === 'object' ? note : {};
};
const percentOf = note =>
  Number.isInteger(note.percent) && note.percent > 0 && note.percent <= 100 ? note.percent : 'none';
const codeOf = note =>
  typeof note.code === 'string' && /^[A-Z0-9]{1,32}$/.test(note.code) ? note.code : 'none';

/**
 * CapeSwap Bundle and save (22 features, 7): one line for every other item of a bundle, with
 * its title (from the server's note on the order) and its price.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {Object?} props.protectedData - The order's protected data
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element}
 */
export const LineItemBundleItemsMaybe = props => {
  const { lineItems, protectedData, intl } = props;
  const items = lineItems.filter(item => isBundleItemCode(item.code) && !item.reversal);
  const noted = protectedData?.[BUNDLE_ITEMS_KEY]?.items;
  const titleOf = id => {
    const entry = (Array.isArray(noted) ? noted : []).find(i => i?.id === id);
    return typeof entry?.title === 'string' && entry.title.trim() !== '' ? entry.title : null;
  };

  return items.length > 0 ? (
    <React.Fragment>
      {items.map((item, i) => {
        const title = titleOf(bundleItemIdOf(item.code));
        return (
          <div key={item.code} className={css.lineItem}>
            <span className={css.itemLabel}>
              {title || (
                <FormattedMessage id="HeroDrop.deals.breakdown.bundleItem" values={{ n: i + 2 }} />
              )}
            </span>
            <span className={css.itemValue} translate="no">
              {formatMoney(intl, item.lineTotal)}
            </span>
          </div>
        );
      })}
    </React.Fragment>
  ) : null;
};

const SELLER_OFFER_TEXT = {
  [LINE_ITEM_SHOP_SALE]: 'HeroDrop.deals.breakdown.sale',
  [LINE_ITEM_SHOP_CODE]: 'HeroDrop.deals.breakdown.shopCode',
  [LINE_ITEM_BUNDLE_DISCOUNT]: 'HeroDrop.deals.breakdown.bundleDiscount',
};

/**
 * CapeSwap deals (22 features, 7 and 14): the seller's own offer on an order: "Sale (20%
 * off)", "Code FIGUREFAN10" or "Bundle discount (10%)". The seller pays for it, so the line
 * is on both sides of the order.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {Object?} props.protectedData - The order's protected data
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element}
 */
export const LineItemSellerOfferMaybe = props => {
  const { lineItems, protectedData, intl } = props;
  const line = lineItems.find(item => SELLER_OFFER_LINES.includes(item.code) && !item.reversal);
  const note = noteOf(protectedData);

  return line ? (
    <div className={css.lineItem}>
      <span className={css.itemLabel}>
        <FormattedMessage
          id={SELLER_OFFER_TEXT[line.code]}
          values={{ percent: percentOf(note), code: codeOf(note) }}
        />
      </span>
      <span className={css.itemValue} translate="no">
        {formatMoney(intl, line.lineTotal)}
      </span>
    </div>
  ) : null;
};

/**
 * CapeSwap Creator codes (22 features, 28): the buyer's "Creator code CAPEFAN -$5.00" line.
 * It is only on the buyer's side: the money comes out of CapeSwap's fee.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {Object?} props.protectedData - The order's protected data
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element}
 */
export const LineItemCreatorCodeMaybe = props => {
  const { lineItems, protectedData, intl } = props;
  const line = lineItems.find(item => item.code === LINE_ITEM_CREATOR_CODE && !item.reversal);

  return line ? (
    <div className={css.lineItem}>
      <span className={css.itemLabel}>
        <FormattedMessage
          id="HeroDrop.deals.breakdown.creatorCode"
          values={{ code: codeOf(noteOf(protectedData)) }}
        />
      </span>
      <span className={css.itemValue} translate="no">
        {formatMoney(intl, line.lineTotal)}
      </span>
    </div>
  ) : null;
};
