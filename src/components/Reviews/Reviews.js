import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { propTypes, REVIEW_TYPE_OF_PROVIDER } from '../../util/types';
import { SITE_TIME_ZONE } from '../../util/capeswapSiteTimeZone';
import {
  answerOfRating,
  commentOfReview,
  isReviewAnswersOn,
} from '../../util/capeswapReviewAnswers';

import { Avatar, ReviewRating, UserDisplayName } from '../../components';

import css from './Reviews.module.css';

// Trust rebuild 3-2: a buyer's review of a seller shows "Matched the listing" or "Worse than
// listed" in place of stars, and only a comment the buyer wrote
const AnswerReview = props => {
  const { review, intl } = props;
  const { rating, content, createdAt } = review.attributes;
  const answer = answerOfRating(rating);
  const comment = commentOfReview(content);
  const dateString = intl.formatDate(createdAt, {
    month: 'long',
    year: 'numeric',
    timeZone: SITE_TIME_ZONE,
  });
  return (
    <div className={css.review}>
      <Avatar className={css.avatar} user={review.author} />
      <div>
        {answer ? (
          <span className={answer === 'matched' ? css.answerMatched : css.answerWorse}>
            <span aria-hidden="true" className={css.answerMark}>
              {answer === 'matched' ? '✓' : '✕'}
            </span>
            <FormattedMessage id={`HeroDrop.reviewAnswer.${answer}`} />
          </span>
        ) : null}
        {comment ? <p className={css.reviewContent}>{comment}</p> : null}
        <p className={css.reviewInfo}>
          <UserDisplayName user={review.author} intl={intl} />
          <span className={css.separator}>•</span>
          {dateString}
        </p>
      </div>
    </div>
  );
};

const Review = props => {
  const { review, intl } = props;

  if (isReviewAnswersOn() && review.attributes.type === REVIEW_TYPE_OF_PROVIDER) {
    return <AnswerReview review={review} intl={intl} />;
  }

  const date = review.attributes.createdAt;
  // The same month on the server and in the browser (src/util/capeswapSiteTimeZone.js)
  const dateString = intl.formatDate(date, {
    month: 'long',
    year: 'numeric',
    timeZone: SITE_TIME_ZONE,
  });

  return (
    <div className={css.review}>
      <Avatar className={css.avatar} user={review.author} />
      <div>
        <ReviewRating
          rating={review.attributes.rating}
          className={css.mobileReviewRating}
          reviewStarClassName={css.reviewRatingStar}
        />
        <p className={css.reviewContent}>{review.attributes.content}</p>
        <p className={css.reviewInfo}>
          <UserDisplayName user={review.author} intl={intl} />
          <span className={css.separator}>•</span>
          {dateString}
          <span className={css.desktopSeparator}>•</span>
          <span className={css.desktopReviewRatingWrapper}>
            <ReviewRating
              rating={review.attributes.rating}
              className={css.desktopReviewRating}
              reviewStarClassName={css.reviewRatingStar}
            />
          </span>
        </p>
      </div>
    </div>
  );
};

/**
 * A component that renders a list of reviews.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {Array<propTypes.review>} props.reviews - The reviews to render
 * @returns {JSX.Element}
 */
const Reviews = props => {
  const intl = useIntl();
  const { className, rootClassName, reviews = [] } = props;
  const classes = classNames(rootClassName || css.root, className);

  return reviews.length ? (
    <ul className={classes}>
      {reviews.map(r => {
        return (
          <li key={`Review_${r.id.uuid}`} className={css.reviewItem}>
            <Review review={r} intl={intl} />
          </li>
        );
      })}
    </ul>
  ) : null;
};

export default Reviews;
