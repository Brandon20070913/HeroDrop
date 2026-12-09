import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { NamedLink } from '../../components';
import {
  OTHER_CATEGORY,
  chartLine,
  chipChange,
  collectionTotal,
  formatValueAmount,
  isActiveItem,
  itemsWithoutValue,
  valueByCategory,
} from '../../util/capeswapCollection';

import css from './CollectionValue.module.css';

// The bars of "Where the value is", in this order (reference/collection.html), then gray for Other
const BAR_COLORS = ['#D1301F', '#1F5FD6', '#FFD23F', '#6A2BC2'];
const OTHER_COLOR = '#8F8A99';

// The chart box of the mockup: 800 by 200, the line between y 48 and 160, today's dot at x 792
const CHART = { width: 800, height: 200, lineWidth: 792, top: 48, bottom: 160 };

const monthYear = (intl, day) =>
  intl.formatDate(new Date(`${day}T12:00:00Z`), {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/**
 * The 12-month line: the owner's weekly totals and today's. Flat until there are 2 points.
 * The line keeps its 4px and today's dot its size at every width (on a phone the drawing is
 * scaled down), so the dot is drawn over the chart instead of in it.
 */
const ValueChart = props => {
  const { line, intl } = props;
  const points = line.points.map(p => `${p.x},${p.y}`).join(' ');
  const first = line.points[0];
  const last = line.points[line.points.length - 1];
  // The fill runs on to the right edge, under today's dot
  const area = `${points} ${CHART.width},${last.y} ${CHART.width},${CHART.height} ${first.x},${CHART.height}`;
  const dotStyle = {
    left: `${(last.x / CHART.width) * 100}%`,
    top: `${(last.y / CHART.height) * 100}%`,
  };
  return (
    <div className={css.chartBox}>
      <svg
        className={css.chart}
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        role="img"
        aria-label={intl.formatMessage({
          id: line.flat
            ? 'HeroDrop.profile.value.chartLabelFlat'
            : 'HeroDrop.profile.value.chartLabel',
        })}
      >
        {[50, 100, 150].map(y => (
          <line
            key={y}
            x1="0"
            y1={y}
            x2={CHART.width}
            y2={y}
            stroke="#DEDBE4"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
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
      </svg>
      <span className={css.todayDot} style={dotStyle} aria-hidden="true" />
    </div>
  );
};

/**
 * "Up $730 this year" (blue), "Down $120 this year" (#A33E0C) or "No change this year" (gray).
 * "since you started" in place of "this year" for a collection under 12 months old.
 */
const Chip = props => {
  const { chip, money, intl } = props;
  const direction = chip.change > 0 ? 'up' : chip.change < 0 ? 'down' : 'same';
  const period = chip.isYear ? 'Year' : 'Started';
  const text = intl.formatMessage(
    { id: `HeroDrop.profile.value.${direction}${period}` },
    { amount: money(Math.abs(chip.change)).text }
  );
  const className =
    direction === 'up' ? css.chip : direction === 'down' ? css.chipDown : css.chipSame;
  return (
    <span className={className}>
      {direction !== 'same' ? (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <polygon
            points={direction === 'up' ? '6,1 11,10 1,10' : '1,2 11,2 6,11'}
            fill="#FFFFFF"
          />
        </svg>
      ) : null}
      {text}
    </span>
  );
};

/**
 * CapeSwap: the two value cards on the owner's profile (reference/collection.html, under the
 * badge card). Only the owner ever sees them; visitors never get the total, the chart, the chip
 * or the breakdown, even with "Show values" on.
 *
 * - "Your collection is worth": the total of the items' current values in whole dollars, the
 *   chip (price changes only, see chipChange), the 12-month chart from the weekly snapshots,
 *   and "Estimates, not appraisals."
 * - "Where the value is": the 4 biggest categories and Other; a row opens the Collection tab
 *   for that category.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.items all the owner's items (with private data), also removed
 *   ones (for the chip)
 * @param {Array<Object>?} props.history the owner's weekly snapshots
 * @param {Array<Object>} props.categories Console categories ({ id, name })
 * @param {Object?} props.display { code, rate } when the owner picked another currency
 * @param {boolean?} props.showValues the owner's "Show values on my shared collection" switch
 * @param {Function} props.onAddItem opens "Add an item"
 * @param {Function} props.onSelectCategory (categoryId or 'other') => void
 * @param {Date?} props.now
 * @returns {JSX.Element}
 */
const CollectionValue = props => {
  const {
    items,
    history,
    categories = [],
    display = null,
    showValues = false,
    onAddItem,
    onSelectCategory,
    now = new Date(),
  } = props;
  const intl = useIntl();
  const insuranceOn = useFirst('insuranceReport');
  const money = cents => formatValueAmount(intl, cents, { display, whole: true });
  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.profile.value.${id}` }, values);

  const total = collectionTotal(items);
  const totalText = money(total);
  const isEmpty = !items.some(isActiveItem);
  const withoutValue = itemsWithoutValue(items);
  const chip = isEmpty ? null : chipChange({ items, history, now });
  const line = chartLine(history, total, now, {
    width: CHART.lineWidth,
    top: CHART.top,
    bottom: CHART.bottom,
  });
  const rows = valueByCategory(items);
  const categoryName = id =>
    id === OTHER_CATEGORY
      ? t('otherCategory')
      : categories.find(c => c.id === id)?.name || t('otherCategory');

  // A very large total gets smaller letters on a phone, so it always fits on one line
  const totalStyle = { '--hdValueChars': Math.max(4, totalText.text.length) };

  return (
    <section className={css.root} aria-label={t('sectionLabel')}>
      <div className={isEmpty ? css.worthCardAlone : css.worthCard}>
        <div className={css.worthTop}>
          <div className={css.worthText}>
            <h2 className={css.worthTitle}>{t('title')}</h2>
            {withoutValue > 0 ? (
              <p className={css.noValueNote}>{t('noValueCount', { count: withoutValue })}</p>
            ) : null}
            <span className={css.total} style={totalStyle}>
              {totalText.text}
              {totalText.converted ? (
                <span className={css.approx}>
                  {intl.formatMessage({ id: 'HeroDrop.currency.approx' })}
                </span>
              ) : null}
            </span>
          </div>
          {chip ? <Chip chip={chip} money={money} intl={intl} /> : null}
        </div>

        {isEmpty ? (
          <div className={css.emptyState}>
            <p className={css.emptyText}>{t('emptyText')}</p>
            <button type="button" className={css.addButton} onClick={onAddItem}>
              {t('emptyAdd')}
            </button>
          </div>
        ) : (
          <>
            <ValueChart line={line} intl={intl} />
            <div className={css.chartFoot}>
              <span>
                {line.flat
                  ? t('thisWeek')
                  : line.fullYear
                  ? t('monthsAgo')
                  : t('since', { date: monthYear(intl, line.from) })}
              </span>
              <span>{t(showValues ? 'todayShared' : 'todayPrivate')}</span>
            </div>
            {line.flat ? <p className={css.chartNote}>{t('chartFills')}</p> : null}
          </>
        )}

        <p className={css.smallPrint}>
          {t('notAppraisals')}
          {totalText.converted ? ` ${t('convertedNote', { code: display.code })}` : null}
        </p>
        {/* CapeSwap Insurance Report (18): the printable report, for the owner */}
        {insuranceOn ? (
          <NamedLink className={css.reportLink} name="InsuranceReportPage">
            <FormattedMessage id="HeroDrop.firsts.insurance.download" />
          </NamedLink>
        ) : null}
      </div>

      {isEmpty ? null : (
        <div className={css.whereCard}>
          <h2 className={css.whereTitle}>{t('whereTitle')}</h2>
          {rows.length === 0 ? (
            <p className={css.whereEmpty}>{t('whereEmpty')}</p>
          ) : (
            <ul className={css.bars}>
              {rows.map((row, i) => {
                const name = categoryName(row.category);
                const amount = money(row.amount).text;
                const color =
                  row.category === OTHER_CATEGORY
                    ? OTHER_COLOR
                    : BAR_COLORS[Math.min(i, BAR_COLORS.length - 1)];
                return (
                  <li key={row.category} className={css.barItem}>
                    <button
                      type="button"
                      className={css.barRow}
                      onClick={() => onSelectCategory(row.category)}
                      aria-label={t('rowLabel', { name, amount, share: row.share })}
                    >
                      <span className={css.barText}>
                        <span className={css.barName}>{name}</span>
                        <span className={css.barAmount}>{amount}</span>
                      </span>
                      <span className={css.track} aria-hidden="true">
                        <span
                          className={css.fill}
                          style={{
                            width: `${Math.max(2, Math.round(row.fraction * 1000) / 10)}%`,
                            backgroundColor: color,
                          }}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

export default CollectionValue;
