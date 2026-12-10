import React from 'react';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { rangeConditionLabel, useRangeText } from '../../../util/capeswapRecentSales';

import css from './RecentSalesLine.module.css';

/**
 * CapeSwap trust rebuild (1-7), by the price: "Very Good usually sells for $40 to $55 · See 6
 * recent sales". Without enough sales in this listing's condition, only the link to the table.
 * Nothing at all without enough sales of the item (the table is hidden then too).
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.recentSales from useRecentSales
 * @param {Array<Object>?} props.listingFields config.listing.listingFields
 * @returns {JSX.Element|null}
 */
const RecentSalesLine = props => {
  const { recentSales, listingFields } = props;
  const intl = useIntl();
  const rangeText = useRangeText(intl);
  const count = recentSales?.sales?.length > 0 ? recentSales.count : 0;
  if (!count) {
    return null;
  }
  const { range } = recentSales;
  const condition = range ? rangeConditionLabel(range, intl, listingFields) : null;
  const link = (
    <a className={css.link} href="#recent-sales">
      <FormattedMessage id="HeroDrop.recentSales.seeSales" values={{ count }} />
    </a>
  );
  return (
    <p className={css.root} data-testid="capeswap-recent-sales-line">
      {range && condition ? (
        <>
          <FormattedMessage
            id="HeroDrop.recentSales.usuallySells"
            values={{
              condition: <strong className={css.strong}>{condition}</strong>,
              range: <strong className={css.strong}>{rangeText(range)}</strong>,
            }}
          />
          <span className={css.dot} aria-hidden="true">
            {' · '}
          </span>
          {link}
        </>
      ) : (
        link
      )}
    </p>
  );
};

export default RecentSalesLine;
