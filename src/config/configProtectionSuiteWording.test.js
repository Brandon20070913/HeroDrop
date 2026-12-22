/**
 * Protection suite: the draft words on the policy pages. They show only with their own switch,
 * follow the settings' amounts, and use none of the words CapeSwap never uses.
 */
import config from './configProtectionSuite';
import { sellerProtectionChanges } from './configAntiScamWording';
import configSellerProtectionWording from './configSellerProtectionWording';
import { privacyDraft, returnsDraft, sellerProtectionDraft } from './configProtectionSuiteWording';
import { sellerProtectionPageData, withPageChanges } from '../util/capeswapSellerProtectionCore';
import messages from '../translations/en.json';

const ALL = Object.keys(config.switches).reduce((all, name) => ({ ...all, [name]: true }), {});
const NUMBERS = Object.keys(config.numbers).reduce(
  (all, name) => ({ ...all, [name]: config.numbers[name].value }),
  {}
);
const protection = (on = ALL, numbers = {}) => ({ on, numbers: { ...NUMBERS, ...numbers } });
const textOf = changes => JSON.stringify(changes);
const drafts = p => [sellerProtectionDraft(p), returnsDraft(p), privacyDraft(p)];

describe('the draft words of the protection suite', () => {
  it('show nothing without their own switch, whatever else is on', () => {
    expect(drafts(protection({ ...ALL, draftWording: false }))).toEqual([null, null, []]);
  });

  it('show only the parts that are on', () => {
    expect(drafts(protection({ draftWording: true }))).toEqual([null, null, []]);
    const { parts } = sellerProtectionDraft(protection({ draftWording: true, sellerCaps: true }));
    expect(parts.map(p => p.title)).toEqual(['While you’re new']);
    expect(parts[0].text).toContain('2 open orders at once, for up to $750 together');
  });

  it('follow the amounts in the settings', () => {
    const p = protection(ALL, {
      deliveryLockRequiredCents: 120000,
      weightPercent: 8,
      capMaxCents: 99950,
    });
    const text = drafts(p)
      .map(textOf)
      .join('');
    expect(text).toContain('$1,200 or more need a signature');
    expect(text).toContain('over 8% or over 4 oz');
    expect(text).toContain('$999.50');
    expect(text).not.toMatch(/undefined|NaN|null oz/);
  });

  it('replace the older weight rule on the page, so it never says two different things', () => {
    const wording = configSellerProtectionWording.wordingFor(true, true);
    const page = sellerProtectionPageData(wording, 'CapeSwap', '');
    const withLayers = withPageChanges(page, sellerProtectionChanges({ weightMatch: true }));
    expect(textOf(withLayers)).toContain('CapeSwap flags the claim');
    const shown = textOf(withPageChanges(withLayers, sellerProtectionDraft(protection())));
    expect(shown).not.toContain('CapeSwap flags the claim');
    // Every part is there once, and every heading it goes above exists
    sellerProtectionDraft(protection()).parts.forEach(({ title, before }) => {
      expect(shown.split(`## ${title}`)).toHaveLength(2);
      expect(textOf(page)).toContain(`## ${before}`);
    });
  });

  it('never use a word CapeSwap does not use about items or sellers', () => {
    const suiteTexts = Object.keys(messages)
      .filter(key => /^(CapeSwapProtection|HeroDrop\.protection)\./.test(key))
      .map(key => messages[key]);
    expect(suiteTexts.length).toBeGreaterThan(100);
    const everything = [...drafts(protection()).map(textOf), ...suiteTexts].join('\n');
    expect(everything).not.toMatch(/authentic|verified|official|licensed|guaranteed real/i);
  });
});
