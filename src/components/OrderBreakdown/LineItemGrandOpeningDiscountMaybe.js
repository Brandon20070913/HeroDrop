import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { LINE_ITEM_GRAND_OPENING_DISCOUNT, propTypes } from '../../util/types';

import css from './OrderBreakdown.module.css';

/**
 * HeroDrop: the buyer's "Grand opening discount -$15.00" line.
 *
 * The line exists only on an order that used the grand opening code, and only on the
 * buyer's side of it. The amount comes from the server.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element}
 */
const LineItemGrandOpeningDiscountMaybe = props => {
  const { lineItems, intl } = props;

  const discountLineItem = lineItems.find(
    item => item.code === LINE_ITEM_GRAND_OPENING_DISCOUNT && !item.reversal
  );

  return discountLineItem ? (
    <div className={css.lineItem}>
      <span className={css.itemLabel}>
        <FormattedMessage id="HeroDrop.promo.breakdown.discount" />
      </span>
      <span className={css.itemValue} translate="no">
        {formatMoney(intl, discountLineItem.lineTotal)}
      </span>
    </div>
  ) : null;
};

export default LineItemGrandOpeningDiscountMaybe;
