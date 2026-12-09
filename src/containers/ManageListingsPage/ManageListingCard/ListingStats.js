import React from 'react';

import { useIntl } from '../../../util/reactIntl';
import { useFirst } from '../../../util/capeswapFirsts';

import css from './ManageListingCard.module.css';

const VIEW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const countOf = n => (Number.isInteger(n) && n > 0 ? n : 0);

/**
 * Views in the last 30 days, from the listing's metadata.capeswapStats.views ({ day: n }),
 * which the server keeps (server/api-util/capeswapListingStats).
 *
 * @param {Object?} stats metadata.capeswapStats
 * @param {number?} nowMs
 * @returns {number}
 */
export const viewsLast30Days = (stats, nowMs = Date.now()) => {
  const keep = new Set();
  for (let i = 0; i < VIEW_DAYS; i += 1) {
    keep.add(new Date(nowMs - i * DAY_MS).toISOString().slice(0, 10));
  }
  return Object.entries(stats?.views || {}).reduce(
    (sum, [day, n]) => (keep.has(day) ? sum + countOf(n) : sum),
    0
  );
};

/**
 * All photo requests on the listing (metadata.photoRequests), each counting the buyers who
 * asked for that angle.
 *
 * @param {Object?} metadata
 * @returns {number}
 */
export const photoRequestTotal = metadata =>
  (Array.isArray(metadata?.photoRequests) ? metadata.photoRequests : []).reduce(
    (sum, r) => sum + Math.max(1, countOf(r?.count)),
    0
  );

/**
 * CapeSwap listing stats (fix #33) on a card of "Your listings": views in the last 30 days,
 * hearts, photo requests and questions asked with AI. A number shows only when it's really
 * counted: views and AI questions while the server counts them, hearts once the server has
 * read them, photo requests while that feature is on.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @param {boolean} props.counting the server counts views and AI questions
 * @param {number|null} props.hearts null when not known
 * @param {boolean} props.showQuestions "Ask about this item" is on
 * @returns {JSX.Element|null}
 */
const ListingStats = props => {
  const { listing, counting = false, hearts = null, showQuestions = false } = props;
  const intl = useIntl();
  const photoRequestsOn = useFirst('photoRequest');
  const { state, title, metadata } = listing?.attributes || {};
  if (!['published', 'closed'].includes(state)) {
    return null;
  }
  const saved = metadata?.capeswapStats;
  const items = [];
  if (counting) {
    items.push({ id: 'views', count: viewsLast30Days(saved) });
  }
  if (Number.isInteger(hearts)) {
    items.push({ id: 'hearts', count: hearts });
  }
  if (photoRequestsOn) {
    items.push({ id: 'photoRequests', count: photoRequestTotal(metadata) });
  }
  const questions = countOf(saved?.aiQuestions);
  if ((counting && showQuestions) || questions > 0) {
    items.push({ id: 'aiQuestions', count: questions });
  }
  if (items.length === 0) {
    return null;
  }
  return (
    <ul
      className={css.stats}
      aria-label={intl.formatMessage({ id: 'HeroDrop.listingStats.label' }, { title })}
    >
      {items.map(item => (
        <li key={item.id} className={css.statsItem}>
          {intl.formatMessage({ id: `HeroDrop.listingStats.${item.id}` }, { count: item.count })}
        </li>
      ))}
    </ul>
  );
};

export default ListingStats;
