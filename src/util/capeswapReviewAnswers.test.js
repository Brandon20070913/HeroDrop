/**
 * Trust rebuild 3-2: "Matched the listing" is saved as 5 stars, "Worse than listed" as 1, and
 * the comment (or the answer's own words) as the review text.
 */
import {
  answerOfRating,
  cleanComment,
  commentOfReview,
  reviewParamsFromAnswer,
} from './capeswapReviewAnswers';

describe('Review answers', () => {
  it('saves Matched as 5 stars and Worse as 1, with the comment', () => {
    expect(reviewParamsFromAnswer('matched', 'Packed well')).toEqual({
      reviewRating: 5,
      reviewContent: 'Packed well',
    });
    expect(reviewParamsFromAnswer('worse', 'Spine tick not shown')).toEqual({
      reviewRating: 1,
      reviewContent: 'Spine tick not shown',
    });
  });

  it("saves the answer's own words when there is no comment (Sharetribe needs a text)", () => {
    expect(reviewParamsFromAnswer('matched', '   ')).toEqual({
      reviewRating: 5,
      reviewContent: 'Matched the listing',
    });
    expect(reviewParamsFromAnswer('worse')).toEqual({
      reviewRating: 1,
      reviewContent: 'Worse than listed',
    });
  });

  it('turns down any other answer', () => {
    expect(reviewParamsFromAnswer('5')).toBeNull();
    expect(reviewParamsFromAnswer(undefined, 'hi')).toBeNull();
  });

  it('keeps the comment to one line and 140 characters', () => {
    expect(cleanComment('Great\n\ncopy   ')).toBe('Great copy');
    expect(cleanComment('x'.repeat(300))).toHaveLength(140);
  });

  it('reads stars as an answer: 4 or 5 is Matched, 1 to 3 is Worse', () => {
    expect([5, 4, 3, 2, 1].map(answerOfRating)).toEqual([
      'matched',
      'matched',
      'worse',
      'worse',
      'worse',
    ]);
    expect(answerOfRating(null)).toBeNull();
    expect(answerOfRating(7)).toBeNull();
  });

  it("shows a comment, but not an answer's own words", () => {
    expect(commentOfReview('Matched the listing')).toBeNull();
    expect(commentOfReview(' Worse than listed ')).toBeNull();
    expect(commentOfReview('Matched the listing, and fast')).toBe('Matched the listing, and fast');
    expect(commentOfReview('')).toBeNull();
  });
});
