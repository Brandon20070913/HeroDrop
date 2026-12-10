/**
 * CapeSwap trust rebuild (3-2): buyers review a seller with one of two answers, "Matched the
 * listing" or "Worse than listed", and an optional one-line comment.
 *
 * Sharetribe saves every review with 1 to 5 stars and a text, both required. So:
 * - "Matched the listing" is saved as 5 stars, "Worse than listed" as 1 (configCapeSwapTrust.js,
 *   reviewAnswers). Nothing in the order process changes.
 * - Without a comment, the answer's own English words are saved as the text, and shown as no
 *   comment.
 * - Older star reviews read as "Matched" from 4 stars, else "Worse" (sellerNumbers.positiveMinRating),
 *   the same line the server uses for "% positive".
 */
import configCapeSwapTrust from '../config/configCapeSwapTrust';
import { gradedLabelOf } from './capeswapGrades';
import { getListingFieldLabel, LISTING_FIELD_CONDITION } from './heroDropListing';

export const REVIEW_ANSWER_MATCHED = 'matched';
export const REVIEW_ANSWER_WORSE = 'worse';
export const REVIEW_ANSWERS = [REVIEW_ANSWER_MATCHED, REVIEW_ANSWER_WORSE];

const answersConfig = () => configCapeSwapTrust.reviewAnswers || {};

export const isReviewAnswersOn = () => configCapeSwapTrust.switches?.reviewAnswers === true;

export const reviewCommentMaxLength = () => configCapeSwapTrust.reviewCommentMaxLength || 140;

/**
 * A comment on one line, without extra spaces, cut to the longest allowed.
 *
 * @param {string?} comment
 * @returns {string}
 */
export const cleanComment = comment =>
  `${comment || ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, reviewCommentMaxLength());

/**
 * What is sent to Sharetribe for an answer and an optional comment.
 *
 * @param {string} answer 'matched' or 'worse'
 * @param {string?} comment
 * @returns {{ reviewRating: number, reviewContent: string }|null} null for an unknown answer
 */
export const reviewParamsFromAnswer = (answer, comment) => {
  const chosen = REVIEW_ANSWERS.includes(answer) ? answersConfig()[answer] : null;
  if (!chosen) {
    return null;
  }
  const text = cleanComment(comment);
  return { reviewRating: chosen.rating, reviewContent: text || chosen.text };
};

/**
 * The answer a saved review stands for, from its stars.
 *
 * @param {number?} rating 1 to 5
 * @returns {string|null} 'matched', 'worse', or null when there are no stars to read
 */
export const answerOfRating = rating => {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return null;
  }
  const min = configCapeSwapTrust.sellerNumbers?.positiveMinRating || 4;
  return rating >= min ? REVIEW_ANSWER_MATCHED : REVIEW_ANSWER_WORSE;
};

/**
 * The comment to show: the saved text, unless it is only an answer's own words.
 *
 * @param {string?} content the review's saved text
 * @returns {string|null}
 */
export const commentOfReview = content => {
  const text = `${content || ''}`.trim();
  if (!text) {
    return null;
  }
  const defaults = Object.values(answersConfig()).map(a => a?.text);
  return defaults.includes(text) ? null : text;
};

/**
 * The item's grade as listing cards show it: "CGC 9.8" for a graded item, else its condition
 * ("Near Mint"). Null when the listing has neither (or was deleted).
 *
 * @param {Object?} listing the reviewed listing
 * @param {Array<Object>?} listingFields config.listing.listingFields
 * @param {Object} intl
 * @returns {string|null}
 */
export const reviewGradeOf = (listing, listingFields, intl) => {
  const publicData = listing?.attributes?.publicData;
  if (!publicData) {
    return null;
  }
  return (
    gradedLabelOf(publicData, intl, listingFields) ||
    getListingFieldLabel(listingFields, LISTING_FIELD_CONDITION, publicData)
  );
};
