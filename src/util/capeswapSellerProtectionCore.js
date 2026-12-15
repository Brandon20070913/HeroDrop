/**
 * CapeSwap launch basics, Build 4: the Seller Protection page and the "Lost or broken in
 * shipping" part of the Shipping rules page, drawn the same way as the pages written in Console
 * (one "article" section, like the Shipping rules page). The website and the server (for the
 * help assistant) both use this file, so it has no imports.
 *
 * The words come in as "wording": config/configSellerProtectionWording.js.
 */

const PLACEHOLDER_MARK = '[PLACEHOLDER';
// In the words, "{orderCompletes}" stands for the sentence that says when an order is complete
// (config/configOrderCompletes.js). The page and the assistant pass the sentence in.
const ORDER_COMPLETES_MARK = '{orderCompletes}';

const fillIn = (text, orderCompletes) =>
  typeof text === 'string'
    ? text.split(ORDER_COMPLETES_MARK).join(typeof orderCompletes === 'string' ? orderCompletes : '')
    : text;

/**
 * Is any text in this wording still a placeholder?
 *
 * @param {Object?} wording
 * @returns {boolean}
 */
const hasPlaceholder = wording => JSON.stringify(wording || {}).includes(PLACEHOLDER_MARK);

const textBlock = (blockId, title, text) => ({
  blockId,
  blockName: blockId,
  blockType: 'defaultBlock',
  media: { fieldType: 'none' },
  title: { fieldType: 'heading3', content: title || '' },
  text: { fieldType: 'markdown', content: text || '' },
  callToAction: { fieldType: 'none' },
  alignment: 'left',
});

/**
 * The Seller Protection page, in the form of a Console page.
 *
 * @param {Object} wording configSellerProtectionWording
 * @param {string?} marketplaceName for the browser tab
 * @param {string?} orderCompletes the sentence that says when an order is complete, in place of
 *   "{orderCompletes}" (config/configOrderCompletes.js)
 * @returns {{ meta: Object, sections: Array }}
 */
const sellerProtectionPageData = (wording, marketplaceName, orderCompletes) => {
  const page = wording?.page || {};
  const title = page.title || '';
  return {
    meta: {
      pageTitle: {
        fieldType: 'metaTitle',
        content: marketplaceName ? `${title} | ${marketplaceName}` : title,
      },
      pageDescription: { fieldType: 'metaDescription', content: page.description || '' },
    },
    sections: [
      {
        sectionId: 'policy',
        sectionName: title,
        sectionType: 'article',
        title: { fieldType: 'heading1', content: title },
        description: { fieldType: 'paragraph', content: page.updated || '' },
        callToAction: { fieldType: 'none' },
        appearance: { fieldType: 'defaultAppearance' },
        blocks: [
          textBlock('short-version', page.shortVersionTitle, fillIn(page.shortVersion, orderCompletes)),
          textBlock('text', '', fillIn(page.text, orderCompletes)),
        ],
      },
    ],
  };
};

const RULE = '\n---\n';

// The markdown with a part added just before its last line rule ("---", above "Questions?
// Contact us"), or null when it has no such rule
const beforeLastRule = (text, markdown) => {
  const ruleAt = typeof text === 'string' ? text.lastIndexOf(RULE) : -1;
  return ruleAt > -1
    ? `${text.slice(0, ruleAt).trimEnd()}\n\n${markdown}\n${text.slice(ruleAt)}`
    : null;
};

/**
 * A Console page with a part ("## title" and its text) added to its article: just before the
 * page's last line rule ("---", above "Questions? Contact us"), or else at its end.
 * The page from Console is not changed; a new copy is returned.
 *
 * @param {Object?} data a page from Console (or one drawn the same way)
 * @param {{ title: string, text: string }?} part
 * @param {string} blockId the new block's ID, when the part goes at the end
 * @returns {Object?} the page with the part added, or the same page when it can't be added
 */
const withArticlePart = (data, part, blockId) => {
  const sections = data?.sections;
  if (!part?.title || !part?.text || !Array.isArray(sections)) {
    return data;
  }
  const at = sections.findIndex(s => s?.sectionType === 'article');
  if (at < 0) {
    return data;
  }
  const section = sections[at];
  const blocks = Array.isArray(section.blocks) ? section.blocks : [];
  const markdown = `## ${part.title}\n\n${part.text}`;
  const last = blocks[blocks.length - 1];
  const lastText =
    last?.text?.fieldType === 'markdown' && typeof last.text.content === 'string'
      ? last.text.content
      : null;
  const added = lastText ? beforeLastRule(lastText, markdown) : null;
  const newBlocks = added
    ? [...blocks.slice(0, -1), { ...last, text: { ...last.text, content: added } }]
    : [...blocks, textBlock(blockId, '', markdown)];
  const newSections = sections.slice();
  newSections[at] = { ...section, blocks: newBlocks };
  return { ...data, sections: newSections };
};

/**
 * The Shipping rules page with "Lost or broken in shipping" added to its article (see
 * withArticlePart).
 *
 * @param {Object?} data the Shipping rules page from Console
 * @param {Object} wording configSellerProtectionWording
 * @returns {Object?} the page with the part added, or the same page when it can't be added
 */
const withLostOrBroken = (data, wording) =>
  withArticlePart(data, wording?.lostOrBroken, 'lost-or-broken');

module.exports = {
  ORDER_COMPLETES_MARK,
  PLACEHOLDER_MARK,
  hasPlaceholder,
  sellerProtectionPageData,
  withArticlePart,
  withLostOrBroken,
};
