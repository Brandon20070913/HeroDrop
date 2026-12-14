// Launch basics, Build 4: the help assistant reads Seller Protection only once it is on and its
// words are final, never the placeholders
const wording = require('../../../src/config/configSellerProtectionWording');
const { siteSources, loadSources, clearCacheForTests } = require('../capeswapAi/helpSources');

const withEnv = async (value, fn) => {
  const before = process.env.LAUNCH_SELLER_PROTECTION_ENABLED;
  if (value === undefined) {
    delete process.env.LAUNCH_SELLER_PROTECTION_ENABLED;
  } else {
    process.env.LAUNCH_SELLER_PROTECTION_ENABLED = value;
  }
  try {
    return await fn();
  } finally {
    if (before === undefined) {
      delete process.env.LAUNCH_SELLER_PROTECTION_ENABLED;
    } else {
      process.env.LAUNCH_SELLER_PROTECTION_ENABLED = before;
    }
  }
};

const shippingAsset = {
  sections: [
    {
      sectionType: 'article',
      title: { content: 'Shipping rules' },
      blocks: [{ text: { fieldType: 'markdown', content: '## For buyers\n\n---\n\nQuestions?' } }],
    },
  ],
};
const sdk = {
  assetByAlias: async ({ path }) =>
    path === 'content/pages/shipping.json' ? { data: { data: shippingAsset } } : { data: {} },
};
const shippingText = async () => {
  clearCacheForTests();
  const sources = await loadSources(sdk);
  return sources.find(s => s.path === '/p/shipping')?.text || '';
};
const hasSellerProtection = () => siteSources().some(s => s.id === 'seller-protection');

describe('Launch basics, Build 4: the help assistant', () => {
  const placeholders = JSON.parse(JSON.stringify(wording));
  afterEach(() => {
    Object.assign(wording.page, placeholders.page);
    Object.assign(wording.lostOrBroken, placeholders.lostOrBroken);
  });

  it('never reads the placeholders, even while on', async () => {
    wording.page.updated = '[PLACEHOLDER: the date]';
    wording.lostOrBroken.text = '**[PLACEHOLDER]** Words to come.';
    await withEnv('true', async () => {
      expect(hasSellerProtection()).toBe(false);
      expect(await shippingText()).not.toMatch(/Lost or broken|PLACEHOLDER/);
    });
  });

  it('reads the final words while on, and nothing while off', async () => {
    Object.assign(wording.page, {
      updated: 'Last updated January 2, 2027',
      description: 'About Seller Protection.',
      shortVersion: 'Short words.',
      text: 'Long words.',
    });
    wording.lostOrBroken.text = 'The lost or broken rule.';
    await withEnv('true', async () => {
      const source = siteSources().find(s => s.id === 'seller-protection');
      expect(source.path).toBe('/seller-protection');
      expect(source.text).toContain('Long words.');
      const text = await shippingText();
      expect(text).toContain('Lost or broken in shipping');
      expect(text).toContain('The lost or broken rule.');
    });
    await withEnv(undefined, async () => {
      expect(hasSellerProtection()).toBe(false);
      expect(await shippingText()).not.toContain('Lost or broken');
    });
  });
});
