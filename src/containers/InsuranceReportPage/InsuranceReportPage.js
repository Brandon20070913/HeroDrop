import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { useDisplayCurrency } from '../../context/displayCurrencyContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { denormalisedResponseEntities } from '../../util/data';
import { useFirst } from '../../util/capeswapFirsts';
import * as log from '../../util/log';
import {
  CAPESWAP_SOURCE,
  COLLECTION_LISTING_TYPE,
  formatValueAmount,
} from '../../util/capeswapCollection';
import { COMPLETED_TRANSITIONS } from '../../util/capeswapHistoryCore';
import {
  MAX_ADDED_AT_ONCE,
  collectionItemFromOrder,
  ordersToAdd,
  reportRowsOf,
  reportTotalsOf,
} from '../../util/capeswapInsurance';
import { LISTING_FIELD_CONDITION, LISTING_FIELD_GRADE } from '../../util/heroDropListing';
import { TAB_COLLECTION, TAB_QUERY_PARAM } from '../../util/capeswapProfileView';
import { collectionImageParams } from '../ProfilePage/ProfilePage.duck';

import { NamedLink, Page, ResponsiveImage } from '../../components';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './InsuranceReportPage.module.css';

/**
 * CapeSwap Insurance Report (18): /collection/insurance-report, the owner's collection as a
 * print-ready page. They print it or use the browser's "Save as PDF" (no PDF library).
 *
 * The owner's name (editable before printing), today's date, the totals, and one row per item:
 * photo, name, line, year, edition, condition, what they paid (private), the CapeSwap value or
 * their own estimate, receipt on file, and the CapeSwap order number when bought here.
 *
 * Opening it first adds things the owner bought on CapeSwap that aren't in their collection
 * yet (capeswapInsurance.js), with the price paid kept private. Only the signed-in owner sees
 * their own report: everything is read with their own account.
 */

const ORDER_PAGE_SIZE = 100;

/**
 * Reads the owner's collection and completed orders, adds the missing purchases, and answers
 * the rows. A thunk: the store hands it the SDK.
 */
export const loadReport = config => async (dispatch, getState, sdk) => {
  const imageParams = collectionImageParams(config);
  const own = await sdk.ownListings.query({
    states: ['published', 'closed'],
    pub_listingType: COLLECTION_LISTING_TYPE,
    include: ['images'],
    perPage: 100,
    ...imageParams,
  });
  const items = denormalisedResponseEntities(own).filter(
    l => l.attributes?.publicData?.listingType === COLLECTION_LISTING_TYPE
  );
  const bought = await sdk.transactions.query({
    only: 'order',
    lastTransitions: COMPLETED_TRANSITIONS,
    include: ['listing', 'listing.images'],
    perPage: ORDER_PAGE_SIZE,
    ...imageParams,
  });
  const orders = denormalisedResponseEntities(bought);

  const added = [];
  for (const tx of ordersToAdd(orders, items).slice(0, MAX_ADDED_AT_ONCE)) {
    try {
      const params = collectionItemFromOrder(tx, config.categoryConfiguration?.key);
      const res = await sdk.ownListings.create(params, {
        expand: true,
        include: ['images'],
        ...imageParams,
      });
      added.push(...denormalisedResponseEntities(res));
    } catch (e) {
      log.error(e, 'capeswap-insurance-add-failed');
    }
  }

  // The photo of the listing each purchase came through, for items without their own photos
  const orderPhotos = orders.reduce((all, tx) => {
    const listing = tx.listing;
    return listing?.id && listing.images?.[0]
      ? { ...all, [listing.id.uuid]: listing.images[0] }
      : all;
  }, {});
  return { rows: reportRowsOf([...added, ...items]), orderPhotos, added: added.length };
};

const nameOf = user => {
  const { firstName = '', lastName = '', displayName = '' } = user?.attributes?.profile || {};
  return `${firstName} ${lastName}`.trim() || displayName || '';
};

const Photo = ({ image, variants }) =>
  image ? (
    <ResponsiveImage
      rootClassName={css.photo}
      alt=""
      image={image}
      variants={variants}
      sizes="64px"
    />
  ) : (
    <span className={css.noPhoto} aria-hidden="true" />
  );

export const InsuranceReportPageComponent = props => {
  const { staticContext, loader } = props;
  const config = useConfiguration();
  const intl = useIntl();
  const dispatch = useDispatch();
  const isOn = useFirst('insuranceReport');
  const currentUser = useSelector(state => state.user?.currentUser);
  const userId = currentUser?.id?.uuid;
  const { active: displayCode, rate: displayRate } = useDisplayCurrency() || {};
  const display = displayRate ? { code: displayCode, rate: displayRate } : null;
  const [report, setReport] = useState({ loading: true, failed: false });
  const [typedName, setTypedName] = useState(null);

  useEffect(() => {
    if (!isOn || !userId) {
      return undefined;
    }
    let stopped = false;
    const load = loader || loadReport;
    Promise.resolve(dispatch(load(config)))
      .then(value => {
        if (!stopped) {
          setReport({ loading: false, failed: false, ...value });
        }
      })
      .catch(e => {
        log.error(e, 'capeswap-insurance-load-failed');
        if (!stopped) {
          setReport({ loading: false, failed: true });
        }
      });
    return () => {
      stopped = true;
    };
  }, [isOn, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOn) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.firsts.insurance.${id}` }, values);
  const listingFields = config.listing?.listingFields || [];
  const optionName = (key, option) =>
    (listingFields.find(f => f.key === key)?.enumOptions || []).find(
      o => `${o.option}` === `${option}`
    )?.label || null;
  const money = cents => {
    const { text, converted } = formatValueAmount(intl, cents, { display });
    return converted
      ? intl.formatMessage({ id: 'HeroDrop.currency.about' }, { price: text })
      : text;
  };
  const variants = [
    config.layout?.listingImage?.variantPrefix || 'listing-card',
    `${config.layout?.listingImage?.variantPrefix || 'listing-card'}-2x`,
  ];

  const rows = report.rows || [];
  const totals = reportTotalsOf(rows);
  const ownerName = typedName ?? nameOf(currentUser);
  const today = intl.formatDate(new Date(), { year: 'numeric', month: 'long', day: 'numeric' });
  const converted = !!display && display.code !== 'USD';

  return (
    <Page title={t('pageTitle')} scrollingDisabled={false} noIndex>
      <main className={css.root}>
        <div className={css.toolbar}>
          {userId ? (
            <NamedLink
              className={css.back}
              name="ProfilePage"
              params={{ id: userId }}
              to={{ search: `?${TAB_QUERY_PARAM}=${TAB_COLLECTION}` }}
            >
              {t('back')}
            </NamedLink>
          ) : null}
          <button
            type="button"
            className={css.printButton}
            onClick={() => window.print()}
            disabled={report.loading || report.failed}
          >
            {t('print')}
          </button>
          <p className={css.toolbarHint}>{t('printHint')}</p>
        </div>

        {report.added > 0 ? (
          <p className={css.addedNote} role="status">
            {t('added', { count: report.added })}
          </p>
        ) : null}

        <article className={css.report} aria-labelledby="insurance-report-title">
          <header className={css.head}>
            <p className={css.wordmark} aria-hidden="true">
              CapeSwap
            </p>
            <h1 className={css.title} id="insurance-report-title">
              {t('title')}
            </h1>
            <div className={css.meta}>
              <label className={css.owner} htmlFor="insurance-owner">
                <span className={css.metaLabel}>{t('owner')}</span>
                <input
                  id="insurance-owner"
                  className={css.ownerInput}
                  value={ownerName}
                  onChange={e => setTypedName(e.target.value)}
                  maxLength={80}
                  autoComplete="name"
                />
              </label>
              <p className={css.date}>
                <span className={css.metaLabel}>{t('date')}</span>
                <span>{today}</span>
              </p>
            </div>
          </header>

          {report.loading ? (
            <p className={css.status} role="status">
              {t('loading')}
            </p>
          ) : report.failed ? (
            <p className={css.status} role="alert">
              {t('failed')}
            </p>
          ) : rows.length === 0 ? (
            <p className={css.status}>{t('empty')}</p>
          ) : (
            <>
              <dl className={css.totals}>
                <div className={css.total}>
                  <dt>{t('totalItems')}</dt>
                  <dd>{intl.formatNumber(totals.count)}</dd>
                </div>
                <div className={css.total}>
                  <dt>{t('totalPaid')}</dt>
                  <dd>{money(totals.paid)}</dd>
                </div>
                <div className={css.total}>
                  <dt>{t('totalValue')}</dt>
                  <dd>{money(totals.value)}</dd>
                </div>
              </dl>
              {totals.withoutValue > 0 ? (
                <p className={css.smallNote}>{t('withoutValue', { count: totals.withoutValue })}</p>
              ) : null}

              <div className={css.tableWrap}>
                <table className={css.table}>
                  <caption className={css.caption}>{t('caption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('colPhoto')}</th>
                      <th scope="col">{t('colItem')}</th>
                      <th scope="col">{t('colLine')}</th>
                      <th scope="col">{t('colYear')}</th>
                      <th scope="col">{t('colEdition')}</th>
                      <th scope="col">{t('colCondition')}</th>
                      <th scope="col" className={css.num}>
                        {t('colPaid')}
                      </th>
                      <th scope="col" className={css.num}>
                        {t('colValue')}
                      </th>
                      <th scope="col">{t('colReceipt')}</th>
                      <th scope="col">{t('colOrder')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(row => {
                      const image =
                        row.item.images?.[0] ||
                        (row.orderListingId ? report.orderPhotos?.[row.orderListingId] : null);
                      const condition = row.condition
                        ? [
                            optionName(LISTING_FIELD_CONDITION, row.condition),
                            row.grade ? optionName(LISTING_FIELD_GRADE, row.grade) : null,
                          ]
                            .filter(Boolean)
                            .join(', ')
                        : '';
                      return (
                        <tr key={row.id}>
                          <td className={css.photoCell}>
                            <Photo image={image} variants={variants} />
                          </td>
                          <th scope="row" className={css.itemName}>
                            {row.name}
                          </th>
                          <td>{row.line || '—'}</td>
                          <td>{row.year || '—'}</td>
                          <td>{row.edition || '—'}</td>
                          <td>{condition || '—'}</td>
                          <td className={css.num}>{row.paid != null ? money(row.paid) : '—'}</td>
                          <td className={css.num}>
                            {row.value ? (
                              <>
                                {money(row.value.amount)}
                                <span className={css.source}>
                                  {t(
                                    row.value.source === CAPESWAP_SOURCE
                                      ? 'sourceCapeswap'
                                      : 'sourceEstimate'
                                  )}
                                </span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>{t(row.receipt ? 'yes' : 'no')}</td>
                          <td className={css.order}>{row.orderNumber || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {converted ? (
                <p className={css.smallNote}>{t('convertedNote', { code: display.code })}</p>
              ) : null}
            </>
          )}

          <footer className={css.foot}>
            <p>
              <FormattedMessage id="HeroDrop.firsts.insurance.footer" />
            </p>
            <p className={css.privateNote}>{t('privateNote')}</p>
          </footer>
        </article>
      </main>
    </Page>
  );
};

export default InsuranceReportPageComponent;
