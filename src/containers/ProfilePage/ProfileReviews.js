import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { REVIEW_TYPE_OF_CUSTOMER, REVIEW_TYPE_OF_PROVIDER } from '../../util/types';
import { userDisplayNameAsString } from '../../util/data';
import { formatSellerName } from '../../util/heroDropListing';
import { sellerRatingOf } from '../../util/capeswapSellerStats';
import { useConfiguration } from '../../context/configurationContext';
import {
  answerOfRating,
  commentOfReview,
  isReviewAnswersOn,
  reviewGradeOf,
} from '../../util/capeswapReviewAnswers';
import { savedSellerTrustOf } from '../../util/capeswapSellerTrust';
import { SITE_TIME_ZONE } from '../../util/capeswapSiteTimeZone';

import css from './ProfileReviews.module.css';

const byNewest = (a, b) =>
  new Date(b.attributes.createdAt).getTime() - new Date(a.attributes.createdAt).getTime();

/**
 * Five stars, the first `rating` of them filled. Read out once as "Rated 4 out of 5".
 */
export const Stars = props => {
  const { rating } = props;
  const intl = useIntl();
  return (
    <span
      className={css.stars}
      role="img"
      aria-label={intl.formatMessage({ id: 'HeroDrop.profile.reviews.starsLabel' }, { rating })}
    >
      {[1, 2, 3, 4, 5].map(star => (
        <span key={star} aria-hidden="true" className={star <= rating ? css.starOn : css.starOff}>
          ★
        </span>
      ))}
    </span>
  );
};

/**
 * Trust rebuild 3-2: "✓ Matched the listing" or "✕ Worse than listed"
 */
export const ReviewAnswer = props => {
  const { rating } = props;
  const answer = answerOfRating(rating);
  if (!answer) {
    return null;
  }
  return (
    <span className={answer === 'matched' ? css.answerMatched : css.answerWorse}>
      <span aria-hidden="true" className={css.answerMark}>
        {answer === 'matched' ? '✓' : '✕'}
      </span>
      <FormattedMessage id={`HeroDrop.reviewAnswer.${answer}`} />
    </span>
  );
};

const Review = props => {
  const { review } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const { rating, content, createdAt } = review.attributes;
  const fallbackName = intl.formatMessage({ id: 'HeroDrop.profile.reviews.formerMember' });
  const reviewer = formatSellerName(userDisplayNameAsString(review.author, fallbackName));
  // The same day on the server and in the browser (src/util/capeswapSiteTimeZone.js)
  const date = intl.formatDate(createdAt, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: SITE_TIME_ZONE,
  });
  const itemTitle = review.listing?.attributes?.title;
  // A buyer's review of a seller shows the answer; a seller's review of a buyer keeps its stars
  const withAnswer = isReviewAnswersOn() && review.attributes.type === REVIEW_TYPE_OF_PROVIDER;
  const comment = withAnswer ? commentOfReview(content) : content;
  const grade = withAnswer
    ? reviewGradeOf(review.listing, config?.listing?.listingFields, intl)
    : null;
  const itemLine =
    itemTitle && grade
      ? intl.formatMessage({ id: 'HeroDrop.reviewAnswer.itemGrade' }, { title: itemTitle, grade })
      : itemTitle;

  return (
    <li className={css.review}>
      {withAnswer ? <ReviewAnswer rating={rating} /> : <Stars rating={rating} />}
      {comment ? <p className={css.comment}>{comment}</p> : null}
      <p className={css.meta}>
        <span className={css.reviewer} translate="no">
          {reviewer}
        </span>
        <span aria-hidden="true"> · </span>
        <time dateTime={new Date(createdAt).toISOString()}>{date}</time>
      </p>
      {itemTitle ? (
        <p className={css.item}>
          {intl.formatMessage({ id: 'HeroDrop.profile.reviews.bought' }, { title: itemLine })}
        </p>
      ) : null}
    </li>
  );
};

/**
 * CapeSwap: the Reviews tab. On top "★ 4.9 · 38 ratings" (or "No ratings yet"), then the
 * reviews buyers left for this seller, newest first: stars, the comment, the reviewer's @name,
 * the date and the item bought. Reviews the user got as a buyer follow in their own list.
 *
 * Reviews are Sharetribe's own: only possible after a completed order, one per side, never
 * editable, never on a cancelled or refunded order (server/api-util/capeswapSellerStats tests).
 *
 * @component
 * @param {Object} props
 * @param {Object} props.user the profile's user
 * @param {Array<Object>} props.reviews the user's public reviews
 * @param {Object?} props.queryReviewsError
 * @returns {JSX.Element}
 */
const ProfileReviews = props => {
  const { user, reviews = [], queryReviewsError } = props;
  const intl = useIntl();
  const asSeller = reviews
    .filter(r => r.attributes.type === REVIEW_TYPE_OF_PROVIDER)
    .sort(byNewest);
  const asBuyer = reviews.filter(r => r.attributes.type === REVIEW_TYPE_OF_CUSTOMER).sort(byNewest);
  const rating = sellerRatingOf(user, reviews);
  // Trust rebuild 3-2: "96% positive · last 20 reviews", as the server job saved it
  const saved = isReviewAnswersOn() ? savedSellerTrustOf(user) : null;
  const positive = saved?.positivePercent != null ? saved : null;

  return (
    <div className={css.root}>
      <div className={css.summary}>
        {isReviewAnswersOn() ? (
          positive ? (
            <>
              <span className={css.average}>
                {intl.formatMessage(
                  { id: 'HeroDrop.profile.reviews.positive' },
                  { percent: positive.positivePercent }
                )}
              </span>
              <span className={css.count}>
                {intl.formatMessage(
                  { id: 'HeroDrop.profile.reviews.positiveOf' },
                  { count: positive.positiveOf }
                )}
              </span>
            </>
          ) : (
            <span className={css.none}>
              {intl.formatMessage({ id: 'HeroDrop.profile.reviews.noReviews' })}
            </span>
          )
        ) : rating ? (
          <>
            <span className={css.average}>
              <span aria-hidden="true">★ </span>
              {rating.average.toFixed(1)}
            </span>
            <span className={css.count}>
              {intl.formatMessage(
                { id: 'HeroDrop.profile.reviews.count' },
                { count: rating.count }
              )}
            </span>
          </>
        ) : (
          <span className={css.none}>
            {intl.formatMessage({ id: 'HeroDrop.profile.reviews.none' })}
          </span>
        )}
      </div>

      {queryReviewsError ? (
        <p className={css.error}>
          {intl.formatMessage({ id: 'ProfilePage.loadingReviewsFailed' })}
        </p>
      ) : null}

      {asSeller.length > 0 ? (
        <ul className={css.list}>
          {asSeller.map(r => (
            <Review key={r.id.uuid} review={r} />
          ))}
        </ul>
      ) : null}

      {asBuyer.length > 0 ? (
        <section className={css.buyerSection}>
          <h3 className={css.subheading}>
            {intl.formatMessage(
              { id: 'HeroDrop.profile.reviews.asBuyer' },
              { count: asBuyer.length }
            )}
          </h3>
          <ul className={css.list}>
            {asBuyer.map(r => (
              <Review key={r.id.uuid} review={r} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
};

export default ProfileReviews;
