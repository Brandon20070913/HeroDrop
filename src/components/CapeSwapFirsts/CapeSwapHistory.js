import React, { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useHistory } from 'react-router-dom';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch, useFirst } from '../../util/capeswapFirsts';
import { cleanHistory, editionComparisonOf } from '../../util/capeswapHistoryCore';
import { historyPrefillOf } from '../../util/capeswapHistory';
import { createResourceLocatorString } from '../../util/routes';
import {
  createSlug,
  LISTING_PAGE_PARAM_TYPE_DRAFT,
  LISTING_PAGE_PENDING_APPROVAL_VARIANT,
} from '../../util/urlHelpers';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap History (17).
 *
 * - SellThisAgain: on the buyer's completed order, "Sell this on CapeSwap". It starts a draft
 *   with the item's title, fields and edition number (no photos: the seller adds their own),
 *   and the server adds the item's CapeSwap history to it. A second click goes back to that
 *   listing.
 * - HistoryPanel: on the listing page, "Sold on CapeSwap in Feb 2027 · Like new then · same
 *   edition number", one line per earlier sale here. No prices and no usernames.
 *
 * Nothing shows while the feature is switched off.
 */

// The order is completed (src/transactions/transactionProcessPurchase.js states)
const COMPLETED_STATES = ['completed', 'reviewed', 'reviewed-by-customer', 'reviewed-by-provider'];
const COLLECTION_LISTING_TYPE = 'capeswap-collection';

// The template's store passes the SDK to thunks
const createDraftThunk = prefill => (dispatch, getState, sdk) =>
  sdk.ownListings.createDraft(prefill, { expand: true }).then(res => res.data.data.id.uuid);

/**
 * @component
 * @param {Object} props
 * @param {string} props.transactionId
 * @param {'customer'|'provider'} props.transactionRole
 * @param {string} props.processState
 * @param {Object} props.listing the order's listing
 * @param {Array<Object>} props.listingFields config.listing.listingFields
 * @param {string?} props.categoryKey config.categoryConfiguration.key
 * @param {Function?} props.createDraft tests: (prefill) => Promise<listingId>
 * @returns {JSX.Element|null}
 */
export const SellThisAgain = props => {
  const {
    transactionId,
    transactionRole,
    processState,
    listing,
    listingFields,
    categoryKey,
    createDraft,
  } = props;
  const isOn = useFirst('capeswapHistory');
  const dispatch = useDispatch();
  const routes = useRouteConfiguration();
  const history = useHistory();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // A draft made on an earlier try that didn't link: linked again instead of making another
  const [draftId, setDraftId] = useState(null);

  const attributes = listing?.attributes || {};
  if (
    !isOn ||
    transactionRole !== 'customer' ||
    !transactionId ||
    !COMPLETED_STATES.includes(processState) ||
    !listing?.id ||
    attributes.deleted ||
    attributes.publicData?.listingType === COLLECTION_LISTING_TYPE
  ) {
    return null;
  }

  const goTo = (listingId, state) => {
    const params = { id: listingId, slug: createSlug(attributes.title || 'listing') };
    const path =
      state === 'draft'
        ? createResourceLocatorString(
            'EditListingPage',
            routes,
            { ...params, type: LISTING_PAGE_PARAM_TYPE_DRAFT, tab: 'details' },
            {}
          )
        : state === 'pendingApproval'
        ? createResourceLocatorString(
            'ListingPageVariant',
            routes,
            { ...params, variant: LISTING_PAGE_PENDING_APPROVAL_VARIANT },
            {}
          )
        : createResourceLocatorString('ListingPage', routes, params, {});
    history.push(path);
  };

  const onSell = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const started = await firstsFetch('/api/firsts/history/start', { transactionId });
      if (!started.ok) {
        throw new Error(started.error || 'failed');
      }
      if (started.listingId) {
        goTo(started.listingId, started.state);
        return;
      }
      const prefill = historyPrefillOf(listing, listingFields, categoryKey);
      const make = createDraft || (p => dispatch(createDraftThunk(p)));
      const listingId = draftId || (await make(prefill));
      setDraftId(listingId);
      const linked = await firstsFetch('/api/firsts/history/link', { transactionId, listingId });
      if (!linked.ok) {
        throw new Error(linked.error || 'failed');
      }
      goTo(listingId, 'draft');
    } catch (e) {
      setFailed(true);
      setBusy(false);
    }
  };

  const titleId = `sell-again-${transactionId}`;
  return (
    <section className={css.sellAgain} aria-labelledby={titleId}>
      <h2 className={css.checkoutCardTitle} id={titleId}>
        <FormattedMessage id="HeroDrop.firsts.history.sellTitle" />
      </h2>
      <p className={css.checkoutHint}>
        <FormattedMessage id="HeroDrop.firsts.history.sellText" />
      </p>
      <button type="button" className={css.sellAgainButton} onClick={onSell} disabled={busy}>
        <FormattedMessage
          id={busy ? 'HeroDrop.firsts.history.sellBusy' : 'HeroDrop.firsts.history.sellButton'}
        />
      </button>
      {failed ? (
        <p className={css.requestError} role="alert">
          <FormattedMessage id="HeroDrop.firsts.history.sellFailed" />
        </p>
      ) : null}
    </section>
  );
};

const monthOf = (intl, monthYear) => {
  const [year, month] = monthYear.split('-').map(Number);
  return intl.formatDate(new Date(Date.UTC(year, month - 1, 15)), {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @param {Array<Object>} props.listingFields config.listing.listingFields (condition names)
 * @returns {JSX.Element|null}
 */
export const HistoryPanel = props => {
  const { listing, listingFields = [] } = props;
  const intl = useIntl();
  const isOn = useFirst('capeswapHistory');
  const { publicData = {}, metadata = {} } = listing?.attributes || {};
  const history = cleanHistory(metadata.history);
  if (!isOn || history.length === 0) {
    return null;
  }
  const conditionOptions =
    (listingFields || []).find(f => f?.key === 'condition')?.enumOptions || [];
  const conditionName = option => conditionOptions.find(o => `${o.option}` === option)?.label;

  // Newest first
  const entries = [...history].reverse();
  return (
    <section className={css.history} aria-labelledby="capeswap-history-title">
      <h2 className={css.historyTitle} id="capeswap-history-title">
        <FormattedMessage id="HeroDrop.firsts.history.title" />
      </h2>
      <ul className={css.historyList}>
        {entries.map((entry, i) => {
          const condition = entry.conditionThen ? conditionName(entry.conditionThen) : null;
          const edition = editionComparisonOf(entry, publicData);
          const parts = [
            <FormattedMessage
              key="sold"
              id="HeroDrop.firsts.history.sold"
              values={{ month: monthOf(intl, entry.monthYear) }}
            />,
            condition ? (
              <FormattedMessage
                key="condition"
                id="HeroDrop.firsts.history.conditionThen"
                values={{ condition }}
              />
            ) : null,
            edition === 'same' ? (
              <FormattedMessage key="edition" id="HeroDrop.firsts.history.sameEdition" />
            ) : edition === 'changed' ? (
              <strong key="edition" className={css.historyChanged}>
                <FormattedMessage id="HeroDrop.firsts.history.editionChanged" />
              </strong>
            ) : null,
          ].filter(Boolean);
          return (
            <li key={`${entry.monthYear}-${i}`} className={classNames(css.historyItem)}>
              {parts.map((part, j) => (
                <React.Fragment key={j}>
                  {j > 0 ? <span aria-hidden="true"> · </span> : null}
                  {part}
                </React.Fragment>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default HistoryPanel;
