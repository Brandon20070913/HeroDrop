import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import getCountryCodes from '../../translations/countryCodes';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { denormalisedResponseEntities } from '../../util/data';
import { types as sdkTypes } from '../../util/sdkLoader';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { giftOf } from '../../util/capeswapGiftCore';
import { formatSellerName } from '../../util/heroDropListing';
import * as log from '../../util/log';

import { NamedLink, Page } from '../../components';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './PackingSlipPage.module.css';

const { UUID } = sdkTypes;

/**
 * CapeSwap Send as a gift (22 features, 10): /sale/<order id>/packing-slip, a print-ready
 * packing slip for the seller. It shows who it goes to, what is in the box and the buyer's gift
 * message. It never shows a price, a fee or a total: none is read into the page.
 *
 * The order is read with the seller's own account, so only the seller of that order gets a
 * slip. Anyone else, and everyone while the feature is off, gets "not found".
 */

const quantityOf = tx => {
  const item = (tx?.attributes?.lineItems || []).find(
    l => l.code === 'line-item/item' && !l.reversal
  );
  const quantity = item?.quantity ? Number(item.quantity.toString()) : 1;
  return Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
};

/**
 * What goes on the slip. Prices are left out here, so they can't end up on paper.
 *
 * @param {Object?} tx the order with its listing and provider
 * @param {string?} sellerId the signed-in user's id
 * @returns {Object|null} null when the order is not this seller's, or is not shipped
 */
export const slipOf = (tx, sellerId) => {
  if (!tx?.id?.uuid || !sellerId || tx.provider?.id?.uuid !== sellerId) {
    return null;
  }
  const protectedData = tx.attributes?.protectedData || {};
  const { name, address } = protectedData.shippingDetails || {};
  if (!address) {
    return null;
  }
  const { isGift, message } = giftOf(protectedData);
  return {
    id: tx.id.uuid,
    title: tx.listing?.attributes?.title || '',
    quantity: quantityOf(tx),
    orderedAt: tx.attributes?.createdAt || null,
    seller: formatSellerName(tx.provider?.attributes?.profile?.displayName),
    shipTo: {
      name: name || '',
      line1: [address.line1, address.line2].filter(Boolean).join(', '),
      line2: [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
      countryCode: address.country || '',
    },
    isGift,
    message,
  };
};

export const loadPackingSlip = id => (dispatch, getState, sdk) =>
  sdk.transactions
    .show({ id: new UUID(id), include: ['listing', 'provider'] })
    .then(res => denormalisedResponseEntities(res)[0] || null);

export const PackingSlipPageComponent = props => {
  const { staticContext, loader, params } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const dispatch = useDispatch();
  const orderId = params?.id;
  const isOn = useFeature22('giftOrders');
  const userId = useSelector(state => state.user?.currentUser?.id?.uuid);
  const [state, setState] = useState({ loading: true, failed: false, slip: null });

  useEffect(() => {
    if (!isOn || !userId || !orderId) {
      return undefined;
    }
    let stopped = false;
    Promise.resolve(dispatch((loader || loadPackingSlip)(orderId)))
      .then(tx => !stopped && setState({ loading: false, failed: false, slip: slipOf(tx, userId) }))
      .catch(e => {
        // "Not found" and "not yours" both end as the not found page
        const status = e?.status;
        if (status !== 403 && status !== 404) {
          log.error(e, 'capeswap-packing-slip-failed');
        }
        if (!stopped) {
          setState({ loading: false, failed: status !== 403 && status !== 404, slip: null });
        }
      });
    return () => {
      stopped = true;
    };
  }, [isOn, userId, orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  const { loading, failed, slip } = state;
  if (!isOn || (!loading && !failed && !slip)) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.gift.slip.${id}` }, values);
  const country = slip?.shipTo.countryCode
    ? getCountryCodes(config.localization?.locale).find(c => c.code === slip.shipTo.countryCode)
        ?.name || slip.shipTo.countryCode
    : '';

  return (
    <Page title={t('pageTitle')} scrollingDisabled={false} noIndex>
      <main className={css.root}>
        <div className={css.controls}>
          {orderId ? (
            <NamedLink className={css.back} name="SaleDetailsPage" params={{ id: orderId }}>
              {t('back')}
            </NamedLink>
          ) : null}
          {slip ? (
            <>
              <button type="button" className={css.printButton} onClick={() => window.print()}>
                {t('print')}
              </button>
              <p className={css.hint}>{t('printHint')}</p>
            </>
          ) : null}
        </div>

        {loading ? (
          <p role="status">{t('loading')}</p>
        ) : failed ? (
          <p role="alert">{t('failed')}</p>
        ) : (
          <article className={css.slip} aria-labelledby="capeswap-packing-slip-title">
            <header className={css.head}>
              <span className={css.brand}>{config.marketplaceName}</span>
              <h1 id="capeswap-packing-slip-title" className={css.title}>
                {t('title')}
              </h1>
            </header>

            {slip.isGift ? <p className={css.giftLine}>{t('giftLine')}</p> : null}

            <section className={css.block}>
              <h2 className={css.blockTitle}>{t('shipTo')}</h2>
              <p className={css.address}>
                {slip.shipTo.name}
                <br />
                {slip.shipTo.line1}
                <br />
                {slip.shipTo.line2}
                {country ? (
                  <>
                    <br />
                    {country}
                  </>
                ) : null}
              </p>
            </section>

            <section className={css.block}>
              <h2 className={css.blockTitle}>{t('inBox')}</h2>
              <p className={css.item}>{slip.title}</p>
              {slip.quantity > 1 ? (
                <p className={css.small}>{t('quantity', { count: slip.quantity })}</p>
              ) : null}
            </section>

            {slip.isGift && slip.message ? (
              <section className={css.block}>
                <h2 className={css.blockTitle}>{t('messageLabel')}</h2>
                <blockquote className={css.message}>{slip.message}</blockquote>
              </section>
            ) : null}

            <footer className={css.foot}>
              {slip.seller ? <span>{t('seller', { seller: slip.seller })}</span> : null}
              <span>
                <FormattedMessage
                  id="HeroDrop.gift.slip.footer"
                  values={{ marketplaceName: config.marketplaceName }}
                />
              </span>
              {slip.orderedAt ? (
                <span>
                  {t('orderDate', {
                    date: intl.formatDate(slip.orderedAt, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    }),
                  })}
                </span>
              ) : null}
            </footer>
          </article>
        )}
      </main>
    </Page>
  );
};

export default PackingSlipPageComponent;
