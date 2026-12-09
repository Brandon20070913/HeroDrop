import { useEffect, useState } from 'react';

import { apiBaseUrl } from '../../util/api';

const NOT_COUNTING = { counting: false, hearts: null };

/**
 * CapeSwap listing stats (fix #33): asks the server whether it counts views (and AI questions),
 * and for the hearts on these listings. Only the signed-in seller's own listings are answered.
 * Until the answer comes, and when anything fails, nothing is counted, so no number shows.
 *
 * @param {Array<Object>} listings the seller's listings on the page
 * @returns {{ counting: boolean, hearts: Object|null }} hearts: { listingId: n }
 */
const useListingStats = listings => {
  const [stats, setStats] = useState(NOT_COUNTING);
  const ids = (listings || [])
    .filter(l => ['published', 'closed'].includes(l?.attributes?.state))
    .map(l => l.id.uuid)
    .join(',');

  useEffect(() => {
    if (!ids || typeof window === 'undefined' || typeof window.fetch !== 'function') {
      return undefined;
    }
    let active = true;
    window
      .fetch(`${apiBaseUrl()}/api/capeswap/listing-stats?ids=${encodeURIComponent(ids)}`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
      .then(res => (res.ok ? res.json() : null))
      .then(body => {
        if (active && body?.ok) {
          setStats({ counting: !!body.counting, hearts: body.hearts || null });
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [ids]);

  return stats;
};

export default useListingStats;
