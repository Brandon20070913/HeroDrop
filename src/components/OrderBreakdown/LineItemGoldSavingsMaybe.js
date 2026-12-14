import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { getMoneyPercents } from '../../util/capeswapMoney';
import { LINE_ITEM_GOLD_SAVINGS, propTypes } from '../../util/types';

import css from './OrderBreakdown.module.css';

/**
 * CapeSwap Gold: the buyer's "Gold member savings (3%) -$3.15" line.
 *
 * The line exists only on an order a Gold member placed, and only on the buyer's side of it:
 * the savings come out of CapeSwap's fee, never out of the seller's money. The amount is the
 * order's own line, as the server wrote it. The percent in the name is the one in
 * config/configMoney.js.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element}
 */
const LineItemGoldSavingsMaybe = props => {
  const { lineItems, intl } = props;

  const savingsLineItem = lineItems.find(
    item => item.code === LINE_ITEM_GOLD_SAVINGS && !item.reversal
  );

  return savingsLineItem ? (
    <div className={css.lineItem}>
      <span className={css.itemLabel}>
        <FormattedMessage
          id="HeroDrop.money.breakdown.goldSavings"
          values={{ percent: getMoneyPercents().gold }}
        />
      </span>
      <span className={css.itemValue} translate="no">
        {formatMoney(intl, savingsLineItem.lineTotal)}
      </span>
    </div>
  ) : null;
};

export default LineItemGoldSavingsMaybe;
