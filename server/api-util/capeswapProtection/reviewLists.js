/**
 * CapeSwap protection suite: open claims that a person should look at first, for the admin
 * review page: a return whose weight is off, and a factory stamp that differs or couldn't be
 * compared.
 */
const claimsCore = require('../../../src/util/capeswapClaimsCore');
const { idOf } = require('../capeswapFirsts/integration');
const orders = require('../capeswapClaims/orders');

const OPEN_LAST_STEPS = [
  ...claimsCore.CLAIM_OPEN_STEPS,
  ...claimsCore.STEP_NAMES.filter(n => claimsCore.RETURN_STATES.includes(claimsCore.STEPS[n].to)),
];
const MAX_PAGES = 10;

const openClaimOrders = async (client, env = process.env, { transport } = {}) => {
  const stamps = [];
  const weights = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await client.get('transactions/query', {
      lastTransitions: OPEN_LAST_STEPS.join(','),
      include: 'listing',
      perPage: 100,
      page,
    });
    const listings = new Map(
      (result?.included || []).filter(r => r.type === 'listing').map(l => [idOf(l.id), l])
    );
    for (const tx of result?.data || []) {
      const listing = listings.get(idOf(tx.relationships?.listing?.data?.id)) || null;
      const evidence = await orders.fullEvidenceOf({ tx, listing }, 'admin', env, { transport });
      const row = {
        id: idOf(tx.id),
        title: listing?.attributes?.title || '',
        state: evidence.claimState,
        since: evidence.lastTransitionedAt,
      };
      const stamp = evidence.returnStamp;
      if (stamp?.saved && stamp.result !== 'match') {
        stamps.push({ ...row, stamp });
      }
      if (evidence.weightAudit?.held) {
        weights.push({ ...row, weightAudit: evidence.weightAudit });
      }
    }
    if (page >= (result?.meta?.totalPages || 1)) {
      break;
    }
  }
  return { stamps, weights };
};

module.exports = { openClaimOrders, OPEN_LAST_STEPS };
