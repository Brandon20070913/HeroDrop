/**
 * CapeSwap one-tap feature 16, Ask CapeSwap: the only things the help assistant may answer
 * from. Each source has an id, the page it is on and that page's address, so every answer
 * names where it comes from.
 *
 *   - the Customer Service page's questions and answers (src/config/configHeroDropHelp.js)
 *   - the Fees, Shipping rules and Returns and refunds pages and the Terms of Service (the
 *     buyer and seller rules), read from Console, so an edit there reaches the assistant
 *     within the hour
 *   - CapeSwap Premium and Gold, and the seller badges, from the site's own texts
 *
 * No account data of anyone is ever a source.
 */
const help = require('../../../src/config/configHeroDropHelp');
const policy = require('../../../src/config/configHeroDropPolicy');
const premium = require('../../../src/config/configHeroDropPremium');
const gold = require('../../../src/config/configHeroDropGold');
const money = require('../../../src/config/configMoney');
const messages = require('../../../src/translations/en.json');
const trust = require('../../../src/config/configCapeSwapTrust');
const {
  sellerBadgeMeaningKey,
  sellerBadgeNameKey,
  sellerBadgeRuleKey,
} = require('../../../src/util/capeswapSellerBadgesCore');
const { isLaunchBasicOn } = require('../capeswapLaunchBasics/switches');
const { isNew12On } = require('../capeswapNew12/switches');
const { withSwappedAnswers } = require('../../../src/util/capeswapLineSwaps');
const { withSwitchQuestions } = require('../../../src/util/capeswapHelpQuestions');
const { isBuyingOn } = require('../capeswapBuying/switches');
const allSellerProtectionWording = require('../../../src/config/configSellerProtectionWording');
const { isAntiSwapOn, isSealedProtectionOn } = require('../capeswapClaims/switches');
const { orderCompletesSentence } = require('../../../src/config/configOrderCompletes');
const {
  hasPlaceholder,
  sellerProtectionPageData,
  withLostOrBroken,
  withPageChanges,
} = require('../../../src/util/capeswapSellerProtectionCore');
const {
  SALES_FOR_TRUSTED_BADGE,
  QUALIFYING_SALE_MIN_CENTS,
} = require('../../../src/util/capeswapSellerStatsCore');

const CACHE_MS = 60 * 60 * 1000;
const MAX_PAGE_CHARS = 12000;

const POLICY_NAMES = { fees: 'Fees', shipping: 'Shipping rules', returns: 'Returns and refunds' };
const TERMS_PAGE_ID = 'terms-of-service';
const TERMS = { id: 'terms', page: 'Terms of Service', path: '/terms-of-service' };

let cached = null;

const plain = text =>
  `${text || ''}`
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#]+/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();

/**
 * The Terms of Service without the lines about the Trusted Seller badge, while that badge is
 * retired (configCapeSwapTrust.js): the assistant must not offer a badge nobody can earn. Only
 * what the assistant reads changes. The Terms page itself is the lawyer's.
 */
const RETIRED_BADGE = /trusted seller/i;
const withoutRetiredBadge = text =>
  trust.switches?.retireTrustedSeller === true
    ? `${text || ''}`
        .split('\n')
        .filter(line => !RETIRED_BADGE.test(line))
        .join('\n')
    : text;

const fill = (text, values) =>
  `${text || ''}`.replace(/\{(\w+)\}/g, (all, name) =>
    values[name] !== undefined ? values[name] : all
  );

const usd = n => `$${n}`;

// "{days, plural, one {# day} other {# days}}" with its number, then the plain {name} values
const fillPlural = (text, values) =>
  fill(
    `${text || ''}`.replace(
      /\{(\w+), plural, one \{([^}]*)\} other \{([^}]*)\}\}/g,
      (all, name, one, other) =>
        Number.isFinite(values[name])
          ? (values[name] === 1 ? one : other).replace(/#/g, values[name])
          : all
    ),
    values
  );

/**
 * Trust rebuild 3-1 (owner's decision 8): the six seller badges, their plain meaning and rule,
 * from the site's texts and the numbers in configCapeSwapTrust.js.
 */
const sellerBadgesSource = () => {
  const b = trust.sellerBadges || {};
  const set = trust.badgeNameSet || 'original';
  const values = {
    'truth-teller': { last: b.truthTellerLastSales, min: b.minCompletedSales },
    'id-verified': {},
    speedster: {
      days: b.speedsterMaxBusinessDays,
      last: b.speedsterLastSales,
      min: b.minCompletedSales,
    },
    'on-patrol': { sales: b.onPatrolSales, days: b.onPatrolDays },
    'fan-favorite': { percent: b.fanFavoriteMinPositivePercent, reviews: b.fanFavoriteMinReviews },
    'team-up': { buyers: b.teamUpRepeatBuyers },
  };
  // Launch basics, Build 3: the ID badge is "ID checked", explained by its one sentence
  const idChecked = isLaunchBasicOn('idChecked');
  const lines = (b.order || []).map(id => {
    if (idChecked && id === 'id-verified') {
      const name = messages['HeroDrop.launch.idChecked.name'];
      const sentence = messages['HeroDrop.launch.idChecked.sentence'];
      return name && sentence ? `${name}: ${sentence}` : null;
    }
    // The ID badge is "ID checked" in every case, with no meaning line
    const name = messages[sellerBadgeNameKey(id, set)];
    const meaningKey = sellerBadgeMeaningKey(id);
    const meaning = meaningKey ? messages[meaningKey] : null;
    const rule = fillPlural(messages[sellerBadgeRuleKey(id)], values[id] || {});
    if (!name || !rule || (meaningKey && !meaning)) {
      return null;
    }
    return meaning ? `${name} (${meaning}): ${rule}` : `${name}: ${rule}`;
  });
  return {
    id: 'seller-badges',
    page: 'Seller badges',
    title: 'Seller badges',
    path: null,
    text: [
      messages['HeroDrop.sellerBadges.rulesIntro'],
      ...lines,
      messages['HeroDrop.sellerTrust.guaranteeNote'],
    ]
      .filter(Boolean)
      .join('\n'),
  };
};

/**
 * The Customer Service page: one source per question.
 */
const customerServiceSources = () =>
  // Launch basics, Build 5: while it is on, the payout is counted from delivery
  // Questions about a part of the site with its own switch count only while it is on
  withSwitchQuestions(
    // Sealed item protection: the claim answers with the new rules while it is on
    withSwappedAnswers(
      isLaunchBasicOn('payoutAfterDelivery')
        ? withSwappedAnswers(help.topics || [], help.afterDeliveryLines)
        : help.topics || [],
      isSealedProtectionOn()
        ? isAntiSwapOn()
          ? { ...help.sealedLines, ...help.antiSwapLines }
          : help.sealedLines
        : null
    ),
    help.switchQuestions,
    id => isBuyingOn(id)
  ).reduce(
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
  // Sealed item protection: the new rules while SEALED_PROTECTION is on
  // (anti-swap round 2 too; its page has a placeholder, so it is left out until approved)
  const sellerProtectionWording = allSellerProtectionWording.wordingFor(
    isSealedProtectionOn(),
    isAntiSwapOn()
  );
  // Launch basics, Build 4: Seller Protection, once it is on and its words are final
  if (isLaunchBasicOn('sellerProtection') && !hasPlaceholder(sellerProtectionWording.page)) {
    sources.push({
      id: 'seller-protection',
      page: sellerProtectionWording.page.title,
      title: sellerProtectionWording.page.title,
      path: '/seller-protection',
      text: pageText(
        sellerProtectionPageData(
          sellerProtectionWording,
          undefined,
          orderCompletesSentence(isLaunchBasicOn('payoutAfterDelivery'))
        )
      ),
    });
  }
  if (premium.premiumOn) {
    const values = {
      monthly: usd(premium.monthlyPriceUsd),
      yearly: usd(premium.yearlyPriceUsd),
      // The rewards perk's numbers (CapeSwap Rewards, new 12, 12)
      percent: premium.rewardsRatePercent?.premium,
      cap: usd(premium.rewardsMonthlyCapUsd),
    };
    // User friction Q8: the members' email only once it is sent; "a paid membership" with Gold on
    const perks = ['badge', 'featured']
      .concat(premium.firstLookEmailOn === true ? ['firstLook'] : [])
      // CapeSwap Rewards: only while its switch is on (new 12, 12; NEW12_REWARDS_ENABLED)
      .concat(isNew12On('rewards') ? ['rewards'] : []);
    const withGold = gold.goldOn === true;
    sources.push({
      id: 'premium',
      page: 'CapeSwap Premium',
      title: 'CapeSwap Premium membership',
      path: premium.pagePath || '/premium',
      text: [
        withGold
          ? textsOf('HeroDrop.gold.page.', ['premiumIntro'], values)
          : textsOf('HeroDrop.premium.page.', ['intro'], values),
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
          // User friction Q6: names every kind of discount
          'note.oneDiscountAny',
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
  if (trust.switches?.retireTrustedSeller === true) {
    sources.push(sellerBadgesSource());
    return sources;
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
    const data = response?.data?.data;
    const sellerProtectionWording = allSellerProtectionWording.wordingFor(isSealedProtectionOn());
    // Launch basics, Build 4: "Lost or broken in shipping", once it is on and its words are final
    const lostOrBrokenOn =
      pageId === policy.pages?.shipping &&
      isLaunchBasicOn('sellerProtection') &&
      !hasPlaceholder(sellerProtectionWording.lostOrBroken);
    // Anti-swap round 2: the Returns page with its $150 rules, as the site shows it
    const shown =
      pageId === policy.pages?.returns && isAntiSwapOn()
        ? withPageChanges(data, allSellerProtectionWording.antiSwapReturns)
        : data;
    const text = pageText(
      lostOrBrokenOn ? withLostOrBroken(shown, sellerProtectionWording) : shown
    );
    return pageId === TERMS_PAGE_ID ? withoutRetiredBadge(text) : text;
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
  const all = pages.concat([{ ...TERMS, pageId: TERMS_PAGE_ID }]);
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
