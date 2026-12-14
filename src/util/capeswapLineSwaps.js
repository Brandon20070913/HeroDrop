/**
 * CapeSwap: swaps whole lines of a help answer for others, for example while a launch basics
 * build changes a rule (Build 5's payout after delivery). An answer is a list of lines; a line
 * that is itself a list shows as bullet points.
 *
 * (This file ends with "module.exports" on purpose: the server reads it too.)
 */

const swapLine = (line, swaps) =>
  swaps && typeof line === 'string' && Object.prototype.hasOwnProperty.call(swaps, line)
    ? swaps[line]
    : line;

/**
 * @param {string|Array<string|Array<string>>} answer
 * @param {Object?} swaps { 'old line': 'new line' }
 * @returns {string|Array<string|Array<string>>} the same shape
 */
const swapLines = (answer, swaps) => {
  if (!swaps || Object.keys(swaps).length === 0) {
    return answer;
  }
  if (!Array.isArray(answer)) {
    return swapLine(answer, swaps);
  }
  return answer.map(line =>
    Array.isArray(line) ? line.map(item => swapLine(item, swaps)) : swapLine(line, swaps)
  );
};

/**
 * The Customer Service topics with their answers' lines swapped.
 *
 * @param {Array<Object>} topics { questions: [{ answer }] }
 * @param {Object?} swaps
 * @returns {Array<Object>}
 */
const withSwappedAnswers = (topics, swaps) =>
  !swaps || Object.keys(swaps).length === 0
    ? topics
    : (topics || []).map(topic => ({
        ...topic,
        questions: (topic.questions || []).map(q => ({ ...q, answer: swapLines(q.answer, swaps) })),
      }));

module.exports = { swapLines, withSwappedAnswers };
