import React from 'react';

import { BOX, categoryHasBox } from '../../../util/capeswapCondition';
import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { matchedOnOf } from '../../../util/capeswapRecentSalesCore';
import { saleConditionLabel } from '../../../util/capeswapRecentSales';
import { useFirstsPrice } from '../../../components/CapeSwapFirsts/firstsPrice';

import css from './RecentSalesTable.module.css';

const { Money } = sdkTypes;

// The day as the server sent it (a calendar day), never moved by the visitor's time zone
const dayText = (intl, day) =>
  intl.formatDate(`${day}T12:00:00Z`, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

/**
 * CapeSwap trust rebuild (1-7): "Recent sales on CapeSwap", the same item's completed sales in
 * the last 90 days, newest first: date sold, condition, box and price. Hidden with fewer than 3
 * sales. Nothing about who sold or bought.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.recentSales from useRecentSales
 * @param {Object?} props.publicData the listing's public data (what the item was matched on)
 * @param {Array<Object>?} props.listingFields config.listing.listingFields
 * @returns {JSX.Element|null}
 */
const RecentSalesTable = props => {
  const { recentSales, publicData, listingFields } = props;
  const intl = useIntl();
  const priceText = useFirstsPrice(intl);
  const rows = recentSales?.sales || [];
  if (rows.length === 0) {
    return null;
  }
  const { count, days } = recentSales;
  const matchedOn = matchedOnOf(publicData);
  const notGiven = intl.formatMessage({ id: 'HeroDrop.recentSales.notGiven' });
  // An item without a box (comics): no Box column
  const showBox = categoryHasBox(publicData);

  return (
    <section
      id="recent-sales"
      className={css.root}
      aria-labelledby="recent-sales-title"
      data-testid="capeswap-recent-sales"
    >
      <h2 id="recent-sales-title" className={css.title}>
        <FormattedMessage id="HeroDrop.recentSales.title" />
      </h2>
      <p className={css.intro}>
        <FormattedMessage id="HeroDrop.recentSales.intro" values={{ count, days }} />
      </p>
      {matchedOn.length > 0 ? (
        <p className={css.matched}>
          <FormattedMessage
            id="HeroDrop.recentSales.matchedOn"
            values={{ item: matchedOn.join(' · ') }}
          />
        </p>
      ) : null}
      <div className={css.tableWrap}>
        <table className={css.table}>
          <thead>
            <tr>
              <th scope="col">
                <FormattedMessage id="HeroDrop.recentSales.column.date" />
              </th>
              <th scope="col">
                <FormattedMessage id="HeroDrop.recentSales.column.condition" />
              </th>
              {showBox ? (
                <th scope="col">
                  <FormattedMessage id="HeroDrop.recentSales.column.box" />
                </th>
              ) : null}
              <th scope="col" className={css.priceCell}>
                <FormattedMessage id="HeroDrop.recentSales.column.price" />
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((sale, i) => {
              const facts = sale.facts || {};
              const condition = saleConditionLabel(facts, intl, listingFields) || notGiven;
              const box = BOX.includes(facts.box)
                ? intl.formatMessage({ id: `HeroDrop.condition.box.${facts.box}` })
                : notGiven;
              return (
                <tr key={`${sale.soldOn}-${i}`}>
                  <td>{dayText(intl, sale.soldOn)}</td>
                  <td>{condition}</td>
                  {showBox ? <td>{box}</td> : null}
                  <td className={css.priceCell}>{priceText(new Money(sale.amount, 'USD'))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {count > rows.length ? (
        <p className={css.footnote}>
          <FormattedMessage id="HeroDrop.recentSales.newestOnly" values={{ shown: rows.length }} />
        </p>
      ) : null}
      <p className={css.footnote}>
        <FormattedMessage id="HeroDrop.recentSales.footnote" />
      </p>
    </section>
  );
};

export default RecentSalesTable;
