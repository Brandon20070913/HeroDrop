/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the rules, tested against what the owner asked
 * for. Every listing, order and person here is made up for the test only.
 */
import settings from '../config/configCapeSwapBuying';
import {
  COMPLETED_TRANSITIONS,
  CANCEL_OR_REFUND_TRANSITIONS,
  PAID_TRANSITIONS,
  isPaidOrder,
  paidAtOf,
} from './capeswapSellerStatsCore';
import {
  FLAG_ID,
  RAW,
  SOLD_VERSION,
  canHaveKey,
  topCategoryOf,
  gradedPartOf,
  keyAnswersOf,
  priceCheckKeyOf,
  isGradedKey,
  soldRecordOf,
  paidRecordOf,
  soldRecordIn,
  hasSoldRecord,
  soldEntryOf,
  salesOfKey,
  compareStatsOf,
  priceLabelOf,
  lastSoldOf,
  suggestedRangeOf,
  activeStatsOf,
  shownHeartsOf,
  priceHistoryIn,
  priceHistoryWith,
  shownPriceChangesOf,
  soldPageOf,
} from './capeswapPriceCheckCore';

const DAY = 86400000;
const NOW = Date.parse('2026-12-16T12:00:00.000Z');
const usd = amount => ({ amount, currency: 'USD' });
const daysAgo = days => new Date(NOW - days * DAY).toISOString();
const unique = list => Array.from(new Set(list));

// ================ Made-up listings ================ //

const COMIC = {
  categoryLevel1: 'comics',
  itemIdentity: { brand: 'Marvel', line: 'The Amazing Spider-Man (1963)', edition: '' },
  itemNumber: '300',
  universe: 'marvel',
  condition: 'very-good',
};
const CARD = {
  categoryLevel1: 'trading-cards',
  itemIdentity: { brand: 'Fleer', line: '1990 Marvel Universe', edition: 'Hologram' },
  itemNumber: 'MH1',
  universe: 'marvel',
  condition: 'like-new',
};
const LEGO = {
  categoryLevel1: 'lego-sets',
  itemNumber: '75192',
  universe: 'star-wars',
  condition: 'new-sealed',
};
const FIGURE = {
  categoryLevel1: 'action-figures',
  itemIdentity: { brand: 'Hasbro', line: 'Marvel Legends', edition: '' },
  itemNumber: 'F3697',
  universe: 'marvel',
  condition: 'good',
};

const comic = (changes = {}) => ({ ...COMIC, ...changes });
const comicSaid = (said, changes = {}) => ({
  ...COMIC,
  itemIdentity: { ...COMIC.itemIdentity, ...said },
  ...changes,
});

const listingOf = (publicData, { id = 'listing-1', title = 'A listing', ...extra } = {}) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: { title, publicData, ...extra },
});
const keyOf = (publicData, options) => priceCheckKeyOf(listingOf(publicData, options));

// ================ Made-up orders ================ //

const BUYER_ID = '00000000-0000-4000-8000-0000000000b1';
const SELLER_ID = '00000000-0000-4000-8000-0000000000c1';
const PEOPLE = [
  BUYER_ID,
  SELLER_ID,
  'Jane Buyer',
  'jane.buyer@example.com',
  '555-0100',
  '1 Hero Lane',
  '90210',
  'Gotham',
  'Sam Seller',
  'sam.seller@example.com',
  'only the seller reads this',
];

// The completing step happens at `at`; the steps before it a day apart before it, the steps
// after it a day apart after it
const stepsOf = (names, at) => {
  const done = names.findIndex(n => COMPLETED_TRANSITIONS.includes(n));
  const zero = done < 0 ? names.length : done;
  return names.map((transition, i) => ({
    transition,
    createdAt: new Date(Date.parse(at) + (i - zero) * DAY).toISOString(),
    by: 'system',
  }));
};

const linesOf = cents => [
  { code: 'line-item/item', unitPrice: usd(cents), quantity: 1, lineTotal: usd(cents) },
  { code: 'line-item/shipping-fee', unitPrice: usd(800), quantity: 1, lineTotal: usd(800) },
  { code: 'line-item/box-protector', unitPrice: usd(300), quantity: 1, lineTotal: usd(300) },
  {
    code: 'line-item/provider-commission',
    unitPrice: usd(cents),
    percentage: -10,
    lineTotal: usd(-Math.round(cents / 10)),
  },
];

const PAID_AND_DONE = [
  'transition/confirm-payment',
  'transition/mark-delivered',
  'transition/auto-complete',
];

const orderOf = ({
  id = 'order-1',
  cents = 5000,
  at = daysAgo(15),
  steps = PAID_AND_DONE,
  lineItems,
  metadata,
} = {}) => ({
  id: { uuid: id },
  type: 'transaction',
  attributes: {
    lastTransition: steps[steps.length - 1],
    transitions: stepsOf(steps, at),
    lineItems: lineItems || linesOf(cents),
    payinTotal: usd(cents + 1100),
    payoutTotal: usd(cents - Math.round(cents / 10) + 800),
    protectedData: {
      buyerEmail: 'jane.buyer@example.com',
      shippingDetails: {
        name: 'Jane Buyer',
        phoneNumber: '555-0100',
        address: { line1: '1 Hero Lane', postalCode: '90210', city: 'Gotham', country: 'US' },
      },
    },
    ...(metadata ? { metadata } : {}),
  },
  relationships: {
    customer: { data: { id: { uuid: BUYER_ID }, type: 'user' } },
    provider: { data: { id: { uuid: SELLER_ID }, type: 'user' } },
    listing: { data: { id: { uuid: 'listing-1' }, type: 'listing' } },
  },
});

const soldListing = (publicData = COMIC, title = 'Amazing Spider-Man #300 first Venom') => ({
  ...listingOf(publicData, {
    title,
    privateData: { note: 'only the seller reads this', sellerEmail: 'sam.seller@example.com' },
  }),
  relationships: { author: { data: { id: { uuid: SELLER_ID }, type: 'user' } } },
  author: { attributes: { profile: { displayName: 'Sam Seller' } } },
});

const PHOTO = { id: 'image-1', url: 'https://cdn.example.test/photos/venom-400.jpg' };

// Every key in a value, however deep
const keysIn = value =>
  value && typeof value === 'object'
    ? Object.entries(value).flatMap(([k, v]) => (Array.isArray(value) ? [] : [k]).concat(keysIn(v)))
    : [];
const PERSON_KEY = /buyer|seller|customer|provider|author|user|person|email|phone|address|name/i;

// A sold record as the server's list keeps it
const entryOf = (days, cents, changes = {}) => ({
  v: 1,
  key: priceCheckKeyOf(listingOf(COMIC)),
  title: 'Amazing Spider-Man #300',
  category: 'comics',
  universe: 'marvel',
  facts: { condition: 'very-good' },
  priceCents: cents,
  soldAt: daysAgo(days),
  photo: null,
  savedAt: daysAgo(days),
  txId: `order-${days}-${cents}`,
  saved: true,
  ...changes,
});
const KEY = priceCheckKeyOf(listingOf(COMIC));

// ================ The settings ================ //

describe('Price Check: the settings', () => {
  it('is switched by the server setting PRICE_CHECK', () => {
    expect(FLAG_ID).toBe('buyerPriceCheck');
    expect(settings.flags.find(f => f.id === FLAG_ID).setting).toBe('PRICE_CHECK');
    expect(settings.flags.filter(f => f.setting === 'PRICE_CHECK')).toHaveLength(1);
  });

  it("holds the owner's numbers", () => {
    const rules = settings.priceCheck;
    expect(rules.windowDays).toBe(365);
    expect(rules.minSales).toBe(3);
    expect(rules.inLinePercent).toBe(10);
    expect(rules.lastSoldRows).toBe(5);
    expect(rules.suggestMinSales).toBe(5);
    expect(rules.heartsMin).toBe(3);
    expect(rules.raiseThenDropDays).toBe(7);
  });

  it('builds a comic from its series, issue and variant, and needs the series and issue', () => {
    const { use, required } = settings.priceCheck.keyParts.comics;
    expect(use).toEqual(expect.arrayContaining(['line', 'itemNumber', 'edition']));
    expect(required).toEqual(expect.arrayContaining(['line', 'itemNumber']));
  });

  it('builds a card from its set, card number and parallel, and needs the set and number', () => {
    const { use, required } = settings.priceCheck.keyParts['trading-cards'];
    expect(use).toEqual(expect.arrayContaining(['line', 'itemNumber', 'edition']));
    expect(required).toEqual(expect.arrayContaining(['line', 'itemNumber']));
  });

  it('every category with a key needs its item or set number', () => {
    Object.values(settings.priceCheck.keyParts).forEach(parts => {
      expect(parts.use).toContain('itemNumber');
      expect(parts.required).toContain('itemNumber');
    });
  });

  it('has no key for apparel, cosplay and props, or bundles and lots', () => {
    ['apparel', 'cosplay-props', 'bundles-lots'].forEach(category => {
      expect(settings.priceCheck.keyParts[category]).toBeUndefined();
    });
  });

  it('names its constants', () => {
    expect(RAW).toBe('raw');
    expect(SOLD_VERSION).toBe(1);
  });
});

// ================ The same item ================ //

describe('Price Check: the key of a comic', () => {
  it('gives ONE key for the same comic typed differently', () => {
    const series = [
      'The Amazing Spider-Man (1963)',
      'amazing spider-man 1963',
      '  AMAZING SPIDER-MAN (1963) ',
      'Amazing  Spider-Man  (1963)',
    ];
    const issues = ['#300', '300', 'No. 300', 'no 300', ' # 300 ', '#0300', 300];
    const keys = series.flatMap(line =>
      issues.map(itemNumber => keyOf(comicSaid({ line }, { itemNumber })))
    );
    expect(keys).toHaveLength(28);
    expect(keys[0]).toEqual(expect.any(String));
    expect(unique(keys)).toEqual([keys[0]]);
  });

  it('has the category, the series and the issue in the key', () => {
    const key = keyOf(COMIC);
    expect(key.startsWith('comics#')).toBe(true);
    expect(key).toContain('amazingspiderman1963');
    expect(key).toContain('300');
  });

  it('gives a different key for a different variant', () => {
    const regular = keyOf(COMIC);
    const newsstand = keyOf(comicSaid({ edition: 'Newsstand' }));
    const second = keyOf(comicSaid({ edition: '2nd printing' }));
    expect(unique([regular, newsstand, second])).toHaveLength(3);
    // The same variant, typed differently
    expect(keyOf(comicSaid({ edition: ' newsstand ' }))).toBe(newsstand);
  });

  it('gives a different key for a different series', () => {
    const other = keyOf(comicSaid({ line: 'The Spectacular Spider-Man (1976)' }));
    expect(other).toEqual(expect.any(String));
    expect(other).not.toBe(keyOf(COMIC));
    // The same name, another year's series
    expect(keyOf(comicSaid({ line: 'The Amazing Spider-Man (1999)' }))).not.toBe(keyOf(COMIC));
  });

  it('gives a different key for a different issue', () => {
    expect(keyOf(comic({ itemNumber: '301' }))).not.toBe(keyOf(COMIC));
    expect(keyOf(comic({ itemNumber: '30' }))).not.toBe(keyOf(COMIC));
    expect(keyOf(comic({ itemNumber: '300A' }))).not.toBe(keyOf(COMIC));
    expect(keyOf(comic({ itemNumber: 'Annual 300' }))).not.toBe(keyOf(COMIC));
  });

  it('gives a different key for a different category', () => {
    const asCard = keyOf(comic({ categoryLevel1: 'trading-cards' }));
    expect(asCard).toEqual(expect.any(String));
    expect(asCard).not.toBe(keyOf(COMIC));
  });

  it('does not need the publisher', () => {
    const { line, edition } = COMIC.itemIdentity;
    expect(keyOf(comic({ itemIdentity: { line, edition } }))).toBe(keyOf(COMIC));
  });
  it('keeps a point issue, a half issue and a minus-one issue apart', () => {
    const issue = itemNumber => keyOf(comic({ itemNumber }));
    expect(issue('1.1')).not.toBe(issue('11'));
    expect(issue('1/2')).not.toBe(issue('12'));
    expect(issue('-1')).not.toBe(issue('1'));
  });

  it('keeps the marks that tell two numbers apart', () => {
    const issue = itemNumber => keyOf(comic({ itemNumber }));
    const cardNo = itemNumber => keyOf(comic({ categoryLevel1: 'trading-cards', itemNumber }));
    const all = ['1', '11', '12', '1.1', '1/2', '-1', '1-2', '1.05', '1.5'].map(issue);
    all.forEach(key => expect(key).toEqual(expect.any(String)));
    expect(new Set(all).size).toBe(all.length);
    // A card numbered 12 of 100 is not card 12100, and "2020-1" is not "2020"
    expect(cardNo('12/100')).not.toBe(cardNo('12100'));
    expect(cardNo('2020-1')).not.toBe(cardNo('2020'));
  });

  it('reads the same number written with a word, a # or zeros in front as one number', () => {
    const issue = itemNumber => keyOf(comic({ itemNumber }));
    ['#300', 'No. 300', 'no 300', 'Issue 300', 'Issue #300', 'Number 300', '0300', ' 300 '].forEach(
      typed => expect(issue(typed)).toBe(issue('300'))
    );
    const cardNo = itemNumber => keyOf(comic({ categoryLevel1: 'trading-cards', itemNumber }));
    expect(cardNo('001/165')).toBe(cardNo('1/165'));
    expect(cardNo('Card #TG-01')).toBe(cardNo('tg-1'));
  });

  it('drops the "-1" ending for LEGO sets only, and only "-1"', () => {
    const lego = itemNumber => keyOf({ categoryLevel1: 'lego-sets', itemNumber });
    expect(lego('75192-1')).toBe(lego('75192'));
    expect(lego('Set 75192-1')).toBe(lego('75192'));
    expect(lego('75192-2')).not.toBe(lego('75192'));
    const issue = itemNumber => keyOf(comic({ itemNumber }));
    expect(issue('75192-1')).not.toBe(issue('75192'));
  });

  it('gives no key for a number with anything else in it', () => {
    ['300 (2nd print)', '300!', '3,000', 'see title', '/', '-', '300/', '.5', '1..2'].forEach(
      itemNumber => expect(keyOf(comic({ itemNumber }))).toBeNull()
    );
  });
});

describe('Price Check: graded and ungraded', () => {
  const graded = (gradingCompany, gradeScore, more = {}) =>
    comic({ gradingCompany, gradeScore, certNumber: '4363925-001', ...more });

  it('never gives a graded and an ungraded copy the same key', () => {
    const raw = keyOf(COMIC);
    const slabbed = keyOf(graded('cgc', '9.8'));
    expect(raw).toEqual(expect.any(String));
    expect(slabbed).toEqual(expect.any(String));
    expect(slabbed).not.toBe(raw);
    expect(isGradedKey(slabbed)).toBe(true);
    expect(isGradedKey(raw)).toBe(false);
    expect(gradedPartOf(COMIC)).toBe(RAW);
    expect(gradedPartOf(graded('cgc', '9.8'))).not.toBe(RAW);
  });

  it('keeps CGC 9.8, CGC 9.6 and CBCS 9.8 apart', () => {
    const keys = [
      keyOf(graded('cgc', '9.8')),
      keyOf(graded('cgc', '9.6')),
      keyOf(graded('cbcs', '9.8')),
    ];
    keys.forEach(key => expect(key).toEqual(expect.any(String)));
    expect(unique(keys)).toHaveLength(3);
  });

  it('reads "9.80" and "9.8" as the same score', () => {
    const key = keyOf(graded('cgc', '9.8'));
    expect(keyOf(graded('cgc', '9.80'))).toBe(key);
    expect(keyOf(graded('cgc', ' 9.8 '))).toBe(key);
    expect(keyOf(graded('cgc', '10.0'))).toBe(keyOf(graded('cgc', '10')));
    expect(keyOf(graded('cgc', '9.0'))).not.toBe(keyOf(graded('cgc', '9.8')));
  });

  it('does not let the certificate number change the key', () => {
    expect(keyOf(graded('cgc', '9.8', { certNumber: '1111111-001' }))).toBe(
      keyOf(graded('cgc', '9.8', { certNumber: '2222222-002' }))
    );
    expect(keyOf(graded('cgc', '9.8', { certNumber: undefined }))).toBe(
      keyOf(graded('cgc', '9.8'))
    );
  });

  it("keeps an AFA score's letter and plus", () => {
    const afa = score => keyOf(comic({ ...FIGURE, gradingCompany: 'afa', gradeScore: score }));
    expect(afa('U85')).toEqual(expect.any(String));
    expect(afa('u85')).toBe(afa('U85'));
    expect(unique([afa('U85'), afa('85'), afa('85+')])).toHaveLength(3);
  });

  it.each([
    ['a grading company the site does not know', { gradingCompany: 'pgx', gradeScore: '9.8' }],
    ['a grading company typed in capitals', { gradingCompany: 'CGC', gradeScore: '9.8' }],
    ['a grading company and nothing else', { gradingCompany: 'halo' }],
    ['only a score', { gradeScore: '9.8' }],
    ['only a score, saved as a number', { gradeScore: 9.8 }],
    ['only a certificate number', { certNumber: '4363925-001' }],
    ['the old condition "graded"', { condition: 'graded' }],
    ['an old score band', { grade: 'grade-9-5-to-9-9' }],
  ])('never treats a listing with %s as ungraded', (_, said) => {
    const raw = keyOf(COMIC);
    expect(gradedPartOf(comic(said))).not.toBe(RAW);
    expect(keyOf(comic(said))).not.toBe(raw);
    // It can't be told which graded item it is either, so it has no comparisons
    expect(keyOf(comic(said))).toBeNull();
  });

  it('has no key for the grading company "other"', () => {
    expect(settings.priceCheck.noCompareCompanies).toContain('other');
    expect(keyOf(graded('other', '9.8'))).toBeNull();
  });

  it('has no key for a graded item without a score', () => {
    expect(keyOf(graded('cgc', undefined))).toBeNull();
    expect(keyOf(graded('cgc', ''))).toBeNull();
    expect(keyOf(graded('cgc', 'mint'))).toBeNull();
    expect(keyOf(graded('cgc', undefined, { grade: 'grade-10' }))).toBeNull();
  });

  it('knows Beckett and SGC as grading companies', () => {
    const beckett = keyOf(comic({ ...CARD, gradingCompany: 'beckett', gradeScore: '9.5' }));
    const sgc = keyOf(comic({ ...CARD, gradingCompany: 'sgc', gradeScore: '9.5' }));
    const psa = keyOf(comic({ ...CARD, gradingCompany: 'psa', gradeScore: '9.5' }));
    [beckett, sgc, psa].forEach(key => expect(key).toEqual(expect.any(String)));
    expect(unique([beckett, sgc, psa, keyOf(CARD)])).toHaveLength(4);
  });

  it('says whether a key is of a graded item', () => {
    expect(isGradedKey(keyOf(graded('cbcs', '9.2')))).toBe(true);
    expect(isGradedKey(keyOf(LEGO))).toBe(false);
    expect(isGradedKey(null)).toBe(false);
    expect(isGradedKey(undefined)).toBe(false);
    expect(isGradedKey('')).toBe(false);
  });

  it('reads the graded part on its own', () => {
    expect(gradedPartOf({})).toBe(RAW);
    expect(gradedPartOf(null)).toBe(RAW);
    expect(gradedPartOf({ gradingCompany: '  ', gradeScore: '', certNumber: ' ' })).toBe(RAW);
    expect(gradedPartOf({ gradingCompany: 'cgc', gradeScore: '9.80' })).toBe(
      gradedPartOf({ gradingCompany: 'cgc', gradeScore: '9.8' })
    );
    expect(gradedPartOf({ gradingCompany: 'other', gradeScore: '9.8' })).toBeNull();
    expect(gradedPartOf({ gradingCompany: 'cgc' })).toBeNull();
  });
});

describe('Price Check: a listing without the answers has no key', () => {
  it('needs the series and the issue of a comic', () => {
    expect(keyOf(comicSaid({ line: '' }))).toBeNull();
    expect(keyOf(comicSaid({ line: '   ' }))).toBeNull();
    expect(keyOf(comic({ itemNumber: '' }))).toBeNull();
    expect(keyOf(comic({ itemNumber: undefined }))).toBeNull();
    expect(keyOf(comic({ itemNumber: '#' }))).toBeNull();
    expect(keyOf(comic({ itemIdentity: undefined }))).toBeNull();
    expect(keyOf(comic({ itemIdentity: 'The Amazing Spider-Man (1963)' }))).toBeNull();
  });

  it('needs the set and the card number of a card', () => {
    expect(keyOf(CARD)).toEqual(expect.any(String));
    expect(keyOf({ ...CARD, itemIdentity: { brand: 'Fleer' } })).toBeNull();
    expect(keyOf({ ...CARD, itemNumber: '' })).toBeNull();
  });

  it('needs the maker and the item number of a figure', () => {
    expect(keyOf(FIGURE)).toEqual(expect.any(String));
    expect(keyOf({ ...FIGURE, itemIdentity: { line: 'Marvel Legends' } })).toBeNull();
    expect(keyOf({ ...FIGURE, itemNumber: null })).toBeNull();
  });

  it('needs a category', () => {
    expect(keyOf(comic({ categoryLevel1: undefined }))).toBeNull();
    expect(keyOf(comic({ categoryLevel1: '' }))).toBeNull();
    expect(keyOf(comic({ categoryLevel1: 'a-new-category' }))).toBeNull();
  });

  it.each(['apparel', 'cosplay-props', 'bundles-lots'])(
    'has no key for %s, whatever the answers',
    categoryLevel1 => {
      expect(keyOf(comic({ categoryLevel1 }))).toBeNull();
      expect(keyOf(comic({ categoryLevel1, gradingCompany: 'cgc', gradeScore: '9.8' }))).toBeNull();
    }
  );

  it('has no key for nothing at all', () => {
    expect(priceCheckKeyOf(null)).toBeNull();
    expect(priceCheckKeyOf(undefined)).toBeNull();
    expect(priceCheckKeyOf({})).toBeNull();
    expect(priceCheckKeyOf({ attributes: {} })).toBeNull();
  });

  it('says which categories can have a key at all', () => {
    const inCategory = categoryLevel1 => canHaveKey(listingOf({ categoryLevel1 }));
    ['comics', 'trading-cards', 'lego-sets', 'action-figures', 'statues', 'vinyl-figures'].forEach(
      category => expect(inCategory(category)).toBe(true)
    );
    ['apparel', 'cosplay-props', 'bundles-lots', 'a-new-category', '', undefined].forEach(
      category => expect(inCategory(category)).toBe(false)
    );
    expect(canHaveKey(null)).toBe(false);
    expect(canHaveKey({})).toBe(false);
  });

  it('never gives a key to a listing of a category that can not have one', () => {
    const everything = { gradingCompany: 'cgc', gradeScore: '9.8', certNumber: '4363925-001' };
    ['apparel', 'cosplay-props', 'bundles-lots', 'a-new-category'].forEach(categoryLevel1 => {
      const listing = listingOf(comic({ categoryLevel1, ...everything }));
      expect(canHaveKey(listing)).toBe(false);
      expect(priceCheckKeyOf(listing)).toBeNull();
    });
    // A category that can have one still needs the answers
    const noAnswers = listingOf({ categoryLevel1: 'comics' });
    expect(canHaveKey(noAnswers)).toBe(true);
    expect(priceCheckKeyOf(noAnswers)).toBeNull();
  });
});

describe('Price Check: the title is never compared', () => {
  it('does not match two listings with the same title and different answers', () => {
    const title = 'Amazing Spider-Man #300 (1988) first Venom';
    const one = keyOf(COMIC, { title });
    const two = keyOf(comic({ itemNumber: '299' }), { title });
    const three = keyOf(comicSaid({ line: 'Web of Spider-Man (1985)' }), { title });
    const four = keyOf(comic({ gradingCompany: 'cgc', gradeScore: '9.8' }), { title });
    expect(unique([one, two, three, four])).toHaveLength(4);
  });

  it('matches two listings with different titles and the same answers', () => {
    const one = keyOf(COMIC, { title: 'Amazing Spider-Man #300 first Venom' });
    const two = keyOf(COMIC, { title: 'ASM 300 McFarlane KEY!!' });
    const three = keyOf(COMIC, { title: '' });
    expect(one).toEqual(expect.any(String));
    expect(two).toBe(one);
    expect(three).toBe(one);
  });

  it('never builds a key from the title alone', () => {
    const title = 'The Amazing Spider-Man (1963) #300 CGC 9.8';
    expect(keyOf({ categoryLevel1: 'comics' }, { title })).toBeNull();
    expect(keyOf({ categoryLevel1: 'comics', itemNumber: '300' }, { title })).toBeNull();
    expect(keyOf({ categoryLevel1: 'lego-sets' }, { title: 'LEGO 75192 Falcon' })).toBeNull();
    expect(
      keyOf({ categoryLevel1: 'comics' }, { title, description: 'Amazing Spider-Man 300' })
    ).toBeNull();
  });
});

describe('Price Check: the key of a LEGO set', () => {
  it('reads "75192-1" and "75192" as the same set', () => {
    const key = keyOf(LEGO);
    expect(key).toEqual(expect.any(String));
    expect(keyOf({ ...LEGO, itemNumber: '75192-1' })).toBe(key);
    expect(keyOf({ ...LEGO, itemNumber: '#75192' })).toBe(key);
    expect(keyOf({ ...LEGO, itemNumber: ' 75192 ' })).toBe(key);
    expect(keyOf({ ...LEGO, itemNumber: 75192 })).toBe(key);
  });

  it('keeps different sets apart', () => {
    expect(keyOf({ ...LEGO, itemNumber: '75257' })).not.toBe(keyOf(LEGO));
    expect(keyOf({ ...LEGO, itemNumber: '7519' })).not.toBe(keyOf(LEGO));
  });

  it('is the category and the set number, whatever else the seller wrote', () => {
    const more = { ...LEGO, itemIdentity: { brand: 'LEGO', line: 'Star Wars UCS' } };
    expect(keyOf(more)).toBe(keyOf(LEGO));
    expect(keyOf(LEGO).startsWith('lego-sets#')).toBe(true);
    expect(keyOf(comic({ itemIdentity: undefined, itemNumber: '75192' }))).toBeNull();
  });
});

describe('Price Check: the key of a card and of a figure', () => {
  it('gives one key for the same card typed differently', () => {
    const typed = {
      ...CARD,
      itemIdentity: { line: ' 1990 marvel universe ', edition: 'HOLOGRAM' },
      itemNumber: '#mh1',
    };
    expect(keyOf(typed)).toBe(keyOf(CARD));
  });

  it('keeps another parallel, another set and another card number apart', () => {
    const said = changes => ({ ...CARD, itemIdentity: { ...CARD.itemIdentity, ...changes } });
    const keys = [
      keyOf(CARD),
      keyOf(said({ edition: '' })),
      keyOf(said({ line: '1991 Marvel Universe' })),
      keyOf({ ...CARD, itemNumber: 'MH2' }),
      keyOf({ ...CARD, gradingCompany: 'psa', gradeScore: '10' }),
      keyOf({ ...CARD, gradingCompany: 'psa', gradeScore: '9' }),
      keyOf({ ...CARD, gradingCompany: 'beckett', gradeScore: '10' }),
    ];
    keys.forEach(key => expect(key).toEqual(expect.any(String)));
    expect(unique(keys)).toHaveLength(7);
  });

  it('gives one key for the same figure typed differently, another for another maker', () => {
    const typed = {
      ...FIGURE,
      itemIdentity: { brand: 'hasbro toys', line: 'MARVEL LEGENDS' },
      itemNumber: 'f3697',
    };
    expect(keyOf(typed)).toBe(keyOf(FIGURE));
    const other = { ...FIGURE, itemIdentity: { ...FIGURE.itemIdentity, brand: 'Toy Biz' } };
    expect(keyOf(other)).not.toBe(keyOf(FIGURE));
  });
});

describe('Price Check: only what the seller answered', () => {
  const guesses = {
    itemIdentity: { brand: 'Marvel', line: 'The Amazing Spider-Man (1963)', itemNumber: '300' },
    capeswapAi: {
      identity: { brand: 'Marvel', line: 'The Amazing Spider-Man (1963)', itemNumber: '300' },
    },
    itemNumber: '300',
    gradingCompany: 'cgc',
    gradeScore: '9.8',
  };

  it('never builds a key from private data or from what the AI guessed', () => {
    const listing = listingOf(
      { categoryLevel1: 'comics' },
      { title: 'Amazing Spider-Man 300', privateData: guesses, metadata: guesses }
    );
    expect(priceCheckKeyOf(listing)).toBeNull();
  });

  it("does not let private data change a key built from the seller's answers", () => {
    const other = {
      ...guesses,
      itemIdentity: { brand: 'DC', line: 'Batman (1940)', itemNumber: '1', edition: 'Gold' },
      itemNumber: '1',
    };
    const listing = listingOf(COMIC, { privateData: other, metadata: other });
    expect(priceCheckKeyOf(listing)).toBe(keyOf(COMIC));
  });

  it('does not read a number the AI put inside the answers', () => {
    // The number is the Console field "itemNumber", never one inside "itemIdentity"
    const pub = comic({ itemNumber: undefined });
    pub.itemIdentity = { ...COMIC.itemIdentity, itemNumber: '300' };
    expect(keyOf(pub)).toBeNull();
  });

  it('cleans up the answers the same way for every listing', () => {
    expect(keyAnswersOf(COMIC)).toEqual({
      brand: 'marvel',
      line: 'amazingspiderman1963',
      itemNumber: '300',
      edition: '',
    });
    expect(keyAnswersOf(null)).toEqual({ brand: '', line: '', itemNumber: '', edition: '' });
    expect(keyAnswersOf({ itemIdentity: ['The Amazing Spider-Man'] })).toEqual({
      brand: '',
      line: '',
      itemNumber: '',
      edition: '',
    });
  });

  it('reads the top category', () => {
    expect(topCategoryOf({ categoryLevel1: 'comics' })).toBe('comics');
    expect(topCategoryOf({ categoryLevel1: ' comics ' })).toBe('comics');
    expect(topCategoryOf({ categoryLevel2: 'comics' })).toBeNull();
    expect(topCategoryOf({})).toBeNull();
    expect(topCategoryOf(null)).toBeNull();
  });
});

// ================ Sold records ================ //

describe('Price Check: the sold record of a completed order', () => {
  const record = soldRecordOf(orderOf({ at: daysAgo(15) }), soldListing(), {
    photo: PHOTO,
    now: NOW,
  });

  it('holds the key, title, category, universe, condition, price, day and one photo', () => {
    expect(record).toEqual({
      v: 1,
      key: keyOf(COMIC),
      title: 'Amazing Spider-Man #300 first Venom',
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      priceCents: 5000,
      soldAt: daysAgo(15),
      photo: PHOTO,
      savedAt: new Date(NOW).toISOString(),
    });
  });

  it('has exactly these fields and no others', () => {
    expect(Object.keys(record).sort()).toEqual([
      'category',
      'facts',
      'key',
      'photo',
      'priceCents',
      'savedAt',
      'soldAt',
      'title',
      'universe',
      'v',
    ]);
    expect(Object.keys(record.photo).sort()).toEqual(['id', 'url']);
  });

  it('holds nothing about who bought or sold', () => {
    const text = JSON.stringify(record);
    PEOPLE.forEach(person => expect(text).not.toContain(person));
    expect(keysIn(record).filter(key => PERSON_KEY.test(key))).toEqual([]);
    // The made-up order and listing do hold them, so the check above means something
    const source = JSON.stringify([orderOf(), soldListing()]);
    PEOPLE.forEach(person => expect(source).toContain(person));
  });

  it('holds nothing about people for a graded item either', () => {
    const pub = comic({
      gradingCompany: 'cgc',
      gradeScore: '9.8',
      certNumber: '4363925-001',
      box: 'no-box',
    });
    const graded = soldRecordOf(orderOf(), soldListing(pub), { photo: PHOTO, now: NOW });
    expect(graded.key).toBe(keyOf(pub));
    expect(graded.facts).toEqual({
      condition: 'very-good',
      box: 'no-box',
      gradingCompany: 'cgc',
      gradeScore: '9.8',
    });
    expect(keysIn(graded).filter(key => PERSON_KEY.test(key))).toEqual([]);
    const text = JSON.stringify(graded);
    PEOPLE.forEach(person => expect(text).not.toContain(person));
  });

  it.each(COMPLETED_TRANSITIONS)('is made when the order completed with %s', ending => {
    const steps = ['transition/confirm-payment', 'transition/mark-delivered', ending];
    const made = soldRecordOf(orderOf({ steps }), soldListing(), { now: NOW });
    expect(made).not.toBeNull();
    expect(made.priceCents).toBe(5000);
  });

  it('is still made after the reviews came in', () => {
    const steps = [...PAID_AND_DONE, 'transition/review-1-by-customer'];
    const made = soldRecordOf(orderOf({ steps, at: daysAgo(15) }), soldListing(), { now: NOW });
    expect(made.soldAt).toBe(daysAgo(15));
  });

  it('dates the sale by the day the order completed, not the day it was paid', () => {
    const order = orderOf({ at: '2026-11-20T08:30:00.000Z' });
    expect(order.attributes.transitions[0].createdAt).toBe('2026-11-18T08:30:00.000Z');
    expect(soldRecordOf(order, soldListing(), { now: NOW }).soldAt).toBe(
      '2026-11-20T08:30:00.000Z'
    );
  });

  it.each(CANCEL_OR_REFUND_TRANSITIONS)('is never made for an order with %s', step => {
    expect(soldRecordOf(orderOf({ steps: [...PAID_AND_DONE, step] }), soldListing())).toBeNull();
    expect(
      soldRecordOf(orderOf({ steps: ['transition/confirm-payment', step] }), soldListing())
    ).toBeNull();
  });

  it('is never made for a refunded order, whatever the refund step is called', () => {
    ['transition/refund', 'transition/operator-refund-after-complete'].forEach(step => {
      expect(soldRecordOf(orderOf({ steps: [...PAID_AND_DONE, step] }), soldListing())).toBeNull();
    });
  });

  it('is never made for an order that has not completed', () => {
    const open = [
      ['transition/request-payment'],
      ['transition/confirm-payment'],
      ['transition/confirm-payment', 'transition/mark-delivered'],
      ['transition/confirm-payment', 'transition/mark-delivered', 'transition/dispute'],
      [],
    ];
    open.forEach(steps => {
      expect(soldRecordOf(orderOf({ steps }), soldListing(), { photo: PHOTO })).toBeNull();
    });
    expect(soldRecordOf(null, soldListing())).toBeNull();
  });

  it("is the item's own price: no shipping, protector or fee", () => {
    const order = orderOf({ cents: 12345 });
    const lines = order.attributes.lineItems.map(l => l.code);
    expect(lines).toEqual(
      expect.arrayContaining(['line-item/shipping-fee', 'line-item/provider-commission'])
    );
    expect(soldRecordOf(order, soldListing(), { now: NOW }).priceCents).toBe(12345);
  });

  it('is the accepted offer when the order was an offer', () => {
    const lineItems = [
      { code: 'line-item/offer', unitPrice: usd(4200), quantity: 1, lineTotal: usd(4200) },
      { code: 'line-item/shipping-fee', unitPrice: usd(800), quantity: 1, lineTotal: usd(800) },
    ];
    expect(soldRecordOf(orderOf({ lineItems }), soldListing(), { now: NOW }).priceCents).toBe(4200);
  });

  it('is the price of one item when two were bought', () => {
    const lineItems = [
      { code: 'line-item/item', unitPrice: usd(2500), quantity: 2, lineTotal: usd(5000) },
      { code: 'line-item/shipping-fee', unitPrice: usd(800), quantity: 1, lineTotal: usd(800) },
    ];
    expect(soldRecordOf(orderOf({ lineItems }), soldListing(), { now: NOW }).priceCents).toBe(2500);
  });

  it('is not made for a bundle', () => {
    const lineItems = [
      { code: 'line-item/item', unitPrice: usd(5000), quantity: 1, lineTotal: usd(5000) },
      { code: 'line-item/bundle-item-1', unitPrice: usd(3000), quantity: 1, lineTotal: usd(3000) },
      { code: 'line-item/shipping-fee', unitPrice: usd(800), quantity: 1, lineTotal: usd(800) },
    ];
    expect(soldRecordOf(orderOf({ lineItems }), soldListing(), { now: NOW })).toBeNull();
  });

  it('is not made for an order that was not in US dollars', () => {
    const eur = { amount: 5000, currency: 'EUR' };
    const lineItems = [{ code: 'line-item/item', unitPrice: eur, quantity: 1, lineTotal: eur }];
    expect(soldRecordOf(orderOf({ lineItems }), soldListing(), { now: NOW })).toBeNull();
  });

  it('is not made without an item price', () => {
    const shippingOnly = [{ code: 'line-item/shipping-fee', unitPrice: usd(800) }];
    expect(soldRecordOf(orderOf({ lineItems: shippingOnly }), soldListing())).toBeNull();
    expect(soldRecordOf(orderOf({ lineItems: [] }), soldListing())).toBeNull();
    const free = [{ code: 'line-item/item', unitPrice: usd(0), quantity: 1, lineTotal: usd(0) }];
    expect(soldRecordOf(orderOf({ lineItems: free }), soldListing())).toBeNull();
  });

  it('keeps a photo only from an https address', () => {
    const made = photo => soldRecordOf(orderOf(), soldListing(), { photo, now: NOW });
    expect(made(PHOTO).photo).toEqual(PHOTO);
    expect(made({ url: PHOTO.url }).photo).toEqual({ url: PHOTO.url });
    [
      { id: 'image-1', url: 'http://cdn.example.test/photos/venom-400.jpg' },
      { id: 'image-1', url: '//cdn.example.test/photos/venom-400.jpg' },
      { id: 'image-1', url: 'javascript:alert(1)' },
      { id: 'image-1', url: 'data:image/png;base64,AAAA' },
      { id: 'image-1', url: '' },
      { id: 'image-1' },
      'https://cdn.example.test/photos/venom-400.jpg',
      null,
    ].forEach(photo => {
      const record = made(photo);
      // The record is still made, without a photo
      expect(record.priceCents).toBe(5000);
      expect(record.photo).toBeNull();
    });
    expect(soldRecordOf(orderOf(), soldListing()).photo).toBeNull();
  });

  it('keeps one photo, never a list of them', () => {
    const made = soldRecordOf(orderOf(), soldListing(), { photo: [PHOTO, PHOTO], now: NOW });
    expect(made.photo).toBeNull();
  });

  it('is made for an item without a key too, with no key in it', () => {
    const hoodie = { categoryLevel1: 'apparel', universe: 'dc', condition: 'good' };
    const made = soldRecordOf(orderOf(), soldListing(hoodie, 'Batman hoodie'), { now: NOW });
    expect(made).toMatchObject({
      key: null,
      title: 'Batman hoodie',
      category: 'apparel',
      universe: 'dc',
      priceCents: 5000,
    });
  });

  it('never puts a key made from the title into the record', () => {
    const pub = { categoryLevel1: 'comics', universe: 'marvel', condition: 'good' };
    const made = soldRecordOf(orderOf(), soldListing(pub, 'Amazing Spider-Man #300'), { now: NOW });
    expect(made.key).toBeNull();
  });
});

describe('Price Check: the sold record kept on an order', () => {
  const record = soldRecordOf(orderOf(), soldListing(), { photo: PHOTO, now: NOW });

  it('reads back what was written', () => {
    expect(soldRecordIn({ capeswapSold: record })).toEqual(record);
    expect(settings.priceCheck.soldKey).toBe('capeswapSold');
  });

  it('answers null when there is none, or it is not one this code wrote', () => {
    expect(soldRecordIn(null)).toBeNull();
    expect(soldRecordIn({})).toBeNull();
    expect(soldRecordIn({ capeswapSold: null })).toBeNull();
    expect(soldRecordIn({ capeswapSold: 'sold' })).toBeNull();
    expect(soldRecordIn({ capeswapSold: [record] })).toBeNull();
    expect(soldRecordIn({ capeswapSold: { ...record, v: 2 } })).toBeNull();
    expect(soldRecordIn({ capeswapSold: { ...record, priceCents: 0 } })).toBeNull();
    expect(soldRecordIn({ capeswapSold: { ...record, priceCents: '5000' } })).toBeNull();
    expect(soldRecordIn({ capeswapSold: { ...record, soldAt: 'someday' } })).toBeNull();
    expect(soldRecordIn({ capeswapSold: { ...record, title: '' } })).toBeNull();
    // Another job's record of the same order is not this one
    expect(soldRecordIn({ capeswapSale: record })).toBeNull();
  });

  it('leaves out anything else that was put in there', () => {
    const tampered = {
      ...record,
      buyerId: BUYER_ID,
      sellerName: 'Sam Seller',
      shippingAddress: '1 Hero Lane',
      facts: { ...record.facts, buyer: 'Jane Buyer' },
      photo: { ...PHOTO, uploadedBy: SELLER_ID },
    };
    const read = soldRecordIn({ capeswapSold: tampered });
    expect(read).toEqual(record);
    const text = JSON.stringify(read);
    PEOPLE.forEach(person => expect(text).not.toContain(person));
  });

  it('leaves out a photo that is not https', () => {
    const kept = { ...record, photo: { id: 'image-1', url: 'http://cdn.example.test/a.jpg' } };
    expect(soldRecordIn({ capeswapSold: kept }).photo).toBeNull();
  });

  it('says whether an order has anything under the name', () => {
    expect(hasSoldRecord({ capeswapSold: record })).toBe(true);
    expect(hasSoldRecord({ capeswapSold: { v: 0 } })).toBe(true);
    expect(hasSoldRecord({ capeswapSold: null })).toBe(false);
    expect(hasSoldRecord({ capeswapSale: record })).toBe(false);
    expect(hasSoldRecord({})).toBe(false);
    expect(hasSoldRecord(undefined)).toBe(false);
  });
});

describe('Price Check: one order in the list of sales', () => {
  const kept = {
    ...soldRecordOf(orderOf({ cents: 4100, at: daysAgo(40) }), soldListing(), {
      photo: PHOTO,
      now: NOW - 39 * DAY,
    }),
  };

  it('makes the record of a completed order that has none, to be written', () => {
    const entry = soldEntryOf(orderOf({ id: 'order-7' }), soldListing(), {
      photo: PHOTO,
      now: NOW,
    });
    expect(entry).toEqual({
      ...soldRecordOf(orderOf(), soldListing(), { photo: PHOTO, now: NOW }),
      txId: 'order-7',
      saved: false,
      // The buyer paid two days before the order completed
      paidAt: daysAgo(17),
    });
  });

  it('takes the kept record over the listing as it is now', () => {
    // The seller has since changed the title, the answers, the condition and the photo
    const now = soldListing(
      comic({ itemNumber: '301', condition: 'fair', universe: 'dc' }),
      'Relisted: Amazing Spider-Man #301'
    );
    const order = orderOf({
      id: 'order-8',
      cents: 9900,
      at: daysAgo(40),
      metadata: { capeswapSold: kept },
    });
    const newPhoto = { id: 'image-2', url: 'https://cdn.example.test/other.jpg' };
    const entry = soldEntryOf(order, now, { photo: newPhoto, now: NOW });
    expect(entry).toEqual({ ...kept, txId: 'order-8', saved: true, paidAt: daysAgo(42) });
    expect(entry.priceCents).toBe(4100);
    expect(entry.key).toBe(keyOf(COMIC));
    expect(entry.title).toBe('Amazing Spider-Man #300 first Venom');
  });

  it('reads a kept record even when the listing is gone', () => {
    const order = orderOf({ id: 'order-9', metadata: { capeswapSold: kept } });
    expect(soldEntryOf(order, null)).toEqual({
      ...kept,
      txId: 'order-9',
      saved: true,
      paidAt: daysAgo(17),
    });
  });

  it('leaves the paid day out when a completed order is read without its paid step', () => {
    const order = orderOf({ id: 'order-9b', steps: ['transition/auto-complete'] });
    const entry = soldEntryOf(order, soldListing(), { photo: PHOTO, now: NOW });
    expect(entry.saved).toBe(false);
    expect('paidAt' in entry).toBe(false);
  });

  it.each(['transition/cancel', 'transition/cancel-from-disputed', 'transition/refund'])(
    'asks to remove the record of an order that ended with %s',
    step => {
      const order = orderOf({
        id: 'order-10',
        steps: [...PAID_AND_DONE, step],
        metadata: { capeswapSold: kept },
      });
      expect(soldEntryOf(order, soldListing(), { photo: PHOTO })).toEqual({
        txId: 'order-10',
        remove: true,
      });
    }
  );

  it('answers nothing for a cancelled order without a record', () => {
    const order = orderOf({ steps: [...PAID_AND_DONE, 'transition/cancel'] });
    expect(soldEntryOf(order, soldListing(), { photo: PHOTO })).toBeNull();
    const withOther = orderOf({
      steps: [...PAID_AND_DONE, 'transition/cancel'],
      metadata: { capeswapSale: kept, capeswapSold: null },
    });
    expect(soldEntryOf(withOther, soldListing())).toBeNull();
  });

  // Pre-launch fix 2: an item is "sold" from the moment its buyer paid
  describe('an order that is paid and has not completed yet', () => {
    const PAID_ONLY = ['transition/confirm-payment', 'transition/mark-delivered'];

    it('is shown with its price and the day it was paid for, without a key', () => {
      const order = orderOf({ id: 'order-11', steps: PAID_ONLY });
      const entry = soldEntryOf(order, soldListing(), { photo: PHOTO, now: NOW });
      expect(entry).toEqual({
        key: null,
        title: 'Amazing Spider-Man #300 first Venom',
        category: 'comics',
        universe: 'marvel',
        facts: { condition: 'very-good' },
        priceCents: 5000,
        soldAt: daysAgo(17),
        paidAt: daysAgo(17),
        photo: PHOTO,
        txId: 'order-11',
        paidOnly: true,
      });
    });

    it('is never marked as a record to write or to remove', () => {
      const entry = soldEntryOf(orderOf({ steps: PAID_ONLY }), soldListing(), { photo: PHOTO });
      expect('saved' in entry).toBe(false);
      expect('remove' in entry).toBe(false);
      expect('v' in entry).toBe(false);
      expect('savedAt' in entry).toBe(false);
    });

    it('is shown right after the payment, before anything else happened', () => {
      const order = orderOf({
        steps: ['transition/request-payment', 'transition/confirm-payment'],
      });
      const entry = soldEntryOf(order, soldListing());
      expect(entry).toMatchObject({ paidOnly: true, priceCents: 5000 });
      expect(entry.soldAt).toBe(paidAtOf(order));
    });

    it.each(PAID_TRANSITIONS)('counts %s as the step that pays', step => {
      const order = orderOf({ steps: [step] });
      expect(isPaidOrder(order)).toBe(true);
      expect(soldEntryOf(order, soldListing())).toMatchObject({ paidOnly: true });
    });

    it('shows the accepted offer as the price of an offer order', () => {
      const order = orderOf({
        steps: ['transition/confirm-offer-payment'],
        lineItems: [
          { code: 'line-item/item', unitPrice: usd(5000), quantity: 1, lineTotal: usd(5000) },
          { code: 'line-item/offer', unitPrice: usd(4200), quantity: 1, lineTotal: usd(4200) },
        ],
      });
      expect(soldEntryOf(order, soldListing()).priceCents).toBe(4200);
    });

    it.each([
      'transition/cancel',
      'transition/auto-cancel',
      'transition/cancel-from-disputed',
      'transition/operator-refund',
    ])('is gone once the order ended with %s', step => {
      const order = orderOf({ steps: [...PAID_ONLY, step] });
      expect(isPaidOrder(order)).toBe(false);
      expect(soldEntryOf(order, soldListing(), { photo: PHOTO })).toBeNull();
    });

    it('stays while a claim is open, and goes when the claim ends in a refund', () => {
      const open = orderOf({ steps: [...PAID_ONLY, 'transition/dispute'] });
      expect(soldEntryOf(open, soldListing())).toMatchObject({ paidOnly: true });
      const refunded = orderOf({
        steps: [...PAID_ONLY, 'transition/dispute', 'transition/cancel-from-disputed'],
      });
      expect(soldEntryOf(refunded, soldListing())).toBeNull();
    });

    it.each([
      [['transition/request-payment']],
      [['transition/request-payment', 'transition/expire-payment']],
      [['transition/inquire']],
      [['transition/make-offer-1', 'transition/accept-offer-1']],
      [['transition/make-offer-1', 'transition/accept-offer-1', 'transition/expire-offer-hold']],
    ])('answers nothing for an order nobody paid for: %j', steps => {
      const order = orderOf({ steps });
      expect(isPaidOrder(order)).toBe(false);
      expect(soldEntryOf(order, soldListing(), { photo: PHOTO })).toBeNull();
    });

    it('answers nothing when its listing is gone, for a bundle, or without a US dollar price', () => {
      expect(soldEntryOf(orderOf({ steps: PAID_ONLY }), null)).toBeNull();
      const bundle = orderOf({
        steps: PAID_ONLY,
        lineItems: [
          { code: 'line-item/item', unitPrice: usd(5000) },
          { code: 'line-item/bundle-item-1', unitPrice: usd(2000) },
        ],
      });
      expect(soldEntryOf(bundle, soldListing())).toBeNull();
      const euros = orderOf({
        steps: PAID_ONLY,
        lineItems: [{ code: 'line-item/item', unitPrice: { amount: 5000, currency: 'EUR' } }],
      });
      expect(soldEntryOf(euros, soldListing())).toBeNull();
    });

    it('holds nothing about who bought or sold', () => {
      const entry = soldEntryOf(orderOf({ steps: PAID_ONLY }), soldListing(), { photo: PHOTO });
      expect(keysIn(entry).filter(key => PERSON_KEY.test(key))).toEqual([]);
      const text = JSON.stringify(entry);
      PEOPLE.forEach(person => expect(text).not.toContain(person));
    });

    it('is what paidRecordOf makes, which never has a key, also for an item that could have one', () => {
      const order = orderOf({ steps: PAID_ONLY });
      expect(priceCheckKeyOf(soldListing())).toBe(KEY);
      expect(paidRecordOf(order, soldListing(), { photo: PHOTO })).toMatchObject({
        key: null,
        priceCents: 5000,
        paidAt: daysAgo(17),
      });
      expect(
        paidRecordOf(orderOf({ steps: ['transition/request-payment'] }), soldListing())
      ).toBeNull();
    });
  });

  it('answers nothing for a completed order without a record whose listing is gone', () => {
    expect(soldEntryOf(orderOf(), null)).toBeNull();
    expect(soldEntryOf(orderOf(), undefined)).toBeNull();
  });

  it('answers nothing without the order ID, and takes a plain one', () => {
    expect(soldEntryOf({ ...orderOf(), id: undefined }, soldListing())).toBeNull();
    expect(soldEntryOf({ ...orderOf(), id: 'order-plain' }, soldListing()).txId).toBe(
      'order-plain'
    );
  });
});

// ================ Comparing ================ //

describe('Price Check: the sales of one item in the last 12 months', () => {
  it('counts a sale 364 days back and not one 366 days back', () => {
    const sales = salesOfKey(KEY, [entryOf(364, 1000), entryOf(366, 2000)], NOW);
    expect(sales.map(s => s.priceCents)).toEqual([1000]);
  });

  it('counts only the last 12 months, whatever else is in the list', () => {
    const entries = [1, 100, 200, 300, 364, 366, 400, 800].map(d => entryOf(d, d * 10));
    expect(salesOfKey(KEY, entries, NOW).map(s => s.priceCents)).toEqual([
      10,
      1000,
      2000,
      3000,
      3640,
    ]);
  });

  it('never counts a sale dated after now', () => {
    expect(salesOfKey(KEY, [entryOf(-1, 1000), entryOf(1, 2000)], NOW)).toHaveLength(1);
  });

  it('counts only the same key', () => {
    const graded = keyOf(comic({ gradingCompany: 'cgc', gradeScore: '9.8' }));
    const entries = [
      entryOf(1, 1000),
      entryOf(2, 90000, { key: graded }),
      entryOf(3, 3000, { key: keyOf(comic({ itemNumber: '301' })) }),
      entryOf(4, 4000, { key: null }),
      entryOf(5, 5000),
    ];
    expect(salesOfKey(KEY, entries, NOW).map(s => s.priceCents)).toEqual([1000, 5000]);
    expect(salesOfKey(graded, entries, NOW).map(s => s.priceCents)).toEqual([90000]);
  });

  it('never compares items without a key with each other', () => {
    const entries = [entryOf(1, 1000, { key: null }), entryOf(2, 2000, { key: null })];
    expect(salesOfKey(null, entries, NOW)).toEqual([]);
    expect(salesOfKey(undefined, entries, NOW)).toEqual([]);
    expect(salesOfKey('', [entryOf(1, 1000, { key: '' })], NOW)).toEqual([]);
  });

  it('never counts an order whose record must go, or one without a price', () => {
    const entries = [
      entryOf(1, 1000),
      { txId: 'order-gone', remove: true },
      entryOf(2, 2000, { remove: true }),
      entryOf(3, 0),
      entryOf(4, null),
      entryOf(5, 12.5),
      null,
    ];
    expect(salesOfKey(KEY, entries, NOW).map(s => s.priceCents)).toEqual([1000]);
  });

  it('never counts an order that is paid but has not completed, even if it carried the key', () => {
    const entries = [
      entryOf(1, 1000),
      entryOf(2, 2000),
      entryOf(3, 9900, { paidOnly: true, saved: undefined }),
      entryOf(4, 9900, { paidOnly: true, key: null }),
    ];
    expect(salesOfKey(KEY, entries, NOW).map(s => s.priceCents)).toEqual([1000, 2000]);
    // Two completed sales and two paid ones are still fewer than the 3 sales a label needs
    expect(compareStatsOf(salesOfKey(KEY, entries, NOW))).toBeNull();
    expect(lastSoldOf(salesOfKey(KEY, entries, NOW)).map(s => s.amount)).toEqual([1000, 2000]);
  });

  it('lists the newest first', () => {
    const entries = [entryOf(30, 3000), entryOf(2, 200), entryOf(90, 9000), entryOf(10, 1000)];
    expect(salesOfKey(KEY, entries, NOW).map(s => s.priceCents)).toEqual([200, 1000, 3000, 9000]);
  });

  it('answers an empty list for no entries', () => {
    expect(salesOfKey(KEY, [], NOW)).toEqual([]);
    expect(salesOfKey(KEY, null, NOW)).toEqual([]);
  });
});

describe('Price Check: the numbers behind the label', () => {
  it('has none with 2 sales', () => {
    expect(compareStatsOf([entryOf(1, 4000), entryOf(2, 6000)])).toBeNull();
    expect(compareStatsOf([entryOf(1, 4000)])).toBeNull();
    expect(compareStatsOf([])).toBeNull();
    expect(compareStatsOf(null)).toBeNull();
  });

  it('gives the middle, the low and high, the count and the days with 3 sales', () => {
    const sales = [entryOf(3, 4000), entryOf(40, 6500), entryOf(200, 5000)];
    expect(compareStatsOf(sales)).toEqual({
      count: 3,
      middle: 5000,
      low: 4000,
      high: 6500,
      from: daysAgo(200).slice(0, 10),
      to: daysAgo(3).slice(0, 10),
    });
  });

  it('takes the middle price, not the average', () => {
    const sales = [entryOf(1, 1000), entryOf(2, 1100), entryOf(3, 1200), entryOf(4, 90000)];
    expect(compareStatsOf([...sales, entryOf(5, 1300)]).middle).toBe(1200);
  });

  it('takes the average of the two middle prices for an even count', () => {
    const four = [entryOf(1, 4000), entryOf(2, 7000), entryOf(3, 5000), entryOf(4, 6000)];
    expect(compareStatsOf(four)).toMatchObject({ count: 4, middle: 5500, low: 4000, high: 7000 });
    const six = [1000, 2000, 3000, 5000, 8000, 9000].map((cents, i) => entryOf(i + 1, cents));
    expect(compareStatsOf(six)).toMatchObject({ count: 6, middle: 4000, low: 1000, high: 9000 });
  });

  it('keeps the middle in whole cents', () => {
    const four = [entryOf(1, 1000), entryOf(2, 2000), entryOf(3, 2001), entryOf(4, 3000)];
    const { middle } = compareStatsOf(four);
    expect(Number.isInteger(middle)).toBe(true);
    expect(Math.abs(middle - 2000.5)).toBeLessThanOrEqual(0.5);
  });

  it('gives low and high that are real sale prices', () => {
    const sales = [entryOf(1, 4321), entryOf(2, 8765), entryOf(3, 5555), entryOf(4, 6001)];
    const stats = compareStatsOf(sales);
    const prices = sales.map(s => s.priceCents);
    expect(prices).toContain(stats.low);
    expect(prices).toContain(stats.high);
  });

  it('together with the 12 months: 3 sales, one too old, give no numbers', () => {
    const entries = [entryOf(10, 4000), entryOf(20, 5000), entryOf(366, 6000)];
    expect(compareStatsOf(salesOfKey(KEY, entries, NOW))).toBeNull();
    const inside = [entryOf(10, 4000), entryOf(20, 5000), entryOf(364, 6000)];
    expect(compareStatsOf(salesOfKey(KEY, inside, NOW))).toMatchObject({ count: 3, middle: 5000 });
  });
});

describe('Price Check: the label', () => {
  it('says in line within 10% of the middle price, either way', () => {
    expect(priceLabelOf(10000, 10000)).toBe('inLine');
    expect(priceLabelOf(9500, 10000)).toBe('inLine');
    expect(priceLabelOf(10500, 10000)).toBe('inLine');
  });

  it('says in line at exactly 10% below, and below one cent under that', () => {
    expect(priceLabelOf(9000, 10000)).toBe('inLine');
    expect(priceLabelOf(8999, 10000)).toBe('below');
    expect(priceLabelOf(4500, 5000)).toBe('inLine');
    expect(priceLabelOf(4499, 5000)).toBe('below');
  });

  it('says in line at exactly 10% above, and above one cent over that', () => {
    expect(priceLabelOf(11000, 10000)).toBe('inLine');
    expect(priceLabelOf(11001, 10000)).toBe('above');
    expect(priceLabelOf(5500, 5000)).toBe('inLine');
    expect(priceLabelOf(5501, 5000)).toBe('above');
  });

  it('says below and above far from the middle', () => {
    expect(priceLabelOf(100, 10000)).toBe('below');
    expect(priceLabelOf(1000000, 10000)).toBe('above');
  });

  it('gets the edge right when 10% is not a whole cent', () => {
    // 10% of $49.99 is 499.9 cents: $45.00 is inside, $44.99 is outside
    expect(priceLabelOf(4500, 4999)).toBe('inLine');
    expect(priceLabelOf(4499, 4999)).toBe('below');
    expect(priceLabelOf(5498, 4999)).toBe('inLine');
    expect(priceLabelOf(5499, 4999)).toBe('above');
  });

  it('has no label without a price or a middle price', () => {
    expect(priceLabelOf(5000, null)).toBeNull();
    expect(priceLabelOf(5000, undefined)).toBeNull();
    expect(priceLabelOf(5000, 0)).toBeNull();
    expect(priceLabelOf(null, 5000)).toBeNull();
    expect(priceLabelOf(0, 5000)).toBeNull();
    expect(priceLabelOf('5000', 5000)).toBeNull();
  });

  it('has no label with fewer than 3 sales', () => {
    const two = compareStatsOf(salesOfKey(KEY, [entryOf(1, 4000), entryOf(2, 6000)], NOW));
    expect(priceLabelOf(5000, two?.middle)).toBeNull();
    const three = compareStatsOf(
      salesOfKey(KEY, [entryOf(1, 4000), entryOf(2, 6000), entryOf(3, 5000)], NOW)
    );
    expect(priceLabelOf(5000, three?.middle)).toBe('inLine');
  });
});

describe('Price Check: last sold on CapeSwap', () => {
  const seven = [7, 1, 5, 3, 2, 6, 4].map(d =>
    entryOf(d, d * 1000, { facts: { condition: d % 2 ? 'good' : 'fair' } })
  );

  it('shows at most 5, the newest first', () => {
    const rows = lastSoldOf(salesOfKey(KEY, seven, NOW));
    expect(rows).toHaveLength(5);
    expect(rows.map(r => r.amount)).toEqual([1000, 2000, 3000, 4000, 5000]);
    expect(rows.map(r => r.soldOn)).toEqual([1, 2, 3, 4, 5].map(d => daysAgo(d).slice(0, 10)));
  });

  it('gives the price, the condition and the day of each, and nothing else', () => {
    const rows = lastSoldOf(salesOfKey(KEY, seven, NOW));
    expect(rows[0]).toEqual({
      soldOn: daysAgo(1).slice(0, 10),
      amount: 1000,
      facts: { condition: 'good' },
    });
    rows.forEach(row => expect(Object.keys(row).sort()).toEqual(['amount', 'facts', 'soldOn']));
    expect(JSON.stringify(rows)).not.toMatch(/order-|txId/);
  });

  it('lists what there is with fewer than 3 sales', () => {
    const rows = lastSoldOf(salesOfKey(KEY, [entryOf(9, 4000), entryOf(2, 6000)], NOW));
    expect(rows.map(r => r.amount)).toEqual([6000, 4000]);
    expect(lastSoldOf([])).toEqual([]);
    expect(lastSoldOf(null)).toEqual([]);
  });

  it('shows only prices that were really paid', () => {
    const paid = seven.map(s => s.priceCents);
    lastSoldOf(salesOfKey(KEY, seven, NOW)).forEach(row => expect(paid).toContain(row.amount));
  });
});

describe('Price Check: the day that is shown', () => {
  // 7:10 PM on December 16 in California is already December 17 in world time
  const EVENING = '2026-12-17T03:10:00.000Z';

  it('uses US Pacific time, the last of the mainland US', () => {
    expect(settings.priceCheck.dayTimeZone).toBe('America/Los_Angeles');
  });

  it('dates an evening sale on the day it was in the US, not the day after', () => {
    const late = Date.parse('2026-12-17T12:00:00.000Z');
    const rows = lastSoldOf(salesOfKey(KEY, [{ ...entryOf(0, 5000), soldAt: EVENING }], late));
    expect(rows).toEqual([expect.objectContaining({ soldOn: '2026-12-16', amount: 5000 })]);
  });

  it('dates an evening price change the same way', () => {
    expect(shownPriceChangesOf([{ at: EVENING, from: 5000, to: 4000 }])).toEqual([
      { on: '2026-12-16', from: 5000, to: 4000 },
    ]);
  });

  it('dates a morning sale on that same morning', () => {
    const rows = lastSoldOf(
      salesOfKey(KEY, [{ ...entryOf(0, 5000), soldAt: '2026-12-16T17:00:00.000Z' }], NOW + DAY)
    );
    expect(rows[0].soldOn).toBe('2026-12-16');
  });
});

describe('Price Check: the range the sell form suggests', () => {
  const sales = count =>
    [5200, 4000, 9000, 4800, 5000, 6100, 5500].slice(0, count).map((c, i) => entryOf(i + 1, c));

  it('suggests nothing with 4 sales', () => {
    expect(suggestedRangeOf(sales(4))).toBeNull();
    expect(suggestedRangeOf(sales(3))).toBeNull();
    expect(suggestedRangeOf([])).toBeNull();
    expect(suggestedRangeOf(null)).toBeNull();
  });

  it('suggests a range with 5 sales', () => {
    const range = suggestedRangeOf(sales(5));
    expect(range).toEqual({ low: expect.any(Number), high: expect.any(Number), count: 5 });
    expect(range.low).toBeLessThanOrEqual(range.high);
    // Never outside what was really paid
    expect(range.low).toBeGreaterThanOrEqual(4000);
    expect(range.high).toBeLessThanOrEqual(9000);
  });

  it('leaves out the single lowest and the single highest sale', () => {
    expect(suggestedRangeOf(sales(5))).toEqual({ low: 4800, high: 5200, count: 5 });
    expect(suggestedRangeOf(sales(7))).toEqual({ low: 4800, high: 6100, count: 7 });
  });

  it('together with the 12 months: 5 sales, one too old, suggest nothing', () => {
    const entries = [1, 2, 3, 4, 366].map(d => entryOf(d, 5000 + d));
    expect(suggestedRangeOf(salesOfKey(KEY, entries, NOW))).toBeNull();
  });
});

describe('Price Check: others for sale now', () => {
  const mine = listingOf(COMIC, { id: 'listing-mine' });
  const other = (id, priceCents, changes = {}) => ({ id, key: KEY, priceCents, ...changes });

  it('gives the count and the lowest price', () => {
    const others = [other('a', 5200), other('b', 4700), other('c', 6100, { inStock: true })];
    expect(activeStatsOf(mine, others)).toEqual({ count: 3, lowest: 4700 });
  });

  it('leaves out the listing itself', () => {
    const others = [other('listing-mine', 100), other('a', 5200)];
    expect(activeStatsOf(mine, others)).toEqual({ count: 1, lowest: 5200 });
    expect(activeStatsOf({ ...mine, id: 'listing-mine' }, others)).toEqual({
      count: 1,
      lowest: 5200,
    });
  });

  it('leaves out other items, graded copies and listings without a key', () => {
    const others = [
      other('a', 5200),
      other('b', 100, { key: keyOf(comic({ itemNumber: '301' })) }),
      other('c', 200, { key: keyOf(comic({ gradingCompany: 'cgc', gradeScore: '9.8' })) }),
      other('d', 300, { key: null }),
    ];
    expect(activeStatsOf(mine, others)).toEqual({ count: 1, lowest: 5200 });
  });

  it('leaves out what is out of stock or has no price', () => {
    const others = [
      other('a', 5200),
      other('b', 100, { inStock: false }),
      other('c', null),
      other('d', 0),
      null,
    ];
    expect(activeStatsOf(mine, others)).toEqual({ count: 1, lowest: 5200 });
  });

  it('answers null when there are none', () => {
    expect(activeStatsOf(mine, [other('listing-mine', 100)])).toBeNull();
    expect(activeStatsOf(mine, [])).toBeNull();
    expect(activeStatsOf(mine, null)).toBeNull();
  });

  it('answers null for a listing without a key, also among others without one', () => {
    const hoodie = listingOf({ categoryLevel1: 'apparel' }, { id: 'listing-mine' });
    const others = [other('a', 5200, { key: null }), other('b', 4000, { key: null })];
    expect(activeStatsOf(hoodie, others)).toBeNull();
  });
});

describe('Price Check: hearts', () => {
  it('shows from 3 hearts', () => {
    expect(shownHeartsOf(0)).toBeNull();
    expect(shownHeartsOf(1)).toBeNull();
    expect(shownHeartsOf(2)).toBeNull();
    expect(shownHeartsOf(3)).toBe(3);
    expect(shownHeartsOf(4)).toBe(4);
    expect(shownHeartsOf(250)).toBe(250);
  });

  it('shows nothing for anything that is not a count', () => {
    expect(shownHeartsOf(null)).toBeNull();
    expect(shownHeartsOf(undefined)).toBeNull();
    expect(shownHeartsOf('3')).toBeNull();
    expect(shownHeartsOf(3.5)).toBeNull();
    expect(shownHeartsOf(NaN)).toBeNull();
  });
});

// ================ Price changes ================ //

describe("Price Check: a listing's price changes", () => {
  const START = Date.parse('2026-11-01T09:00:00.000Z');
  const at = days => new Date(START + days * DAY).toISOString();
  const on = days => at(days).slice(0, 10);
  const change = (days, from, to) => ({ at: at(days), from, to });

  describe('what is kept', () => {
    it('reads the changes from the listing, oldest first, without junk', () => {
      const metadata = {
        capeswapPriceHistory: [
          change(5, 6000, 5000),
          change(1, 5000, 6000),
          { at: 'someday', from: 100, to: 200 },
          { at: at(2), from: 5000, to: 5000 },
          { at: at(3), from: 0, to: 5000 },
          { at: at(4), from: 5000, to: '4000' },
          { at: at(4), to: 4000 },
          null,
        ],
      };
      expect(priceHistoryIn(metadata)).toEqual([change(1, 5000, 6000), change(5, 6000, 5000)]);
      expect(settings.priceCheck.historyKey).toBe('capeswapPriceHistory');
    });

    it('answers an empty list when nothing is kept', () => {
      expect(priceHistoryIn(null)).toEqual([]);
      expect(priceHistoryIn({})).toEqual([]);
      expect(priceHistoryIn({ capeswapPriceHistory: 'none' })).toEqual([]);
    });

    it('adds a change', () => {
      const kept = [change(1, 5000, 6000)];
      expect(priceHistoryWith(kept, change(5, 6000, 5500))).toEqual([
        change(1, 5000, 6000),
        change(5, 6000, 5500),
      ]);
      expect(priceHistoryWith([], change(1, 5000, 6000))).toEqual([change(1, 5000, 6000)]);
      expect(priceHistoryWith(null, change(1, 5000, 6000))).toEqual([change(1, 5000, 6000)]);
    });

    it('ignores the same moment twice', () => {
      const kept = [change(1, 5000, 6000), change(5, 6000, 5500)];
      expect(priceHistoryWith(kept, change(5, 6000, 5500))).toBeNull();
      expect(priceHistoryWith(kept, change(1, 5000, 6000))).toBeNull();
      // The same moment written another way
      const sameMoment = { at: new Date(at(5)), from: 6000, to: 5500 };
      expect(priceHistoryWith(kept, sameMoment)).toBeNull();
    });

    it('ignores what is not a change', () => {
      const kept = [change(1, 5000, 6000)];
      expect(priceHistoryWith(kept, change(5, 6000, 6000))).toBeNull();
      expect(priceHistoryWith(kept, { at: 'someday', from: 6000, to: 5000 })).toBeNull();
      expect(priceHistoryWith(kept, { at: at(5), from: 6000 })).toBeNull();
      expect(priceHistoryWith(kept, { at: at(5), from: 0, to: 5000 })).toBeNull();
      expect(priceHistoryWith(kept, null)).toBeNull();
    });

    it('keeps the changes in the order they happened', () => {
      const kept = [change(1, 5000, 6000), change(9, 5500, 5000)];
      const next = priceHistoryWith(kept, change(5, 6000, 5500));
      expect(next.map(c => c.at)).toEqual([at(1), at(5), at(9)]);
    });

    it('keeps only the newest ones', () => {
      const max = settings.priceCheck.historyMax;
      expect(max).toBeGreaterThan(0);
      const all = Array.from({ length: max + 6 }, (_, i) => change(i, 5000 + i, 5001 + i));
      const next = priceHistoryWith(all.slice(0, -1), all[all.length - 1]);
      expect(next).toHaveLength(max);
      expect(next).toEqual(all.slice(-max));
    });
  });

  describe('what shows', () => {
    it('shows a plain drop: the day and the price before and after', () => {
      expect(shownPriceChangesOf([change(0, 5000, 4000)])).toEqual([
        { on: on(0), from: 5000, to: 4000 },
      ]);
    });

    it('shows a plain raise as a raise', () => {
      expect(shownPriceChangesOf([change(0, 5000, 6000)])).toEqual([
        { on: on(0), from: 5000, to: 6000 },
      ]);
    });

    it('shows nothing for a raise and a drop back to the old price within 7 days', () => {
      expect(shownPriceChangesOf([change(0, 5000, 6000), change(3, 6000, 5000)])).toEqual([]);
      expect(shownPriceChangesOf([change(0, 5000, 6000), change(6, 6000, 5000)])).toEqual([]);
      const sameDay = { at: new Date(START + 60000).toISOString(), from: 6000, to: 5000 };
      expect(shownPriceChangesOf([change(0, 5000, 6000), sameDay])).toEqual([]);
    });

    it('shows one drop from the old price for a raise and a drop below it within 7 days', () => {
      expect(shownPriceChangesOf([change(0, 5000, 6000), change(3, 6000, 4500)])).toEqual([
        { on: on(3), from: 5000, to: 4500 },
      ]);
    });

    it('never shows a drop for a raise and a smaller drop within 7 days', () => {
      const shown = shownPriceChangesOf([change(0, 5000, 6000), change(3, 6000, 5500)]);
      expect(shown.filter(c => c.to < c.from)).toEqual([]);
      expect(shown).toEqual([{ on: on(3), from: 5000, to: 5500 }]);
    });

    it('shows both for a raise and a drop 8 days later', () => {
      expect(shownPriceChangesOf([change(0, 5000, 6000), change(8, 6000, 5000)])).toEqual([
        { on: on(8), from: 6000, to: 5000 },
        { on: on(0), from: 5000, to: 6000 },
      ]);
    });

    it('shows a drop that came before a raise', () => {
      const history = [change(0, 5000, 4000), change(10, 4000, 6000), change(12, 6000, 4000)];
      expect(shownPriceChangesOf(history)).toEqual([{ on: on(0), from: 5000, to: 4000 }]);
    });

    it('shows a drop in two steps after a raise as one drop from the old price', () => {
      const history = [change(0, 5000, 8000), change(1, 8000, 7000), change(2, 7000, 4000)];
      expect(shownPriceChangesOf(history)).toEqual([{ on: on(2), from: 5000, to: 4000 }]);
    });
    // back, so the price that went $50 -> $60 -> $70 -> $50 in two days shows as a drop
    // "$60 -> $50" (and $50 -> $60 -> $70 -> $40 as a drop "$60 -> $40", when the real drop is
    // $50 -> $40). The rule: a raise followed by a drop within 7 days is not shown as a drop.
    it('shows no drop for a raise in two steps and a drop back within 7 days', () => {
      const back = [change(0, 5000, 6000), change(1, 6000, 7000), change(2, 7000, 5000)];
      expect(shownPriceChangesOf(back).filter(c => c.to < c.from)).toEqual([]);
      const below = [change(0, 5000, 6000), change(1, 6000, 7000), change(2, 7000, 4000)];
      expect(shownPriceChangesOf(below)).toEqual([{ on: on(2), from: 5000, to: 4000 }]);
    });

    it('lists the newest first', () => {
      const history = [change(0, 5000, 4000), change(20, 4000, 3500), change(40, 3500, 3900)];
      expect(shownPriceChangesOf(history)).toEqual([
        { on: on(40), from: 3500, to: 3900 },
        { on: on(20), from: 4000, to: 3500 },
        { on: on(0), from: 5000, to: 4000 },
      ]);
      // Whatever order they were kept in
      expect(shownPriceChangesOf([...history].reverse())).toEqual(shownPriceChangesOf(history));
    });

    it('shows each plain drop of several', () => {
      const history = [change(0, 5000, 4500), change(2, 4500, 4000), change(4, 4000, 3500)];
      expect(shownPriceChangesOf(history).map(c => [c.from, c.to])).toEqual([
        [4000, 3500],
        [4500, 4000],
        [5000, 4500],
      ]);
    });

    it('shows nothing for nothing, and leaves out junk', () => {
      expect(shownPriceChangesOf([])).toEqual([]);
      expect(shownPriceChangesOf(null)).toEqual([]);
      expect(
        shownPriceChangesOf([{ at: 'someday', from: 1, to: 2 }, change(1, 5000, 5000)])
      ).toEqual([]);
    });

    it('shows what the listing keeps', () => {
      const metadata = { capeswapPriceHistory: [change(0, 5000, 6000), change(3, 6000, 4500)] };
      expect(shownPriceChangesOf(priceHistoryIn(metadata))).toEqual([
        { on: on(3), from: 5000, to: 4500 },
      ]);
    });
  });
});

// ================ The "Sold" switch ================ //

describe('Price Check: sold items on search', () => {
  const entries = [
    entryOf(1, 5000, {
      title: 'Amazing Spider-Man #300 first Venom',
      photo: { id: 'image-1', url: 'https://cdn.example.test/venom.jpg' },
    }),
    entryOf(2, 12000, {
      title: 'Batman: The Killing Joke',
      universe: 'dc',
      facts: { condition: 'fair' },
    }),
    entryOf(3, 3500, {
      title: 'Spider-Man hoodie, size L',
      key: null,
      category: 'apparel',
      facts: { condition: 'good' },
    }),
    entryOf(4, 64900, {
      title: 'LEGO Millennium Falcon 75192',
      key: keyOf(LEGO),
      category: 'lego-sets',
      universe: 'star-wars',
      facts: { condition: 'new-sealed', box: 'sealed' },
    }),
    entryOf(400, 9900, { title: 'Sold too long ago' }),
    entryOf(5, 7700, { title: 'A refunded order', remove: true }),
    { txId: 'order-gone', remove: true },
  ];
  const titles = filters => soldPageOf(entries, filters, NOW).items.map(i => i.title);

  it('lists the sales of the last 12 months, newest first', () => {
    const page = soldPageOf(entries, {}, NOW);
    expect(page.total).toBe(4);
    expect(page.page).toBe(1);
    expect(page.pages).toBe(1);
    expect(page.items.map(i => i.title)).toEqual([
      'Amazing Spider-Man #300 first Venom',
      'Batman: The Killing Joke',
      'Spider-Man hoodie, size L',
      'LEGO Millennium Falcon 75192',
    ]);
  });

  it('shows nothing older than 12 months', () => {
    const edge = [
      entryOf(364, 1000, { title: 'Inside' }),
      entryOf(366, 2000, { title: 'Outside' }),
    ];
    expect(soldPageOf(edge, {}, NOW).items.map(i => i.title)).toEqual(['Inside']);
    expect(titles({ keywords: 'long ago' })).toEqual([]);
  });

  it('never shows an order that was cancelled or refunded', () => {
    expect(titles({})).not.toContain('A refunded order');
    expect(titles({ keywords: 'refunded' })).toEqual([]);
  });

  it('gives each item its title, category, universe, condition, price, day and photo', () => {
    const [first, second] = soldPageOf(entries, {}, NOW).items;
    expect(first).toEqual({
      title: 'Amazing Spider-Man #300 first Venom',
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      amount: 5000,
      soldOn: daysAgo(1).slice(0, 10),
      photoUrl: 'https://cdn.example.test/venom.jpg',
    });
    expect(second.photoUrl).toBeNull();
  });

  it('gives no IDs with an item', () => {
    const page = soldPageOf(entries, {}, NOW);
    page.items.forEach(item => {
      expect(Object.keys(item).sort()).toEqual([
        'amount',
        'category',
        'facts',
        'photoUrl',
        'soldOn',
        'title',
        'universe',
      ]);
    });
    const text = JSON.stringify(page);
    expect(text).not.toMatch(/order-|image-1|txId|"key"|"id"/);
    expect(text).not.toContain(KEY);
  });

  it('filters on the category', () => {
    expect(titles({ category: 'comics' })).toEqual([
      'Amazing Spider-Man #300 first Venom',
      'Batman: The Killing Joke',
    ]);
    expect(titles({ category: 'statues' })).toEqual([]);
  });

  it('filters on the universe', () => {
    expect(titles({ universe: 'dc' })).toEqual(['Batman: The Killing Joke']);
    expect(titles({ universe: 'star-wars' })).toEqual(['LEGO Millennium Falcon 75192']);
  });

  it('filters on the condition', () => {
    expect(titles({ condition: 'good' })).toEqual(['Spider-Man hoodie, size L']);
    expect(titles({ condition: 'new-sealed' })).toEqual(['LEGO Millennium Falcon 75192']);
  });

  it('takes comma lists: any of them', () => {
    expect(titles({ category: 'apparel,lego-sets' })).toEqual([
      'Spider-Man hoodie, size L',
      'LEGO Millennium Falcon 75192',
    ]);
    expect(titles({ category: ' apparel , lego-sets ,' })).toHaveLength(2);
    expect(titles({ universe: 'dc,star-wars' })).toHaveLength(2);
    expect(titles({ condition: 'fair,good' })).toEqual([
      'Batman: The Killing Joke',
      'Spider-Man hoodie, size L',
    ]);
  });

  it('needs every filter to match', () => {
    expect(titles({ category: 'comics', universe: 'marvel' })).toEqual([
      'Amazing Spider-Man #300 first Venom',
    ]);
    expect(titles({ category: 'comics', universe: 'star-wars' })).toEqual([]);
    expect(titles({ category: 'comics,apparel', universe: 'marvel', condition: 'good' })).toEqual([
      'Spider-Man hoodie, size L',
    ]);
  });

  it('needs every word of the keywords, in any order and any case', () => {
    expect(titles({ keywords: 'spider-man' })).toEqual([
      'Amazing Spider-Man #300 first Venom',
      'Spider-Man hoodie, size L',
    ]);
    expect(titles({ keywords: 'venom SPIDER-MAN' })).toEqual([
      'Amazing Spider-Man #300 first Venom',
    ]);
    expect(titles({ keywords: '  hoodie   spider-man ' })).toEqual(['Spider-Man hoodie, size L']);
    expect(titles({ keywords: 'spider-man batman' })).toEqual([]);
    expect(titles({ keywords: 'falcon 75192' })).toEqual(['LEGO Millennium Falcon 75192']);
    expect(titles({ keywords: 'falcon 10179' })).toEqual([]);
  });

  it('searches with keywords and filters together', () => {
    expect(titles({ keywords: 'spider-man', category: 'apparel' })).toEqual([
      'Spider-Man hoodie, size L',
    ]);
  });

  // Pre-launch fix 2: sold from the moment the buyer paid
  describe('items whose buyer paid', () => {
    const paidEntry = (days, cents, changes = {}) => ({
      key: null,
      title: `Paid ${days} days ago`,
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      priceCents: cents,
      soldAt: daysAgo(days),
      paidAt: daysAgo(days),
      photo: null,
      txId: `paid-${days}-${cents}`,
      paidOnly: true,
      ...changes,
    });

    it('lists an order that is paid and not completed, with its price and paid day', () => {
      const list = [entryOf(5, 5000, { title: 'Completed' }), paidEntry(2, 4200)];
      const page = soldPageOf(list, {}, NOW);
      expect(page.total).toBe(2);
      expect(page.items[0]).toEqual({
        title: 'Paid 2 days ago',
        category: 'comics',
        universe: 'marvel',
        facts: { condition: 'very-good' },
        amount: 4200,
        soldOn: daysAgo(2).slice(0, 10),
        photoUrl: null,
      });
      expect(page.items[1].title).toBe('Completed');
    });

    it('keeps the day an item was paid for after its order completed', () => {
      // Paid 20 days ago, completed 4 days ago: the list still says 20 days ago
      const list = [
        entryOf(4, 5000, { title: 'Paid first', paidAt: daysAgo(20) }),
        entryOf(10, 6000, { title: 'Paid later', paidAt: daysAgo(12) }),
      ];
      const page = soldPageOf(list, {}, NOW);
      expect(page.items.map(i => i.title)).toEqual(['Paid later', 'Paid first']);
      expect(page.items.map(i => i.soldOn)).toEqual([
        daysAgo(12).slice(0, 10),
        daysAgo(20).slice(0, 10),
      ]);
    });

    it('falls back to the completed day for a sale without a paid day', () => {
      const list = [entryOf(3, 5000, { title: 'No paid day', paidAt: undefined })];
      expect(soldPageOf(list, {}, NOW).items[0].soldOn).toBe(daysAgo(3).slice(0, 10));
      const odd = [entryOf(3, 5000, { title: 'Odd paid day', paidAt: 'not a time' })];
      expect(soldPageOf(odd, {}, NOW).items[0].soldOn).toBe(daysAgo(3).slice(0, 10));
    });

    it('counts the 12 months from the day it was paid for', () => {
      const list = [
        paidEntry(364, 1000, { title: 'Inside' }),
        paidEntry(366, 2000, { title: 'Outside' }),
        entryOf(360, 3000, { title: 'Completed inside, paid outside', paidAt: daysAgo(370) }),
        paidEntry(-1, 4000, { title: 'Dated after now' }),
      ];
      expect(soldPageOf(list, {}, NOW).items.map(i => i.title)).toEqual(['Inside']);
    });

    it('follows the search like any other sold item', () => {
      const list = [
        paidEntry(1, 1000, { title: 'Batman cowl', universe: 'dc', category: 'cosplay' }),
        paidEntry(2, 2000, { title: 'Spider-Man hoodie' }),
      ];
      const titlesOf = filters => soldPageOf(list, filters, NOW).items.map(i => i.title);
      expect(titlesOf({ keywords: 'batman' })).toEqual(['Batman cowl']);
      expect(titlesOf({ universe: 'marvel' })).toEqual(['Spider-Man hoodie']);
      expect(titlesOf({ category: 'cosplay', universe: 'marvel' })).toEqual([]);
    });

    it('gives no IDs and no marks with it', () => {
      const [item] = soldPageOf([paidEntry(1, 1000)], {}, NOW).items;
      expect(Object.keys(item).sort()).toEqual([
        'amount',
        'category',
        'facts',
        'photoUrl',
        'soldOn',
        'title',
        'universe',
      ]);
    });
  });

  describe('a few items for the home shelf and the empty search', () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      entryOf(i + 1, 1000 + i, { title: `Sold item ${i + 1}` })
    );

    it('gives only as many as asked, newest first, and still counts them all', () => {
      const few = soldPageOf(many, { limit: '3' }, NOW);
      expect(few.items.map(i => i.title)).toEqual(['Sold item 1', 'Sold item 2', 'Sold item 3']);
      expect(few.total).toBe(30);
      expect(soldPageOf(many, { limit: 1 }, NOW).items).toHaveLength(1);
    });

    it('never gives more than a full page, whatever is asked', () => {
      const perPage = settings.priceCheck.soldPerPage;
      expect(soldPageOf(many, { limit: '500' }, NOW).items).toHaveLength(perPage);
      ['0', '-3', 'abc', '', undefined, null].forEach(limit => {
        expect(soldPageOf(many, { limit }, NOW).items).toHaveLength(perPage);
      });
    });
  });

  // Round 2, fix 3: the home shelf leaves out its live listings and shows each listing once
  describe('the listings the home shelf shows for sale', () => {
    const LIVE_A = '6b24ec1e-cb92-49ec-abae-48020d0d8592';
    const LIVE_B = '6b24ec22-6d2c-4d5b-be1b-1be1d8880978';
    const SOLD_OUT = '6b1f0000-0000-4000-8000-000000000001';
    const list = [
      entryOf(1, 3600, { title: 'TEST comic A', listingId: LIVE_A, paidOnly: true }),
      entryOf(2, 2600, { title: 'TEST figure', listingId: SOLD_OUT }),
      entryOf(3, 2500, { title: 'TEST figure, sold before', listingId: SOLD_OUT }),
      entryOf(4, 4000, { title: 'TEST comic B', listingId: LIVE_B }),
      entryOf(5, 1000, { title: 'Older sale, no listing known' }),
    ];
    const titlesOf = filters => soldPageOf(list, filters, NOW).items.map(i => i.title);

    it('leaves out the sales of the listings it names, in any letters, and counts the rest', () => {
      const page = soldPageOf(list, { skipListings: `${LIVE_A},${LIVE_B.toUpperCase()}` }, NOW);
      expect(page.items.map(i => i.title)).toEqual([
        'TEST figure',
        'TEST figure, sold before',
        'Older sale, no listing known',
      ]);
      expect(page.total).toBe(3);
    });

    it('keeps only the newest sale of each listing when asked', () => {
      expect(titlesOf({ skipListings: LIVE_A, onePerListing: '1', limit: '3' })).toEqual([
        'TEST figure',
        'TEST comic B',
        'Older sale, no listing known',
      ]);
      // Without it, every sale shows, as on search
      expect(titlesOf({})).toHaveLength(5);
    });

    it('ignores what is not a listing ID, and takes at most 12', () => {
      expect(titlesOf({ skipListings: 'abc,,not-an-id' })).toHaveLength(5);
      expect(titlesOf({ skipListings: [LIVE_A] })).toHaveLength(5);
      const thirteen = [...Array.from({ length: 12 }, () => SOLD_OUT.replace('1', '2')), LIVE_A];
      expect(titlesOf({ skipListings: thirteen.join(',') })).toHaveLength(5);
    });

    it('never sends a listing ID out', () => {
      soldPageOf(list, { onePerListing: '1' }, NOW).items.forEach(item => {
        expect(item).not.toHaveProperty('listingId');
        expect(JSON.stringify(item)).not.toContain(SOLD_OUT);
      });
    });
  });

  describe('pages', () => {
    const perPage = settings.priceCheck.soldPerPage;
    const many = Array.from({ length: perPage * 2 + 2 }, (_, i) =>
      entryOf(i + 1, 1000 + i, { title: `Sold item ${i + 1}` })
    );
    const pageOf = page => soldPageOf(many, { page }, NOW);

    it('shows one page at a time', () => {
      const first = pageOf(1);
      expect(first.items).toHaveLength(perPage);
      expect(first).toMatchObject({ page: 1, pages: 3, total: perPage * 2 + 2 });
      expect(first.items[0].title).toBe('Sold item 1');
      const second = pageOf('2');
      expect(second.items).toHaveLength(perPage);
      expect(second.page).toBe(2);
      expect(second.items[0].title).toBe(`Sold item ${perPage + 1}`);
      const last = pageOf(3);
      expect(last.items.map(i => i.title)).toEqual([
        `Sold item ${perPage * 2 + 1}`,
        `Sold item ${perPage * 2 + 2}`,
      ]);
    });

    it('never shows an item on two pages', () => {
      const all = [1, 2, 3].flatMap(page => pageOf(page).items.map(i => i.title));
      expect(all).toHaveLength(many.length);
      expect(unique(all)).toHaveLength(many.length);
    });

    it('keeps the page inside what there is', () => {
      expect(pageOf(99).page).toBe(3);
      expect(pageOf(99).items).toHaveLength(2);
      expect(pageOf(0).page).toBe(1);
      expect(pageOf(-2).page).toBe(1);
      expect(pageOf('abc').page).toBe(1);
      expect(pageOf(undefined).page).toBe(1);
      expect(pageOf('').items[0].title).toBe('Sold item 1');
    });

    it('counts the pages of what matches', () => {
      const one = soldPageOf(many, { keywords: 'item 50' }, NOW);
      expect(one).toMatchObject({ page: 1, pages: 1, total: 1 });
    });

    it('answers an empty first page for nothing', () => {
      const empty = { items: [], page: 1, pages: 1, total: 0 };
      expect(soldPageOf([], {}, NOW)).toEqual(empty);
      expect(soldPageOf(null, undefined, NOW)).toEqual(empty);
      expect(soldPageOf(many, { category: 'statues', page: 2 }, NOW)).toEqual(empty);
    });
  });
});
