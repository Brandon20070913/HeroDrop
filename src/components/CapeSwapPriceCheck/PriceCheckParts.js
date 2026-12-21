import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { types as sdkTypes } from '../../util/sdkLoader';
import { stringify } from '../../util/urlHelpers';
import { saleConditionLabel } from '../../util/capeswapRecentSales';
import { priceCheckLabelOf } from '../../util/capeswapPriceCheck';
import { NamedLink } from '../../components';
import { useFirstsPrice } from '../CapeSwapFirsts/firstsPrice';

import css from './PriceCheckParts.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the small parts the listing page's panel and the
 * sell form's "Price it right" box share. Every number comes from the server's answer
 * (usePriceCheck in util/capeswapPriceCheck.js): completed CapeSwap sales, live CapeSwap
 * listings and this listing's own price changes. Nothing is estimated here.
 *
 * Prices follow the currency the visitor picked in the header, like the rest of the page.
 */

// The question a help link opens at, on the Customer Service page (configHeroDropHelp.js)
export const PRICE_CHECK_HELP_HASH = '#price-check';

// A calendar day as the server sent it, never moved by the visitor's time zone
const dayText = (intl, day, options) =>
  intl.formatDate(`${day}T12:00:00Z`, { timeZone: 'UTC', ...options });
const fullDay = { month: 'short', day: 'numeric', year: 'numeric' };
const monthOnly = { month: 'short', year: 'numeric' };

/**
 * Hook: US cents as a price in a sentence.
 *
 * @param {Object} intl
 * @returns {Function} (cents: number) => string
 */
export const usePriceCheckPrice = intl => {
  const priceText = useFirstsPrice(intl);
  return cents => priceText(new Money(cents, 'USD'));
};

/**
 * The one-line label by the price: "Price Check · In line with recent sales · 6 sales". The
 * label is never empty (Rival Radar fixes, round 1):
 *   - while the answer is on its way: "Checking CapeSwap sales…"
 *   - no sale of this item yet: "No past sales for this item yet. Prices will show here as
 *     sales happen."
 *   - 1 or 2 sales, too few to compare: "Not enough CapeSwap sales yet to compare"
 *   - the answer failed to load: nothing at all (PriceCheckSummary hides the whole block)
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.ready the server answered
 * @param {Object?} props.data from usePriceCheck
 * @param {number?} props.priceCents the price a buyer pays for the item now, in US cents
 * @param {string?} props.className
 * @returns {JSX.Element|null} nothing once the server answered that it has nothing to say
 */
export const PriceCheckLabel = props => {
  const { ready, data, priceCents, className } = props;
  if (ready && !data) {
    return null;
  }
  const label = priceCheckLabelOf(data, priceCents);
  const hasPastSales = (data?.lastSold || []).length > 0;
  const noneId = hasPastSales ? 'HeroDrop.priceCheck.notEnough' : 'HeroDrop.priceCheck.noSales';
  return (
    <p
      className={classNames(css.label, className)}
      aria-live="polite"
      data-testid="capeswap-price-check-label"
    >
      <span className={css.labelName}>
        <FormattedMessage id="HeroDrop.priceCheck.title" />
      </span>
      {!ready ? (
        <span className={css.labelNone} data-testid="capeswap-price-check-checking">
          <FormattedMessage id="HeroDrop.priceCheck.checking" />
        </span>
      ) : label ? (
        <>
          <strong className={css.labelText}>
            <FormattedMessage id={`HeroDrop.priceCheck.label.${label}`} />
          </strong>
          <span className={css.labelCount}>
            <FormattedMessage
              id="HeroDrop.priceCheck.labelCount"
              values={{ count: data.compare.count }}
            />
          </span>
        </>
      ) : (
        <span className={css.labelNone}>
          <FormattedMessage id={noneId} />
        </span>
      )}
    </p>
  );
};

/**
 * The numbers behind the label: the middle price, the lowest and the highest, how many sales
 * and between which months.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.compare { count, middle, low, high, from, to }
 * @param {boolean?} props.compact one line without the number of sales, for next to the label
 *   (which already says how many)
 * @returns {JSX.Element|null}
 */
export const PriceCheckStats = props => {
  const { compare, compact = false } = props;
  const intl = useIntl();
  const price = usePriceCheckPrice(intl);
  if (!compare) {
    return null;
  }
  const from = dayText(intl, compare.from, monthOnly);
  const to = dayText(intl, compare.to, monthOnly);
  const dates =
    from === to ? from : intl.formatMessage({ id: 'HeroDrop.priceCheck.dates' }, { from, to });
  if (compact) {
    return (
      <p className={css.line} data-testid="capeswap-price-check-stats">
        <FormattedMessage
          id="HeroDrop.priceCheck.statsLine"
          values={{
            middle: <strong className={css.strong}>{price(compare.middle)}</strong>,
            low: price(compare.low),
            high: price(compare.high),
            dates,
          }}
        />
      </p>
    );
  }
  return (
    <div className={css.stats} data-testid="capeswap-price-check-stats">
      <p className={css.line}>
        <FormattedMessage
          id="HeroDrop.priceCheck.stats"
          values={{
            middle: <strong className={css.strong}>{price(compare.middle)}</strong>,
            low: price(compare.low),
            high: price(compare.high),
          }}
        />
      </p>
      <p className={css.line}>
        <FormattedMessage
          id="HeroDrop.priceCheck.statsCount"
          values={{ count: compare.count, dates }}
        />
      </p>
    </div>
  );
};

/**
 * "Last sold on CapeSwap": up to 5 sales, newest first, each with its price, condition and day.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>?} props.lastSold [{ soldOn, amount, facts }]
 * @param {Array<Object>?} props.listingFields config.listing.listingFields
 * @param {string?} props.headingAs 'h3' by default
 * @returns {JSX.Element|null}
 */
export const LastSoldList = props => {
  const { lastSold, listingFields, headingAs: Heading = 'h3' } = props;
  const intl = useIntl();
  const price = usePriceCheckPrice(intl);
  const rows = lastSold || [];
  if (rows.length === 0) {
    return null;
  }
  return (
    <div className={css.part} data-testid="capeswap-price-check-last-sold">
      <Heading className={css.partTitle}>
        <FormattedMessage id="HeroDrop.priceCheck.lastSold.title" />
      </Heading>
      <ul className={css.rows}>
        {rows.map((sale, i) => {
          const condition = saleConditionLabel(sale.facts || {}, intl, listingFields);
          return (
            <li key={`${sale.soldOn}-${i}`} className={css.row}>
              <FormattedMessage
                id={
                  condition
                    ? 'HeroDrop.priceCheck.lastSold.row'
                    : 'HeroDrop.priceCheck.lastSold.rowNoCondition'
                }
                values={{
                  price: <strong className={css.strong}>{price(sale.amount)}</strong>,
                  condition,
                  date: dayText(intl, sale.soldOn, fullDay),
                }}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/**
 * "Others for sale now": how many live listings of the same item there are and the lowest
 * price, with a link to the search for them.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.active { count, lowest, search }
 * @param {string?} props.headingAs 'h3' by default
 * @returns {JSX.Element|null}
 */
export const ActiveLine = props => {
  const { active, headingAs: Heading = 'h3' } = props;
  const intl = useIntl();
  const price = usePriceCheckPrice(intl);
  if (!active || !(active.count > 0)) {
    return null;
  }
  return (
    <div className={css.part} data-testid="capeswap-price-check-active">
      <Heading className={css.partTitle}>
        <FormattedMessage id="HeroDrop.priceCheck.active.title" />
      </Heading>
      <p className={css.line}>
        <FormattedMessage
          id="HeroDrop.priceCheck.active.line"
          values={{
            count: active.count,
            lowest: <strong className={css.strong}>{price(active.lowest)}</strong>,
          }}
        />
        {active.search ? (
          <>
            {' '}
            <NamedLink
              name="SearchPage"
              to={{ search: stringify(active.search) }}
              className={css.link}
            >
              <FormattedMessage
                id="HeroDrop.priceCheck.active.link"
                values={{ count: active.count }}
              />
            </NamedLink>
          </>
        ) : null}
      </p>
    </div>
  );
};

/**
 * "This listing's price history": the day and the price before and after each change, newest
 * first. The server has already left out a drop that only took back a raise.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>?} props.history [{ on, from, to }]
 * @param {string?} props.headingAs 'h3' by default
 * @returns {JSX.Element|null}
 */
export const PriceHistoryList = props => {
  const { history, headingAs: Heading = 'h3' } = props;
  const intl = useIntl();
  const price = usePriceCheckPrice(intl);
  const rows = history || [];
  if (rows.length === 0) {
    return null;
  }
  return (
    <div className={css.part} data-testid="capeswap-price-check-history">
      <Heading className={css.partTitle}>
        <FormattedMessage id="HeroDrop.priceCheck.history.title" />
      </Heading>
      <ul className={css.rows}>
        {rows.map((change, i) => (
          <li key={`${change.on}-${i}`} className={css.row}>
            <FormattedMessage
              id="HeroDrop.priceCheck.history.row"
              values={{
                date: dayText(intl, change.on, fullDay),
                from: price(change.from),
                to: <strong className={css.strong}>{price(change.to)}</strong>,
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * "4 collectors hearted this", from 3 hearts.
 *
 * @component
 * @param {Object} props
 * @param {number?} props.hearts
 * @returns {JSX.Element|null}
 */
export const HeartsLine = props =>
  Number.isInteger(props.hearts) && props.hearts > 0 ? (
    <p className={classNames(css.line, css.hearts)} data-testid="capeswap-price-check-hearts">
      <FormattedMessage id="HeroDrop.priceCheck.hearts" values={{ count: props.hearts }} />
    </p>
  ) : null;

/**
 * The small print under Price Check, with the link to "How Price Check works".
 *
 * @component
 * @param {Object?} props
 * @param {string?} props.className
 * @returns {JSX.Element}
 */
export const PriceCheckSmallPrint = props => (
  <p className={classNames(css.smallPrint, props?.className)}>
    <FormattedMessage id="HeroDrop.priceCheck.smallPrint" />{' '}
    <NamedLink name="CustomerServicePage" to={{ hash: PRICE_CHECK_HELP_HASH }} className={css.link}>
      <FormattedMessage id="HeroDrop.priceCheck.howLink" />
    </NamedLink>
  </p>
);
