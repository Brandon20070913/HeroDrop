// HeroDrop: helpers for the Customer Service page. The questions and answers themselves are in
// src/config/configHeroDropHelp.js.

// A link inside an answer is written [the words](where), for example [Fees page](fees).
const LINK_PATTERN = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/**
 * Split one line of an answer into plain text and links.
 *
 * @param {string} text e.g. "Read the [Fees page](fees) for more."
 * @returns {Array<{ text: string, target?: string }>} e.g.
 *   [{ text: 'Read the ' }, { text: 'Fees page', target: 'fees' }, { text: ' for more.' }]
 */
export const splitLinks = text => {
  const parts = [];
  if (typeof text !== 'string') {
    return parts;
  }
  let last = 0;
  text.replace(LINK_PATTERN, (match, words, target, offset) => {
    if (offset > last) {
      parts.push({ text: text.slice(last, offset) });
    }
    parts.push({ text: words, target });
    last = offset + match.length;
    return match;
  });
  if (last < text.length) {
    parts.push({ text: text.slice(last) });
  }
  return parts;
};

/**
 * Every link target used in an answer, e.g. ['fees', '#reset-password'].
 *
 * @param {Array<string|Array<string>>} answer the answer's lines (a list is an array of lines)
 * @returns {Array<string>}
 */
export const linkTargetsOf = answer =>
  [answer]
    .flat(2)
    .flatMap(line => splitLinks(line))
    .filter(part => part.target)
    .map(part => part.target);

// The words of a text, for the search: small letters, no link marks, no apostrophes and no
// punctuation, so "hasn't" finds "hasnt" and the other way round.
const wordsOf = text =>
  `${text || ''}`
    .replace(LINK_PATTERN, '$1')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9$%]+/g, ' ')
    .trim();

// A typed word matches when the text has it. "refunds" also finds "refund".
const hasWord = (text, word) =>
  text.includes(word) ||
  (word.length > 3 && word.endsWith('s') && text.includes(word.slice(0, -1)));

/**
 * The questions that match what the visitor typed. Every typed word must be in the question,
 * its answer or its topic's name. Questions with the words in the question itself come first.
 *
 * @param {string} query what the visitor typed
 * @param {Array<Object>} topics the topics from configHeroDropHelp.js
 * @param {Object?} topicNames topic id => the topic's name on the page
 * @returns {Array<{ id: string, question: string, topicId: string }>} in the order to show
 */
export const searchQuestions = (query, topics, topicNames = {}) => {
  const words = wordsOf(query)
    .split(' ')
    .filter(Boolean);
  if (words.length === 0 || !Array.isArray(topics)) {
    return [];
  }

  const found = [];
  topics.forEach(topic => {
    (topic.questions || []).forEach(q => {
      const questionText = wordsOf(q.question);
      const allText = `${questionText} ${wordsOf([q.answer].flat(2).join(' '))} ${wordsOf(
        topicNames[topic.id]
      )}`;
      if (words.every(word => hasWord(allText, word))) {
        const score = words.filter(word => hasWord(questionText, word)).length;
        found.push({ id: q.id, question: q.question, topicId: topic.id, score });
      }
    });
  });

  // A stable sort: the same score keeps the page's own order
  return found
    .map((item, index) => ({ ...item, index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ id, question, topicId }) => ({ id, question, topicId }));
};

/**
 * All question ids, for checking an address like /customer-service#reset-password.
 *
 * @param {Array<Object>} topics the topics from configHeroDropHelp.js
 * @returns {Set<string>}
 */
export const questionIdsOf = topics =>
  new Set((topics || []).flatMap(topic => (topic.questions || []).map(q => q.id)));

/**
 * The address part a topic has on the page, e.g. "topic-buying".
 *
 * @param {string} topicId
 * @returns {string}
 */
export const topicAnchor = topicId => `topic-${topicId}`;
