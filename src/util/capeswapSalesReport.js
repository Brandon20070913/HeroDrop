/**
 * CapeSwap yearly sales report (fix #35 of the "50 fixes" job): a seller's completed sales of
 * one year, as a CSV file a spreadsheet opens: order date, item, sale price, shipping,
 * CapeSwap fee and amount paid out, with a total line.
 *
 * - Only successful sales count: completed and never cancelled or refunded (the same rule as
 *   the Trusted Seller count, capeswapSellerStatsCore.js).
 * - The year is the year the order was placed, on the seller's own calendar.
 * - Amounts are plain numbers ("105.00") with the currency in its own column, so a spreadsheet
 *   can add them up. They are the amounts the order was charged in, not the currency picker's.
 */
import { isSuccessfulSale } from './capeswapSellerStatsCore';
import { PROTECTOR_LINE_CODE } from './capeswapFirstsCore';

const ITEM_CODES = ['line-item/item', 'line-item/offer', PROTECTOR_LINE_CODE];
const SHIPPING_CODE = 'line-item/shipping-fee';
const FEE_CODE = 'line-item/provider-commission';

const pad = n => `${n}`.padStart(2, '0');
const localDay = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const centsOf = money => {
  const amount = money?.amount;
  return Number.isFinite(amount) ? Math.round(amount) : 0;
};

const sellerLines = tx =>
  (tx?.attributes?.lineItems || []).filter(
    line => !line?.reversal && (line?.includeFor || []).includes('provider')
  );

const sumOf = (lines, codes) =>
  lines.filter(line => codes.includes(line.code)).reduce((s, l) => s + centsOf(l.lineTotal), 0);

/**
 * The report's rows for one year.
 *
 * @param {Array<Object>} txs the seller's sales (transactions), with attributes.transitions
 * @param {Object} titles listingId => title
 * @param {number} year e.g. 2026
 * @returns {Array<{ date, item, saleCents, shippingCents, feeCents, payoutCents, currency }>}
 */
export const saleRowsOf = (txs, titles, year) =>
  (txs || [])
    .filter(tx => {
      const createdAt = tx?.attributes?.createdAt;
      const date = createdAt ? new Date(createdAt) : null;
      return date && date.getFullYear() === year && isSuccessfulSale(tx);
    })
    .map(tx => {
      const { createdAt, payoutTotal } = tx.attributes;
      const lines = sellerLines(tx);
      const listingId = tx?.relationships?.listing?.data?.id?.uuid || tx?.listing?.id?.uuid;
      return {
        date: localDay(new Date(createdAt)),
        item: titles?.[listingId] || null,
        saleCents: sumOf(lines, ITEM_CODES),
        shippingCents: sumOf(lines, [SHIPPING_CODE]),
        feeCents: Math.abs(sumOf(lines, [FEE_CODE])),
        payoutCents: centsOf(payoutTotal),
        currency: payoutTotal?.currency || lines[0]?.lineTotal?.currency || '',
      };
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

/**
 * Fix round 3: the years that have at least one completed sale, newest first. The report offers
 * only these years.
 *
 * @param {Array<Object>} txs the seller's sales (transactions), with attributes.transitions
 * @returns {Array<number>} e.g. [2026, 2025]
 */
export const saleYearsOf = txs =>
  [
    ...new Set(
      (txs || [])
        .filter(tx => tx?.attributes?.createdAt && isSuccessfulSale(tx))
        .map(tx => new Date(tx.attributes.createdAt).getFullYear())
        .filter(year => Number.isFinite(year))
    ),
  ].sort((a, b) => b - a);

// "105.00"
const amountText = cents => {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${pad(abs % 100)}`;
};

// One CSV cell: quoted when needed. A cell that starts like a formula gets a ' in front, so a
// spreadsheet shows it as text and never runs it.
export const csvCell = value => {
  let text = value === null || value === undefined ? '' : `${value}`;
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/**
 * The CSV text.
 *
 * @param {Array<Object>} rows from saleRowsOf
 * @param {Object} words { headers: [7 column names], total: 'Total', noTitle: '...' }
 * @returns {string}
 */
export const salesCsv = (rows, words) => {
  const lines = [words.headers.map(csvCell).join(',')];
  rows.forEach(r => {
    lines.push(
      [
        r.date,
        r.item || words.noTitle,
        amountText(r.saleCents),
        amountText(r.shippingCents),
        amountText(r.feeCents),
        amountText(r.payoutCents),
        r.currency,
      ]
        .map(csvCell)
        .join(',')
    );
  });
  const currencies = [...new Set(rows.map(r => r.currency))];
  // A total only makes sense in one currency
  if (rows.length > 0 && currencies.length === 1) {
    const total = key => rows.reduce((s, r) => s + r[key], 0);
    lines.push(
      [
        words.total,
        '',
        amountText(total('saleCents')),
        amountText(total('shippingCents')),
        amountText(total('feeCents')),
        amountText(total('payoutCents')),
        currencies[0],
      ]
        .map(csvCell)
        .join(',')
    );
  }
  // A byte order mark first, so a spreadsheet reads accents and symbols right
  return `﻿${lines.join('\r\n')}\r\n`;
};
