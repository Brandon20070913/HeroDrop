import React from 'react';

import { useIntl } from '../../util/reactIntl';
import { formatMoneyShort, unitDivisor } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { chartLine, totalTrend, valueByCategory } from '../../util/capeswapCollection';

import css from './CollectionValue.module.css';

const { Money } = sdkTypes;

// The bars of "Where the value is", in this order (reference/collection.html), then ink and gray
const BAR_COLORS = ['#D1301F', '#1F5FD6', '#FFD23F', '#6A2BC2', '#16141C', '#8F8A99'];

const CHART = { width: 800, height: 200, top: 40, bottom: 168 };

const monthYear = (intl, day) =>
  intl.formatDate(new Date(`${day}T12:00:00Z`), {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/**
 * The 12-month line: the owner's weekly totals. Drawn only with enough history.
 */
const ValueChart = props => {
  const { line, intl } = props;
  const points = line.points.map(p => `${p.x},${p.y}`).join(' ');
  const first = line.points[0];
  const last = line.points[line.points.length - 1];
  const area = `${first.x},${CHART.height} ${points} ${last.x},${CHART.height}`;
  return (
    <svg
      className={css.chart}
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
      role="img"
      aria-label={intl.formatMessage({ id: 'HeroDrop.profile.value.chartLabel' })}
      preserveAspectRatio="none"
    >
      {[50, 100, 150].map(y => (
        <line key={y} x1="0" y1={y} x2={CHART.width} y2={y} stroke="#DEDBE4" strokeWidth="1.5" />
      ))}
      <polygon points={area} fill="rgba(31,95,214,0.12)" />
      <polyline
        points={points}
        fill="none"
        stroke="#1F5FD6"
        strokeWidth="4"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={Math.min(last.x, CHART.width - 8)}
        cy={last.y}
        r="7"
        fill="#1F5FD6"
        stroke="#FFFFFF"
        strokeWidth="3"
      />
    </svg>
  );
};

/**
 * CapeSwap: the two value cards on the owner's profile (reference/collection.html, third
 * section). Only the owner sees them.
 *
 * - "Your collection is worth": the total of the owner's own estimates, a chip "Up $730 this
 *   year" and a 12-month line, both from the weekly snapshots, shown only with enough history.
 * - "Where the value is": a bar for each category.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.items the owner's collection items (with private data)
 * @param {Array<Object>?} props.history the owner's weekly totals
 * @param {string} props.currency
 * @param {Array<Object>} props.categories Console categories ({ id, name })
 * @param {boolean} props.showsValues the owner's "Show values" switch
 * @param {Date?} props.now
 * @returns {JSX.Element}
 */
const CollectionValue = props => {
  const { items, history, total, currency, categories = [], showsValues, now = new Date() } = props;
  const intl = useIntl();
  // Estimates: whole dollars, like "$12,480" and "Up $730 this year"
  const divisor = unitDivisor(currency);
  const money = amount =>
    formatMoneyShort(intl, new Money(Math.round(amount / divisor) * divisor, currency));

  const trend = totalTrend(history, total, now);
  const line = chartLine(history, total, now, {
    width: CHART.width,
    top: CHART.top,
    bottom: CHART.bottom,
  });
  const byCategory = valueByCategory(items, currency);
  const categoryName = id =>
    categories.find(c => c.id === id)?.name ||
    intl.formatMessage({ id: 'HeroDrop.profile.value.otherCategory' });

  const trendText = trend
    ? intl.formatMessage(
        {
          id:
            trend.change > 0
              ? trend.isYear
                ? 'HeroDrop.profile.value.upYear'
                : 'HeroDrop.profile.value.upSince'
              : trend.change < 0
              ? trend.isYear
                ? 'HeroDrop.profile.value.downYear'
                : 'HeroDrop.profile.value.downSince'
              : trend.isYear
              ? 'HeroDrop.profile.value.sameYear'
              : 'HeroDrop.profile.value.sameSince',
        },
        { amount: money(Math.abs(trend.change)), since: monthYear(intl, trend.since) }
      )
    : null;

  return (
    <section
      className={css.root}
      aria-label={intl.formatMessage({ id: 'HeroDrop.profile.value.sectionLabel' })}
    >
      <div className={css.worthCard}>
        <div className={css.worthTop}>
          <div className={css.worthText}>
            <h2 className={css.worthTitle}>
              {intl.formatMessage({ id: 'HeroDrop.profile.value.title' })}
            </h2>
            <span className={css.total}>{money(total)}</span>
          </div>
          {trendText ? (
            <span
              className={
                trend.change < 0 ? css.chipDown : trend.change > 0 ? css.chip : css.chipSame
              }
            >
              {trend.change !== 0 ? (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <polygon
                    points={trend.change > 0 ? '6,1 11,10 1,10' : '1,2 11,2 6,11'}
                    fill="#FFFFFF"
                  />
                </svg>
              ) : null}
              {trendText}
            </span>
          ) : null}
        </div>
        {line ? (
          <ValueChart line={line} intl={intl} />
        ) : (
          <p className={css.chartEmpty}>
            {intl.formatMessage({ id: 'HeroDrop.profile.value.chartSoon' })}
          </p>
        )}
        <div className={css.chartFoot}>
          <span>
            {line
              ? line.fullYear
                ? intl.formatMessage({ id: 'HeroDrop.profile.value.monthsAgo' })
                : monthYear(intl, line.from)
              : null}
          </span>
          <span>
            {intl.formatMessage({
              id: showsValues
                ? 'HeroDrop.profile.value.todayShared'
                : 'HeroDrop.profile.value.todayPrivate',
            })}
          </span>
        </div>
      </div>

      <div className={css.whereCard}>
        <h2 className={css.whereTitle}>
          {intl.formatMessage({ id: 'HeroDrop.profile.value.whereTitle' })}
        </h2>
        {byCategory.length === 0 ? (
          <p className={css.whereEmpty}>
            {intl.formatMessage({ id: 'HeroDrop.profile.value.whereEmpty' })}
          </p>
        ) : (
          <ul className={css.bars}>
            {byCategory.map((row, i) => (
              <li key={row.category || 'other'} className={css.barRow}>
                <div className={css.barText}>
                  <span className={css.barName}>{categoryName(row.category)}</span>
                  <span className={css.barAmount}>{money(row.amount)}</span>
                </div>
                <div className={css.track} aria-hidden="true">
                  <div
                    className={css.fill}
                    style={{
                      width: `${Math.max(3, Math.round((row.amount / total) * 100))}%`,
                      backgroundColor: BAR_COLORS[Math.min(i, BAR_COLORS.length - 1)],
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

export default CollectionValue;
