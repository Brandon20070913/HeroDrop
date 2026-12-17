/**
 * CapeSwap: Customer Service questions that show only while a buying switch is on (the first
 * is "How does Price Check work?", Build 5, PRICE_CHECK). They are listed apart from the
 * topics in src/config/configHeroDropHelp.js, so the page, its search and Ask CapeSwap never
 * explain a part of the site that is switched off.
 *
 * (This file ends with "module.exports" on purpose: the server reads it too.)
 */

/**
 * The topics, each with the switch questions that are on added at its end.
 *
 * @param {Array<Object>} topics { id, questions: [...] }
 * @param {Array<Object>?} switchQuestions [{ topic, buying, question: { id, question, answer } }]
 * @param {Function} isOn (buying: string) => boolean
 * @returns {Array<Object>} the same list when nothing is added
 */
const withSwitchQuestions = (topics, switchQuestions, isOn) => {
  const shown = (switchQuestions || []).filter(
    entry => entry && entry.question && typeof isOn === 'function' && isOn(entry.buying) === true
  );
  if (shown.length === 0) {
    return topics;
  }
  return (topics || []).map(topic => {
    const more = shown.filter(entry => entry.topic === topic.id).map(entry => entry.question);
    return more.length > 0 ? { ...topic, questions: [...(topic.questions || []), ...more] } : topic;
  });
};

module.exports = { withSwitchQuestions };
