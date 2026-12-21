import { antiScamRefusalOf } from './capeswapAntiScam';
import { checkoutRefusalOf } from './capeswapSealed';
import { withPageChanges } from './capeswapSellerProtectionCore';
import {
  privacyParts,
  returnsChanges,
  sellerProtectionChanges,
  termsParts,
} from '../config/configAntiScamWording';

describe('anti-scam refusals at checkout', () => {
  it('reads the review and ID check refusals', () => {
    expect(antiScamRefusalOf({ statusText: 'capeswapAccountReview' })).toEqual({ kind: 'review' });
    expect(antiScamRefusalOf({ statusText: 'capeswapBuyerIdCheck/processing/30000' })).toEqual({
      kind: 'idCheck',
      state: 'processing',
      minCents: 30000,
    });
    expect(antiScamRefusalOf({ statusText: 'something else' })).toBeNull();
    expect(checkoutRefusalOf({ statusText: 'capeswapAccountReview' })).toEqual({ kind: 'review' });
  });
});

describe('anti-scam page words', () => {
  const page = text => ({
    sections: [
      {
        sectionType: 'article',
        sectionId: 'main',
        blocks: [{ blockId: 'b1', text: { fieldType: 'markdown', content: text } }],
      },
    ],
  });
  const contentOf = data => data.sections[0].blocks.map(b => b.text.content).join('\n');

  it('adds nothing while every layer is off', () => {
    expect(sellerProtectionChanges({})).toBeNull();
    expect(returnsChanges({})).toBeNull();
    expect(privacyParts({})).toEqual([]);
    expect(termsParts({})).toEqual([]);
  });

  it('swaps the return steps on the Returns page for CapeSwap labels', () => {
    const console = page(`## How a claim works

4. If CapeSwap approves a return, the seller adds a prepaid return label within 2 days.
5. You ship the item back within 5 days of getting the label, with tracking, in the condition it arrived. An item over $500 goes back with signature confirmation.

## Change of mind

No returns.

---

Questions?`);
    const changed = contentOf(
      withPageChanges(console, returnsChanges({ labelReturns: true, weightMatch: true }))
    );
    expect(changed).toContain(
      'a prepaid CapeSwap return label is made for the order within 2 days'
    );
    expect(changed).toContain('then tap "I dropped it off"');
    expect(changed).not.toContain('with tracking, in the condition');
    expect(changed.indexOf('## Returns ship only on CapeSwap labels')).toBeLessThan(
      changed.indexOf('## Change of mind')
    );
    expect(changed).toContain("records the package's weight");
  });

  it('marks the privacy and terms parts as drafts for the lawyer', () => {
    const layers = { burnerBlock: true, buyerIdCheck: true, buyerIdMinCents: 25000 };
    privacyParts(layers).forEach(part =>
      expect(part.text).toMatch(/TODO: (Check with lawyer|Brandon \+ lawyer review)/)
    );
    termsParts(layers).forEach(part => expect(part.text).toContain('TODO'));
    expect(privacyParts(layers)[1].text).toContain('$250');
  });

  it('uses no words the site never says about items or sellers', () => {
    const all = JSON.stringify([
      sellerProtectionChanges({
        weightMatch: true,
        lockedNumbers: true,
        burnerBlock: true,
        labelReturns: true,
        buyerIdCheck: true,
        noPartialPerk: true,
      }),
      returnsChanges({ labelReturns: true, weightMatch: true }),
      privacyParts({ burnerBlock: true, buyerIdCheck: true }),
      termsParts({ burnerBlock: true, buyerIdCheck: true }),
    ]);
    expect(all).not.toMatch(
      /authentic|verified|official|licensed|guaranteed real|marvel|disney|star wars|harry potter/i
    );
  });
});
