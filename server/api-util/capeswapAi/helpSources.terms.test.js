/**
 * Rival Radar, finding 5: the Trusted Seller badge is retired, so the help assistant doesn't read
 * about it, not even from the Terms of Service, where the lines stay until the lawyer has
 * changed them.
 */
const trust = require('../../../src/config/configCapeSwapTrust');
const { clearCacheForTests, loadSources } = require('./helpSources');

const TERMS = [
  '### 13.4 - Failed Deals',
  '',
  'A Buyer with 3 failed deals cannot place Orders for 30 days.',
  '',
  '### 13.5 - Trusted Seller Badge',
  '',
  'Sellers earn the Trusted Seller badge after 10 completed sales. We can remove the badge from a Seller who breaks these Terms.',
  '',
  '### 13.6 - Refunds',
  '',
  'A Buyer can ask for a refund if Goods do not arrive.',
].join('\n');

const sdk = {
  assetByAlias: async ({ path }) =>
    path === 'content/pages/terms-of-service.json'
      ? { data: { data: { sections: [{ blocks: [{ text: { content: TERMS } }] }] } } }
      : Promise.reject(new Error('not found')),
};

describe('help assistant: the retired Trusted Seller badge', () => {
  beforeEach(() => clearCacheForTests());
  afterAll(() => clearCacheForTests());

  it('is in none of its sources, and the rest of the Terms is', async () => {
    expect(trust.switches.retireTrustedSeller).toBe(true);
    const sources = await loadSources(sdk);
    expect(JSON.stringify(sources)).not.toMatch(/trusted seller/i);
    const terms = sources.find(s => s.id === 'terms').text;
    expect(terms).toContain('A Buyer with 3 failed deals cannot place Orders for 30 days.');
    expect(terms).toContain('13.6 - Refunds');
    expect(terms).toContain('A Buyer can ask for a refund if Goods do not arrive.');
  });
});
