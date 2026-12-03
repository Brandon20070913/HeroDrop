import React from 'react';
import { FormattedMessage } from '../../util/reactIntl';
import { Heading, H2, Reviews } from '../../components';

import css from './ListingPage.module.css';

const SectionReviews = props => {
  // HeroDrop: rootClassName and headingClassName let the item page give the section its own look.
  // hideWhenEmpty leaves the whole section out while there is no review to show,
  // so the page does not end with a lone "Reviews (0)" title.
  const { reviews, fetchReviewsError, rootClassName, headingClassName, hideWhenEmpty } = props;

  if (hideWhenEmpty && reviews.length === 0 && !fetchReviewsError) {
    return null;
  }

  return (
    <section className={rootClassName || css.sectionReviews}>
      <Heading as="h2" rootClassName={headingClassName || css.sectionHeadingWithExtraMargin}>
        <FormattedMessage id="ListingPage.reviewsTitle" values={{ count: reviews.length }} />
      </Heading>
      {fetchReviewsError ? (
        <H2 className={css.errorText}>
          <FormattedMessage id="ListingPage.reviewsError" />
        </H2>
      ) : null}
      <Reviews reviews={reviews} />
    </section>
  );
};

export default SectionReviews;
