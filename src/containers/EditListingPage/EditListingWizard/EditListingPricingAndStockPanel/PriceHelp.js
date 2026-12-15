import React, { useEffect, useState } from 'react';

import configFirsts from '../../../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoney } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { apiBaseUrl } from '../../../../util/api';
import { useFirst } from '../../../../util/capeswapFirsts';
import { retailCompare, showsRetailPercent } from '../../../../util/capeswapFirstsCore';
import { useAiFeatures } from '../../../../util/capeswapAi';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import { isRecentSalesOn } from '../../../../util/capeswapRecentSalesCore';
import { useRecentSales } from '../../../../util/capeswapRecentSales';
import { useReliability } from '../../../../util/capeswapSellerReliability';

import css from './EditListingPricingAndStockForm.module.css';

const { Money } = sdkTypes;

const usd = (intl, cents) => formatMoney(intl, new Money(cents, 'USD'));

/**
 * CapeSwap sales of this listing's item (same category, maker, line, item number and edition,
 * from "What is this item?"), from the server. Prices come only with 3 or more sales.
 */
const useItemSales = listingId => {
  const [state, setState] = useState({ status: listingId ? 'loading' : 'done', sales: null });
  useEffect(() => {
    if (!listingId || typeof window === 'undefined' || typeof window.fetch !== 'function') {
      setState({ status: 'done', sales: null });
      return undefined;
    }
    let active = true;
    setState({ status: 'loading', sales: null });
    window
      .fetch(`${apiBaseUrl()}/api/capeswap/price-help?listingId=${encodeURIComponent(listingId)}`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
      .then(res => (res.ok ? res.json() : null))
      .catch(() => null)
      .then(data => {
        if (active) {
          setState({ status: 'done', sales: data?.ok ? data.sales || null : null });
        }
      });
    return () => {
      active = false;
    };
  }, [listingId]);
  return state;
};

/**
 * "Released at $235 in 2024. This one is 15% above retail." while the seller types, when a
 * retail price was entered (Retail Check on). Null otherwise. Released more than 5 years ago,
 * or more than 300% above retail: only "Released at $1.50 in 1991." (like the listing page).
 */
const retailLineOf = (intl, values) => {
  const price = values?.price;
  const retail = values?.firstsRetailPrice;
  if (!(price instanceof Money) || !(retail instanceof Money)) {
    return null;
  }
  if (price.currency !== 'USD' || retail.currency !== 'USD') {
    return null;
  }
  const compare = retailCompare(price.amount, retail.amount, configFirsts.retailAboutPercent);
  if (!compare) {
    return null;
  }
  const year = `${values?.firstsReleaseYear || ''}`.trim();
  const hasYear = /^\d{4}$/.test(year);
  const showPercent = showsRetailPercent(compare, hasYear ? year : null, {
    maxYearsAgo: configFirsts.retailPercentMaxYearsAgo,
    maxPercent: configFirsts.retailPercentMax,
    thisYear: new Date().getFullYear(),
  });
  return (
    <p className={css.priceHelpLine}>
      <FormattedMessage
        id={hasYear ? 'HeroDrop.firsts.retail.released' : 'HeroDrop.firsts.retail.releasedNoYear'}
        values={{ retail: usd(intl, retail.amount), year }}
      />
      {showPercent ? (
        <>
          {' '}
          <FormattedMessage
            id={`HeroDrop.firsts.retail.${compare.kind}`}
            values={{ percent: intl.formatNumber(compare.percent) }}
          />
        </>
      ) : null}
    </p>
  );
};

/**
 * CapeSwap price help (fix #37 of the "50 fixes" job), on the price step:
 * - Retail Check: how the price compares with the retail price the seller entered,
 * - CapeSwap sales of the same item (as recent sale prices match it) once there are 3 or more: how many, the
 *   lowest, the highest and the middle price,
 * - otherwise, while the AI price estimate is on: a price range on request, always labeled
 *   "Estimate based on the item and condition. Not CapeSwap sales data yet."
 * While recent sale prices (1-7) are on, CapeSwap sales show once, under "You receive", with
 * the 1-7 rule (same item, same condition, last 90 days). This box then leaves its own sales
 * line out, and offers the AI's range only while there is no such range.
 * Nothing here changes the price.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.listingId
 * @param {Object} props.values the price form's values
 * @param {boolean} props.showRetail whether the retail fields are on this step
 * @returns {JSX.Element|null}
 */
const PriceHelp = props => {
  const { listingId, values, showRetail } = props;
  const intl = useIntl();
  const ai = useAiFeatures();
  const isRetailCheckOn = useFirst('retailCheck');
  const recentOn = isRecentSalesOn();
  // Seller reliability, Build 5: sales must match the category and title too
  const sameItemOn = useReliability('saleRecords');
  const itemSales = useItemSales(recentOn ? null : listingId);
  const recentSales = useRecentSales(recentOn ? listingId : null);
  const [estimate, setEstimate] = useState({ status: 'idle' });

  const sales = recentOn ? null : itemSales.sales;
  const hasSales = recentOn
    ? !!recentSales?.range
    : Number.isInteger(sales?.lowCents) && sales.count >= 3;
  const canEstimate = !!listingId && ai.priceEstimate && itemSales.status === 'done' && !hasSales;
  const retailLine = showRetail && isRetailCheckOn ? retailLineOf(intl, values) : null;

  const askEstimate = () => {
    setEstimate({ status: 'working' });
    postJson('/api/ai/price-estimate', { listingId }).then(data => {
      if (data && data.ok) {
        setEstimate(data.estimate ? { status: 'done', ...data.estimate } : { status: 'unsure' });
      } else {
        setEstimate({ status: 'error', error: data?.error });
      }
    });
  };

  const parts = [];
  if (hasSales && recentOn) {
    // Shown under "You receive" (RecentSalesHint)
  } else if (hasSales) {
    parts.push(
      <div key="sales">
        <p className={css.priceHelpLine}>
          <FormattedMessage
            id="HeroDrop.priceHelp.sales"
            values={{
              count: sales.count,
              low: usd(intl, sales.lowCents),
              high: usd(intl, sales.highCents),
              middle: usd(intl, sales.middleCents),
            }}
          />
        </p>
        <p className={css.priceHelpNote}>
          <FormattedMessage
            id={
              sameItemOn ? 'HeroDrop.priceHelp.salesNoteSameItem' : 'HeroDrop.priceHelp.salesNote'
            }
          />
        </p>
      </div>
    );
  } else if (ai.priceEstimate && listingId) {
    parts.push(
      <div key="estimate">
        {estimate.status === 'done' ? (
          <>
            <p className={css.priceHelpLine}>
              <FormattedMessage
                id="HeroDrop.priceHelp.estimate"
                values={{ low: usd(intl, estimate.lowCents), high: usd(intl, estimate.highCents) }}
              />
            </p>
            <p className={css.priceHelpNote}>
              <FormattedMessage id="HeroDrop.priceHelp.estimateLabel" />
            </p>
          </>
        ) : (
          <button
            type="button"
            className={css.priceHelpButton}
            onClick={askEstimate}
            disabled={!canEstimate || estimate.status === 'working'}
          >
            <FormattedMessage
              id={
                estimate.status === 'working'
                  ? 'HeroDrop.priceHelp.estimateWorking'
                  : 'HeroDrop.priceHelp.estimateButton'
              }
            />
          </button>
        )}
        <p className={css.priceHelpNote} role="status">
          {itemSales.status === 'loading' ? (
            <FormattedMessage id="HeroDrop.priceHelp.lookingForSales" />
          ) : estimate.status === 'unsure' ? (
            <FormattedMessage id="HeroDrop.priceHelp.estimateUnsure" />
          ) : estimate.status === 'error' ? (
            <FormattedMessage id={oneTapErrorId(estimate.error)} />
          ) : null}
        </p>
      </div>
    );
  }

  if (!retailLine && parts.length === 0) {
    return null;
  }

  return (
    <section className={css.priceHelp} aria-labelledby="price-help-title">
      <h3 id="price-help-title" className={css.priceHelpTitle}>
        <FormattedMessage id="HeroDrop.priceHelp.title" />
      </h3>
      {retailLine}
      {parts}
    </section>
  );
};

export default PriceHelp;
