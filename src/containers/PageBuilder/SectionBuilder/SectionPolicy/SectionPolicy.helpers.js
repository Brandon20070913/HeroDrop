import { getMarkdownHeadings } from '../../markdownProcessor';

/**
 * HeroDrop policy pages: how a page's blocks are sorted out.
 *
 * A policy page (Fees, Shipping rules, Returns and refunds) is one "Article" section with the
 * anchor link ID "policy" in Console. Its blocks are:
 * - one block with the anchor link ID "short-version": the summary box,
 * - every other block: the page's text.
 *
 * The "On this page" list is built from the headings of the text, so it follows the owner's
 * words by itself.
 */

// The anchor link ID of the summary block
export const SUMMARY_BLOCK_ID = 'short-version';

// A text's sections start at "##". A text written with "#" or "###" for its sections works
// too: the largest heading size found in the text is the one that goes on the list.
const MAX_SECTION_DEPTH = 3;

const cleanText = value => (typeof value === 'string' ? value.trim() : '');

/**
 * An anchor made from a heading's words: "When sellers get paid" becomes
 * "when-sellers-get-paid". Only small letters, numbers and dashes.
 *
 * @param {string} text the heading's words
 * @returns {string} the anchor, or an empty text when no letter or number is left
 */
export const slugify = text =>
  cleanText(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// An anchor that no other part of the page uses yet: "fees", then "fees-2", "fees-3"...
const uniqueId = (wanted, used) => {
  const base = wanted || 'section';
  let candidate = base;
  for (let i = 2; used.has(candidate); i++) {
    candidate = `${base}-${i}`;
  }
  used.add(candidate);
  return candidate;
};

const isSummaryBlock = block => cleanText(block?.blockId).toLowerCase() === SUMMARY_BLOCK_ID;
const markdownOf = block => (block?.text?.fieldType === 'markdown' ? block.text.content || '' : '');
const titleOf = block =>
  /^heading[1-6]$/.test(block?.title?.fieldType || '') ? cleanText(block.title.content) : '';

/**
 * Sort a policy section's blocks into the summary box and the text, and work out the
 * "On this page" list with the anchor of every heading on it.
 *
 * @param {Array<Object>?} blocks the section's blocks, as Console sends them
 * @param {string?} sectionId the section's own anchor, which no heading may reuse
 * @returns {{
 *   summaryBlock: Object|null,
 *   bodyBlocks: Array<Object>,
 *   jumpLinks: Array<{ id: string, text: string }>,
 *   headingTag: string,
 *   headingIdsByText: Object<string, Array<string>>,
 * }} bodyBlocks carry the anchor each block is drawn with (blockId); headingIdsByText gives,
 *   for a block's text, the anchors of its section headings in order
 */
export const getPolicyParts = (blocks, sectionId) => {
  const allBlocks = Array.isArray(blocks) ? blocks.filter(Boolean) : [];
  const summaryBlock = allBlocks.find(isSummaryBlock) || null;
  const textBlocks = allBlocks.filter(block => block !== summaryBlock);

  // The size of the headings that start a section of the text
  const headingsByBlock = textBlocks.map(block => getMarkdownHeadings(markdownOf(block)));
  const depths = headingsByBlock
    .flat()
    .map(heading => heading.depth)
    .filter(depth => depth <= MAX_SECTION_DEPTH);
  const sectionDepth = depths.length > 0 ? Math.min(...depths) : 2;

  // Anchors already taken on the page
  const used = new Set([cleanText(sectionId), SUMMARY_BLOCK_ID].filter(Boolean));
  textBlocks.forEach(block => {
    const id = cleanText(block.blockId);
    if (id) {
      used.add(id);
    }
  });

  const jumpLinks = [];
  const headingIdsByText = {};

  const bodyBlocks = textBlocks.map((block, index) => {
    const title = titleOf(block);
    // A block is drawn with its own anchor from Console. A block without one gets an anchor
    // made from its title, so its title can be on the list too.
    const blockId = cleanText(block.blockId) || uniqueId(slugify(title) || 'part', used);
    if (title) {
      jumpLinks.push({ id: blockId, text: title });
    }

    const ids = [];
    headingsByBlock[index]
      .filter(heading => heading.depth === sectionDepth)
      .forEach(heading => {
        const id = uniqueId(slugify(heading.text), used);
        ids.push(id);
        if (heading.text) {
          jumpLinks.push({ id, text: heading.text });
        }
      });
    if (ids.length > 0) {
      headingIdsByText[markdownOf(block)] = ids;
    }

    return { ...block, blockId };
  });

  return {
    summaryBlock,
    bodyBlocks,
    jumpLinks,
    headingTag: `h${sectionDepth}`,
    headingIdsByText,
  };
};
