/**
 * CapeSwap one-tap feature 16, Ask CapeSwap: the only things the help assistant may answer
 * from. Each source has an id, the page it is on and that page's address, so every answer
 * names where it comes from.
 *
 *   - the Customer Service page's questions and answers (src/config/configHeroDropHelp.js)
 *   - the Fees, Shipping rules and Returns and refunds pages and the Terms of Service (the
 *     buyer and seller rules), read from Console, so an edit there reaches the assistant
 *     within the hour
 *   - CapeSwap Premium and Gold, and the Trusted Seller badge, from the site's own texts
 *
 * No account data of anyone is ever a source.
 */
const help = require('../../../src/config/configHeroDropHelp');
const policy = require('../../../src/config/configHeroDropPolicy');
const premium = require('../../../src/config/configHeroDropPremium');
const gold = require('../../../src/config/configHeroDropGold');
const money = require('../../../src/config/configMoney');
const messages = require('../../../src/translations/en.json');
const {
  SALES_FOR_TRUSTED_BADGE,
  QUALIFYING_SALE_MIN_CENTS,
} = require('../../../src/util/capeswapSellerStatsCore');

const CACHE_MS = 60 * 60 * 1000;
const MAX_PAGE_CHARS = 12000;

const POLICY_NAMES = { fees: 'Fees', shipping: 'Shipping rules', returns: 'Returns and refunds' };
const TERMS = { id: 'terms', page: 'Terms of Service', path: '/terms-of-service' };

let cached = null;

const plain = text =>
  `${text || ''}`
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#]+/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();

const fill = (text, values) =>
  `${text || ''}`.replace(/\{(\w+)\}/g, (all, name) =>
    values[name] !== undefined ? values[name] : all
  );

const usd = n => `$${n}`;

/**
 * The Customer Service page: one source per question.
 */
const customerServiceSources = () =>
  (help.topics || []).reduce(
    (all, topic) =>
      all.concat(
        (topic.questions || []).map(q => ({
          id: `help-${q.id}`,
          page: 'Customer Service',
          title: q.question,
          path: `/customer-service#${q.id}`,
          text: (q.answer || [])
            .map(line =>
              Array.isArray(line) ? line.map(l => `- ${plain(l)}`).join('\n') : plain(line)
            )
            .join('\n'),
        }))
      ),
    []
  );

const textsOf = (prefix, keys, values) =>
  keys
    .map(key => messages[`${prefix}${key}`])
    .filter(Boolean)
    .map(text => fill(text, values))
    .join('\n');

/**
 * Premium, Gold and the Trusted Seller badge, from the site's texts.
 */
const siteSources = () => {
  const sources = [];
  if (premium.premiumOn) {
    const values = {
      monthly: usd(premium.monthlyPriceUsd),
      yearly: usd(premium.yearlyPriceUsd),
    };
    const perks = ['badge', 'featured', 'firstLook'].concat(premium.rewardsOn ? ['rewards'] : []);
    sources.push({
      id: 'premium',
      page: 'CapeSwap Premium',
      title: 'CapeSwap Premium membership',
      path: premium.pagePath || '/premium',
      text: [
        textsOf('HeroDrop.premium.page.', ['intro'], values),
        textsOf('HeroDrop.premium.page.perk.', perks.map(p => `${p}.text`), values),
        textsOf(
          'HeroDrop.premium.page.terms.',
          ['price', 'renewal', 'cancel', 'payment', 'badge'],
          values
        ),
      ].join('\n'),
    });
  }
  if (gold.goldOn && premium.premiumOn) {
    const values = {
      percent: gold.goldDiscountPercent,
      sellerFee: money.sellerFeePercent,
      yearly: usd(gold.yearlyPriceUsd),
    };
    sources.push({
      id: 'gold',
      page: 'CapeSwap Premium',
      title: 'CapeSwap Gold membership',
      path: premium.pagePath || '/premium',
      text: textsOf(
        'HeroDrop.gold.page.',
        [
          'intro',
          'discount.text',
          'yearlyLine',
          'terms',
          'note.oneDiscount',
          'note.sellerFee',
          'note.start',
          'note.separate',
          'note.cancel',
          'note.payment',
        ],
        values
      ),
    });
  }
  const trustedValues = {
    needed: SALES_FOR_TRUSTED_BADGE,
    amount: usd(QUALIFYING_SALE_MIN_CENTS / 100),
  };
  sources.push({
    id: 'trusted-seller',
    page: 'Trusted Seller badge',
    title: 'The Trusted Seller badge',
    path: null,
    text: [
      fill(messages['HeroDrop.badge.explain'], trustedValues),
      fill(messages['HeroDrop.profile.badge.progressText'], trustedValues),
    ]
      .filter(Boolean)
      .join('\n'),
  });
  return sources;
};

/**
 * The words of a Console page (its section and block titles and texts).
 */
const pageText = data =>
  (data?.sections || [])
    .reduce((all, section) => {
      const parts = [section?.title?.content, section?.description?.content];
      (section?.blocks || []).forEach(block => {
        parts.push(block?.title?.content, block?.text?.content);
      });
      return all.concat(parts.filter(p => typeof p === 'string' && p.trim()).map(plain));
    }, [])
    .join('\n')
    .slice(0, MAX_PAGE_CHARS);

const loadPage = async (sdk, pageId) => {
  try {
    const response = await sdk.assetByAlias({
      path: `content/pages/${pageId}.json`,
      alias: 'latest',
    });
    return pageText(response?.data?.data);
  } catch (e) {
    return '';
  }
};

/**
 * The policy pages and the Terms of Service, read from Console. A page that can't be read is
 * left out.
 */
const consoleSources = async sdk => {
  const pages = policy.linksOn
    ? Object.keys(POLICY_NAMES)
        .map(key => ({ key, pageId: policy.pages?.[key] }))
        .filter(p => typeof p.pageId === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(p.pageId))
        .map(p => ({
          id: p.key,
          page: POLICY_NAMES[p.key],
          path: `/p/${p.pageId}`,
          pageId: p.pageId,
        }))
    : [];
  const all = pages.concat([{ ...TERMS, pageId: 'terms-of-service' }]);
  const texts = await Promise.all(all.map(p => loadPage(sdk, p.pageId)));
  return all
    .map((p, i) => ({ id: p.id, page: p.page, title: p.page, path: p.path, text: texts[i] }))
    .filter(p => p.text);
};

/**
 * Every source, kept for an hour.
 *
 * @param {Object} sdk a Sharetribe SDK (a visitor's is fine: these pages are public)
 * @returns {Promise<Array<{ id, page, title, path, text }>>}
 */
const loadSources = async sdk => {
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.sources;
  }
  const fromConsole = await consoleSources(sdk);
  const sources = fromConsole.concat(customerServiceSources(), siteSources());
  cached = { at: Date.now(), sources };
  return sources;
};

const clearCacheForTests = () => {
  cached = null;
};

module.exports = {
  loadSources,
  customerServiceSources,
  siteSources,
  pageText,
  clearCacheForTests,
};
