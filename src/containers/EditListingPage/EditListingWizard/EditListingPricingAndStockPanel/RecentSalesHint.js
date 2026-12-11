import React from 'react';

import { useConfiguration } from '../../../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import {
  rangeConditionLabel,
  useRangeText,
  useRecentSales,
} from '../../../../util/capeswapRecentSales';

import css from './RecentSalesHint.module.css';

/**
 * CapeSwap trust rebuild (1-7, shown in 4-4): under "You receive" on the price step, "In Very
 * Good, this item sold for $40 to $55 on CapeSwap in the last 90 days (6 sales)." The same range
 * as "usually sells for" on the listing page. Nothing until there are enough real sales.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.listingId the seller's own listing
 * @param {Object?} props.recentSales an answer already asked (tests); asked here otherwise
 * @returns {JSX.Element|null}
 */
const RecentSalesHint = props => {
  const { listingId } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const asked = useRecentSales(props.recentSales ? null : listingId);
  const answer = props.recentSales || asked;
  const rangeText = useRangeText(intl);
  const range = answer?.range;
  const condition = range ? rangeConditionLabel(range, intl, config?.listing?.listingFields) : null;
  if (!range || !condition) {
    return null;
  }
  return (
    <p className={css.hint} data-testid="capeswap-recent-sales-hint">
      <FormattedMessage
        id="HeroDrop.recentSales.sellHint"
        values={{
          condition,
          range: <strong className={css.strong}>{rangeText(range)}</strong>,
          days: answer.days,
          count: range.count,
        }}
      />
    </p>
  );
};

export default RecentSalesHint;
