import { createElement, Fragment } from 'react';
// cjs module
import { default as unified } from 'unified';
import remarkParse from 'remark-parse';
import remark2rehype from 'remark-rehype';
// If you need to support HTML tags, remember to sanitize the output
// https://github.com/remarkjs/remark-rehype#example-supporting-html-in-markdown-properly
import rehypeSanitize from 'rehype-sanitize';
import rehypeReact from 'rehype-react';
// HeroDrop: the table add-on of the text reader (cjs modules)
import gfmTableSyntax from 'micromark-extension-gfm-table';
import gfmTableFromMarkdown from 'mdast-util-gfm-table/from-markdown';

/**
 * HeroDrop: lets a text typed in Console hold a table. A table is written as rows with a "|"
 * bar between the cells, and a row of dashes under the first row:
 *
 *   | Item | Buyer pays |
 *   | --- | --- |
 *   | $100 | $115 |
 *
 * Only tables are added. Nothing else about how a text is read changes.
 */
function remarkTables() {
  const data = this.data();
  const add = (field, value) => {
    if (data[field]) {
      data[field].push(value);
    } else {
      data[field] = [value];
    }
  };
  add('micromarkExtensions', gfmTableSyntax);
  add('fromMarkdownExtensions', gfmTableFromMarkdown);
}

/**
 * HeroDrop: gives the headings of one size their anchors (the "id" a link can jump to), in
 * the order they come in the text. It runs after the text has been cleaned, and the anchors
 * are made by the site, never typed by a visitor.
 *
 * @param {Object} options
 * @param {string} options.tagName the heading's element, for example 'h2'
 * @param {Array<string>} options.ids one anchor per heading, in order
 */
const rehypeHeadingIds = ({ tagName, ids }) => tree => {
  let index = 0;
  const visit = node => {
    if (node.type === 'element' && node.tagName === tagName && index < ids.length) {
      node.properties = { ...(node.properties || {}), id: ids[index] };
      index += 1;
    }
    (node.children || []).forEach(visit);
  };
  visit(tree);
};

const hasHeadingIds = headingIds =>
  typeof headingIds?.tagName === 'string' &&
  Array.isArray(headingIds?.ids) &&
  headingIds.ids.length > 0;

const processor = (components = {}, options = {}) => {
  const { headingIds } = options;
  const cleaned = unified()
    .use(remarkParse)
    .use(remarkTables)
    .use(remark2rehype)
    .use(rehypeSanitize);
  const withAnchors = hasHeadingIds(headingIds)
    ? cleaned.use(rehypeHeadingIds, headingIds)
    : cleaned;

  return withAnchors.use(rehypeReact, {
    createElement,
    Fragment,
    components,
  });
};

/**
 * @param {string} markdownText the text as typed in Console
 * @param {Object} components the site's own parts for links, lists, headings and so on
 * @param {Object?} options
 * @param {Object?} options.headingIds HeroDrop: { tagName, ids } gives headings their anchors
 */
const renderMarkdown = (markdownText, components, options) => {
  return processor(components, options).processSync(markdownText).result;
};

// The words of a heading, without its marks (bold, links and so on)
const plainText = node =>
  typeof node?.value === 'string'
    ? node.value
    : typeof node?.alt === 'string'
    ? node.alt
    : (node?.children || []).map(plainText).join('');

/**
 * HeroDrop: the headings of a text, in the order they come. The policy pages build their
 * "On this page" list from them.
 *
 * @param {string} markdownText the text as typed in Console
 * @returns {Array<{ depth: number, text: string }>} depth 1 for "#", 2 for "##" and so on
 */
export const getMarkdownHeadings = markdownText => {
  if (typeof markdownText !== 'string' || markdownText.trim() === '') {
    return [];
  }
  const tree = unified()
    .use(remarkParse)
    .use(remarkTables)
    .parse(markdownText);

  const headings = [];
  const visit = node => {
    if (node.type === 'heading') {
      headings.push({ depth: node.depth, text: plainText(node).trim() });
      return;
    }
    (node.children || []).forEach(visit);
  };
  visit(tree);
  return headings;
};

export default renderMarkdown;
