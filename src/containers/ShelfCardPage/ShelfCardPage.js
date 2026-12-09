import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory, useLocation } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { denormalisedResponseEntities } from '../../util/data';
import { useFirst } from '../../util/capeswapFirsts';
import * as log from '../../util/log';
import { formatSellerName } from '../../util/heroDropListing';
import {
  DELIVERED_TRANSITIONS,
  MAX_CARDS,
  orderIdsFromSearch,
  searchForOrders,
  shelfCardOf,
} from '../../util/capeswapShelfCard';

import { NamedLink, Page } from '../../components';
import { ShelfCard } from '../../components/CapeSwapFirsts/ShelfCard';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './ShelfCardPage.module.css';

/**
 * CapeSwap Shelf Card (19): /shelf-cards?orders=id,id, a print-ready page with one card or a
 * sheet of up to 10 from several orders. The buyer picks which delivered orders get a card;
 * the choice stays in the address. Printed, only the cards show, two across and five down on
 * a letter page, each with a light cut line.
 *
 * The orders are read with the buyer's own account. "Not found" while switched off.
 */

const ORDER_PAGE_SIZE = 100;

export const loadShelfCards = () => async (dispatch, getState, sdk) => {
  const res = await sdk.transactions.query({
    only: 'order',
    lastTransitions: DELIVERED_TRANSITIONS,
    include: ['listing'],
    perPage: ORDER_PAGE_SIZE,
  });
  return denormalisedResponseEntities(res)
    .map(shelfCardOf)
    .filter(Boolean);
};

export const ShelfCardPageComponent = props => {
  const { staticContext, loader } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const location = useLocation();
  const history = useHistory();
  const isOn = useFirst('shelfCard');
  const currentUser = useSelector(state => state.user?.currentUser);
  const userId = currentUser?.id?.uuid;
  const [state, setState] = useState({ loading: true, failed: false, cards: [] });

  useEffect(() => {
    if (!isOn || !userId) {
      return undefined;
    }
    let stopped = false;
    Promise.resolve(dispatch((loader || loadShelfCards)()))
      .then(cards => !stopped && setState({ loading: false, failed: false, cards }))
      .catch(e => {
        log.error(e, 'capeswap-shelf-cards-failed');
        if (!stopped) {
          setState({ loading: false, failed: true, cards: [] });
        }
      });
    return () => {
      stopped = true;
    };
  }, [isOn, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOn) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.firsts.shelf.${id}` }, values);
  const asked = orderIdsFromSearch(location.search);
  const selected = asked.map(id => state.cards.find(c => c.id === id)).filter(Boolean);
  const isFull = selected.length >= MAX_CARDS;
  const handle = formatSellerName(currentUser?.attributes?.profile?.displayName);

  const toggle = id => {
    const ids = selected.map(c => c.id);
    const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
    history.replace({ pathname: location.pathname, search: searchForOrders(next) });
  };

  return (
    <Page title={t('pageTitle')} scrollingDisabled={false} noIndex>
      <main className={css.root}>
        <div className={css.controls}>
          <NamedLink className={css.back} name="InboxPage" params={{ tab: 'orders' }}>
            {t('back')}
          </NamedLink>
          <h1 className={css.title}>{t('title')}</h1>
          <p className={css.intro}>{t('intro')}</p>

          {state.loading ? (
            <p role="status">{t('loading')}</p>
          ) : state.failed ? (
            <p role="alert">{t('failed')}</p>
          ) : state.cards.length === 0 ? (
            <p>{t('noOrders')}</p>
          ) : (
            <>
              <fieldset className={css.picker}>
                <legend className={css.legend}>
                  {t('pickLegend', { count: selected.length, max: MAX_CARDS })}
                </legend>
                <ul className={css.pickList}>
                  {state.cards.map(card => {
                    const checked = selected.some(c => c.id === card.id);
                    const inputId = `shelf-card-${card.id}`;
                    return (
                      <li key={card.id} className={css.pickItem}>
                        <input
                          id={inputId}
                          type="checkbox"
                          className={css.checkbox}
                          checked={checked}
                          disabled={!checked && isFull}
                          onChange={() => toggle(card.id)}
                        />
                        <label htmlFor={inputId} className={css.pickLabel}>
                          {card.name}
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {isFull ? <p className={css.full}>{t('full', { max: MAX_CARDS })}</p> : null}
              </fieldset>
              <button
                type="button"
                className={css.printButton}
                onClick={() => window.print()}
                disabled={selected.length === 0}
              >
                {t(selected.length > 1 ? 'printSheet' : 'printOne')}
              </button>
              <p className={css.hint}>{t('printHint')}</p>
            </>
          )}
        </div>

        {selected.length > 0 ? (
          <section className={css.sheet} aria-label={t('preview')}>
            {selected.map(card => (
              <ShelfCard key={card.id} card={card} handle={handle} classes={css} />
            ))}
          </section>
        ) : null}
      </main>
    </Page>
  );
};

export default ShelfCardPageComponent;
