import React from 'react';
import { FormattedMessage, intlShape } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { LINE_ITEM_CAPESWAP_REWARDS, propTypes } from '../../util/types';

import css from './OrderBreakdown.module.css';

/**
 * CapeSwap Rewards (new 12, 12): the buyer's "CapeSwap Rewards -$3.10" line.
 *
 * The line exists only on an order where the buyer chose "Use my rewards", and only on the
 * buyer's side of it: CapeSwap pays it out of its own fee, never out of the seller's money. The
 * amount is the order's own line, as the server wrote it. An order that has the line always
 * shows it, so its total adds up.
 *
 * @component
 * @param {Object} props
 * @param {Array<propTypes.lineItem>} props.lineItems - The line items to render
 * @param {intlShape} props.intl - The intl object
 * @returns {JSX.Element|null}
 */
const LineItemCapeSwapRewardsMaybe = props => {
  const { lineItems, intl } = props;

  const rewardsLineItem = lineItems.find(
    item => item.code === LINE_ITEM_CAPESWAP_REWARDS && !item.reversal
  );

  return rewardsLineItem ? (
    <div className={css.lineItem}>
      <span className={css.itemLabel}>
        <FormattedMessage id="HeroDrop.new12.rewards.breakdownLine" />
      </span>
      <span className={css.itemValue} translate="no">
        {formatMoney(intl, rewardsLineItem.lineTotal)}
      </span>
    </div>
  ) : null;
};

export default LineItemCapeSwapRewardsMaybe;
