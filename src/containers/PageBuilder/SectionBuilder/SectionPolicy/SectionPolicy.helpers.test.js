import { getPolicyParts, slugify, SUMMARY_BLOCK_ID } from './SectionPolicy.helpers';

const block = (blockId, text, title) => ({
  blockType: 'defaultBlock',
  blockId,
  title: { fieldType: 'heading2', content: title || '' },
  text: { fieldType: 'markdown', content: text },
});

describe('SectionPolicy.helpers', () => {
  describe('slugify', () => {
    it('makes an anchor from a heading', () => {
      expect(slugify('When sellers get paid')).toBe('when-sellers-get-paid');
      expect(slugify('  What the Guarantee covers  ')).toBe('what-the-guarantee-covers');
      expect(slugify('Fees: 5% & more!')).toBe('fees-5-more');
      expect(slugify('Café rules')).toBe('cafe-rules');
    });

    it('gives an empty text when nothing is left', () => {
      expect(slugify('???')).toBe('');
      expect(slugify(undefined)).toBe('');
    });
  });

  describe('getPolicyParts', () => {
    it('sorts the summary block from the text', () => {
      const summary = block(SUMMARY_BLOCK_ID, 'Listing is free.', 'The short version');
      const text = block('text', '## For sellers\n\nA\n\n## For buyers\n\nB');
      const parts = getPolicyParts([summary, text], 'policy');

      expect(parts.summaryBlock).toBe(summary);
      expect(parts.bodyBlocks).toHaveLength(1);
      expect(parts.bodyBlocks[0].blockId).toBe('text');
    });

    it('builds the list from the "##" headings and gives each an anchor', () => {
      const markdown = '## For sellers\n\nA\n\n### A detail\n\n## For buyers\n\nB';
      const parts = getPolicyParts([block('text', markdown)], 'policy');

      expect(parts.headingTag).toBe('h2');
      expect(parts.jumpLinks).toEqual([
        { id: 'for-sellers', text: 'For sellers' },
        { id: 'for-buyers', text: 'For buyers' },
      ]);
      expect(parts.headingIdsByText[markdown]).toEqual(['for-sellers', 'for-buyers']);
    });

    it('never gives two parts of the page the same anchor', () => {
      const markdown = '## Policy\n\nA\n\n## Fees\n\nB\n\n## Fees\n\nC\n\n## Short version';
      const parts = getPolicyParts([block('fees', markdown)], 'policy');
      const ids = parts.jumpLinks.map(link => link.id);

      // "policy" is the section's anchor and "fees" the block's
      expect(ids).toEqual(['policy-2', 'fees-2', 'fees-3', 'short-version-2']);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('follows a text that writes its sections with "#" or "###"', () => {
      const big = getPolicyParts([block('text', '# One\n\n## Detail\n\n# Two')], 'policy');
      expect(big.headingTag).toBe('h1');
      expect(big.jumpLinks.map(link => link.text)).toEqual(['One', 'Two']);

      const small = getPolicyParts([block('text', '### One\n\n### Two')], 'policy');
      expect(small.headingTag).toBe('h3');
      expect(small.jumpLinks.map(link => link.text)).toEqual(['One', 'Two']);
    });

    it('puts a block title on the list, with the block as its anchor', () => {
      const parts = getPolicyParts(
        [block('for-sellers', 'Listing is free.', 'For sellers'), block('', 'B', 'For buyers')],
        'policy'
      );
      expect(parts.jumpLinks).toEqual([
        { id: 'for-sellers', text: 'For sellers' },
        { id: 'for-buyers', text: 'For buyers' },
      ]);
      // A block without an anchor in Console is drawn with the one made from its title
      expect(parts.bodyBlocks[1].blockId).toBe('for-buyers');
    });

    it('works without blocks and without a summary', () => {
      expect(getPolicyParts(undefined, 'policy')).toEqual({
        summaryBlock: null,
        bodyBlocks: [],
        jumpLinks: [],
        headingTag: 'h2',
        headingIdsByText: {},
      });
    });
  });
});
