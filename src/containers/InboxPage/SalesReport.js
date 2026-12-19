import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { saleRowsOf, saleYearsOf, salesCsv } from '../../util/capeswapSalesReport';

import { NamedLink } from '../../components';

import css from './InboxPage.module.css';

const PER_PAGE = 100;
const MAX_PAGES = 50;

// Every sale of the signed-in seller, with the listing titles
const fetchAllSales = () => (dispatch, getState, sdk) => {
  const txs = [];
  const titles = {};
  const page = n =>
    Promise.resolve()
      .then(() =>
        sdk.transactions.query({
          only: 'sale',
          include: ['listing'],
          'fields.listing': ['title'],
          perPage: PER_PAGE,
          page: n,
        })
      )
      .then(res => {
        const body = res?.data || {};
        (body.data || []).forEach(tx => txs.push(tx));
        (body.included || [])
          .filter(r => r.type === 'listing')
          .forEach(l => {
            titles[l.id.uuid] = l.attributes?.title;
          });
        const totalPages = body.meta?.totalPages || 1;
        return n < Math.min(totalPages, MAX_PAGES) ? page(n + 1) : { txs, titles };
      });
  return page(1);
};

const download = (text, filename) => {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
};

/**
 * CapeSwap yearly sales report (fix #35) on the Sales tab: "Download 2026 sales (CSV)", for
 * taxes. The file is made in the browser from the seller's own orders.
 *
 * Fix round 3: the seller's sales are read when the tab opens, and only the years that have a
 * completed sale get a button. With none yet it says so, and offers no download.
 *
 * @component
 * @returns {JSX.Element}
 */
const SalesReport = () => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const [busyYear, setBusyYear] = useState(null);
  const [status, setStatus] = useState(null);
  // { txs, titles } once read; 'loading' and 'failed' while there is nothing to offer. The read
  // starts after the page has loaded (the server sends the page without it).
  const [sales, setSales] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setSales('loading');
    dispatch(fetchAllSales())
      .then(result => active && setSales(result))
      .catch(() => active && setSales('failed'));
    return () => {
      active = false;
    };
  }, [dispatch, attempt]);
  const loaded = sales && typeof sales === 'object';
  const years = loaded ? saleYearsOf(sales.txs) : [];

  const run = year => {
    if (busyYear || !loaded) {
      return;
    }
    setBusyYear(year);
    setStatus(null);
    try {
      const rows = saleRowsOf(sales.txs, sales.titles, year);
      const words = {
        headers: ['date', 'item', 'salePrice', 'shipping', 'fee', 'payout', 'currency'].map(key =>
          intl.formatMessage({ id: `HeroDrop.salesReport.column.${key}` })
        ),
        total: intl.formatMessage({ id: 'HeroDrop.salesReport.total' }),
        noTitle: intl.formatMessage({ id: 'HeroDrop.salesReport.noTitle' }),
      };
      download(salesCsv(rows, words), `capeswap-sales-${year}.csv`);
      setStatus({
        id: 'HeroDrop.salesReport.done',
        values: { count: rows.length, year: `${year}` },
      });
    } catch (e) {
      setStatus({ id: 'HeroDrop.salesReport.failed', values: {} });
    }
    setBusyYear(null);
  };

  const readingLine =
    sales === 'loading'
      ? intl.formatMessage({ id: 'HeroDrop.salesReport.working' })
      : sales === 'failed'
      ? intl.formatMessage({ id: 'HeroDrop.salesReport.failed' })
      : loaded && years.length === 0
      ? intl.formatMessage({ id: 'HeroDrop.salesReport.noneYet' })
      : null;

  return (
    <section className={css.salesReport} aria-labelledby="sales-report-title">
      <h2 id="sales-report-title" className={css.salesReportTitle}>
        <FormattedMessage id="HeroDrop.salesReport.title" />
      </h2>
      <p className={css.salesReportText}>
        <FormattedMessage id="HeroDrop.salesReport.intro" />{' '}
        <NamedLink
          className={css.salesReportLink}
          name="CustomerServicePage"
          to={{ hash: '#tax-form' }}
        >
          <FormattedMessage id="HeroDrop.salesReport.taxLink" />
        </NamedLink>
      </p>
      <div className={css.salesReportButtons}>
        {sales === 'failed' ? (
          <button
            type="button"
            className={css.salesReportButton}
            onClick={() => setAttempt(n => n + 1)}
          >
            <FormattedMessage id="HeroDrop.salesReport.retry" />
          </button>
        ) : null}
        {years.map(year => (
          <button
            key={year}
            type="button"
            className={css.salesReportButton}
            onClick={() => run(year)}
            disabled={!!busyYear}
          >
            <FormattedMessage id="HeroDrop.salesReport.download" values={{ year: `${year}` }} />
          </button>
        ))}
      </div>
      <p className={css.salesReportStatus} role="status">
        {readingLine}
        {!readingLine && !busyYear && status
          ? intl.formatMessage({ id: status.id }, status.values)
          : null}
      </p>
    </section>
  );
};

export default SalesReport;
