// Launch basics, Build 4: the Seller Protection page and "Lost or broken in shipping"
const {
  hasPlaceholder,
  sellerProtectionPageData,
  withLostOrBroken,
} = require('./capeswapSellerProtectionCore');
const wording = require('../config/configSellerProtectionWording');

const FINAL = {
  page: {
    title: 'Seller Protection',
    updated: 'Last updated January 2, 2027',
    description: 'What sellers can count on.',
    shortVersionTitle: 'the short version',
    shortVersion: 'Short words.',
    text: '## Part one\n\nLong words.',
  },
  lostOrBroken: { title: 'Lost or broken in shipping', text: 'The rule.' },
};

const shippingPage = lastText => ({
  meta: {},
  sections: [
    {
      sectionId: 'policy',
      sectionType: 'article',
      title: { fieldType: 'heading1', content: 'Shipping rules' },
      blocks: [
        { blockId: 'short-version', text: { fieldType: 'markdown', content: 'Short.' } },
        { blockId: 'text', text: { fieldType: 'markdown', content: lastText } },
      ],
    },
  ],
});

describe('Launch basics, Build 4: Seller Protection words', () => {
  it("has Brandon's final words, with no placeholder left", () => {
    expect(hasPlaceholder(wording.page)).toBe(false);
    expect(wording.page.updated).toBe('Last updated December 20, 2026');
    expect(wording.page.text).not.toMatch(/PLACEHOLDER|card dispute/i);
    expect(hasPlaceholder(wording.lostOrBroken)).toBe(false);
    expect(wording.page.title).toBe('Seller Protection');
    expect(wording.lostOrBroken.title).toBe('Lost or broken in shipping');
    expect(hasPlaceholder(FINAL.page)).toBe(false);
  });

  it('draws the page like a Console rules page', () => {
    const data = sellerProtectionPageData(FINAL, 'CapeSwap');
    expect(data.meta.pageTitle.content).toBe('Seller Protection | CapeSwap');
    expect(data.sections).toHaveLength(1);
    const [section] = data.sections;
    expect(section.sectionType).toBe('article');
    expect(section.title).toEqual({ fieldType: 'heading1', content: 'Seller Protection' });
    expect(section.description.content).toBe('Last updated January 2, 2027');
    expect(section.blocks.map(b => b.text.content)).toEqual([
      'Short words.',
      '## Part one\n\nLong words.',
    ]);
    expect(section.blocks[0].title.content).toBe('the short version');
  });

  it('says when an order is complete in the same sentence as the help pages', () => {
    const {
      ORDER_COMPLETES,
      ORDER_COMPLETES_AFTER_DELIVERY,
    } = require('../config/configOrderCompletes');
    const real = require('../config/configSellerProtectionWording');
    expect(real.page.text).toContain(
      'CapeSwap holds the payment until the order is complete, then sends it to your bank account. {orderCompletes}'
    );
    [ORDER_COMPLETES, ORDER_COMPLETES_AFTER_DELIVERY].forEach(sentence => {
      const text = sellerProtectionPageData(real, 'CapeSwap', sentence).sections[0].blocks[1].text
        .content;
      expect(text).toContain(`your bank account. ${sentence}\n`);
      expect(text).not.toContain('{orderCompletes}');
    });
  });

  it('adds "Lost or broken in shipping" above the page\'s last line rule', () => {
    const page = shippingPage('## For buyers\n\n- Customs.\n\n---\n\nQuestions? Ask us.\n');
    const before = JSON.stringify(page);
    const added = withLostOrBroken(page, FINAL);
    expect(added.sections[0].blocks[1].text.content).toBe(
      '## For buyers\n\n- Customs.\n\n## Lost or broken in shipping\n\nThe rule.\n\n---\n\nQuestions? Ask us.\n'
    );
    expect(added.sections[0].blocks).toHaveLength(2);
    // The page from Console is left as it was
    expect(JSON.stringify(page)).toBe(before);
  });

  it('adds it as a new box at the end when the page has no line rule', () => {
    const added = withLostOrBroken(shippingPage('## For buyers\n\n- Customs.'), FINAL);
    const { blocks } = added.sections[0];
    expect(blocks).toHaveLength(3);
    expect(blocks[1].text.content).toBe('## For buyers\n\n- Customs.');
    expect(blocks[2].text.content).toBe('## Lost or broken in shipping\n\nThe rule.');
  });

  it('leaves a page without an article, or no page, as it is', () => {
    const odd = { sections: [{ sectionType: 'hero', blocks: [] }] };
    expect(withLostOrBroken(odd, FINAL)).toBe(odd);
    expect(withLostOrBroken(undefined, FINAL)).toBeUndefined();
  });
});
