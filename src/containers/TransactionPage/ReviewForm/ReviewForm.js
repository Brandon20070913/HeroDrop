import React from 'react';
import { Field, Form as FinalForm } from 'react-final-form';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { isTransactionsTransitionAlreadyReviewed } from '../../../util/errors';
import { propTypes } from '../../../util/types';
import { required } from '../../../util/validators';

import {
  isReviewAnswersOn,
  reviewCommentMaxLength,
  REVIEW_ANSWERS,
} from '../../../util/capeswapReviewAnswers';

import { FieldReviewRating, Form, PrimaryButton, FieldTextInput } from '../../../components';

import css from './ReviewForm.module.css';

/**
 * Trust rebuild 3-2: a buyer reviewing a seller picks "Matched the listing" or "Worse than
 * listed", and may add a one-line comment. TransactionPage turns the answer into the stars and
 * text Sharetribe saves (src/util/capeswapReviewAnswers.js).
 */
const AnswerFields = props => {
  const { formId, intl } = props;
  const idOf = name => (formId ? `${formId}.${name}` : name);
  return (
    <>
      <fieldset className={css.answerGroup}>
        <legend className={css.answerTitle}>
          <FormattedMessage id="HeroDrop.reviewAnswer.question" />
        </legend>
        <div className={css.answerRow}>
          {REVIEW_ANSWERS.map(answer => (
            <Field key={answer} name="reviewAnswer" type="radio" value={answer}>
              {({ input }) => (
                <label
                  htmlFor={idOf(`reviewAnswer.${answer}`)}
                  className={classNames(css.answer, css[`answer_${answer}`], {
                    [css.answerChosen]: input.checked,
                  })}
                >
                  <input
                    {...input}
                    id={idOf(`reviewAnswer.${answer}`)}
                    className={css.answerInput}
                  />
                  <span aria-hidden="true" className={css.answerMark}>
                    {answer === 'matched' ? '✓' : '✕'}
                  </span>
                  <span>
                    <FormattedMessage id={`HeroDrop.reviewAnswer.${answer}`} />
                  </span>
                </label>
              )}
            </Field>
          ))}
        </div>
      </fieldset>
      <FieldTextInput
        className={css.reviewContent}
        type="text"
        id={idOf('reviewComment')}
        name="reviewComment"
        label={intl.formatMessage({ id: 'HeroDrop.reviewAnswer.commentLabel' })}
        placeholder={intl.formatMessage({ id: 'HeroDrop.reviewAnswer.commentPlaceholder' })}
        maxLength={reviewCommentMaxLength()}
      />
    </>
  );
};

const validateAnswer = values =>
  REVIEW_ANSWERS.includes(values?.reviewAnswer) ? {} : { reviewAnswer: 'required' };

/**
 * Review form
 *
 * @component
 * @param {Object} props - The props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that extends the default class for the root element
 * @param {string} props.formId - The form id
 * @param {Function} props.onSubmit - The on submit function
 * @param {boolean} props.reviewSent - Whether the review is sent
 * @param {propTypes.error} props.sendReviewError - The send review error
 * @param {boolean} props.sendReviewInProgress - Whether the send review is in progress
 * @param {boolean} [props.withAnswers] - A buyer reviewing a seller: the two answers (3-2)
 * @returns {JSX.Element} The ReviewForm component
 */
const ReviewForm = props => {
  const withAnswers = !!props.withAnswers && isReviewAnswersOn();
  return (
    <FinalForm
      {...props}
      {...(withAnswers ? { validate: validateAnswer } : {})}
      render={fieldRenderProps => {
        const {
          className,
          rootClassName,
          disabled,
          handleSubmit,
          formId,
          invalid,
          reviewSent,
          sendReviewError,
          sendReviewInProgress,
        } = fieldRenderProps;
        const intl = useIntl();
        const reviewRating = intl.formatMessage({ id: 'ReviewForm.reviewRatingLabel' });
        const reviewRatingRequiredMessage = intl.formatMessage({
          id: 'ReviewForm.reviewRatingRequired',
        });

        const reviewContent = intl.formatMessage({ id: 'ReviewForm.reviewContentLabel' });
        const reviewContentPlaceholderMessage = intl.formatMessage({
          id: 'ReviewForm.reviewContentPlaceholder',
        });
        const reviewContentRequiredMessage = intl.formatMessage({
          id: 'ReviewForm.reviewContentRequired',
        });

        const errorMessage = isTransactionsTransitionAlreadyReviewed(sendReviewError) ? (
          <p className={css.error}>
            <FormattedMessage id="ReviewForm.reviewSubmitAlreadySent" />
          </p>
        ) : (
          <p className={css.error}>
            <FormattedMessage id="ReviewForm.reviewSubmitFailed" />
          </p>
        );
        const errorArea = sendReviewError ? errorMessage : <p className={css.errorPlaceholder} />;

        const reviewSubmitMessage = intl.formatMessage({
          id: 'ReviewForm.reviewSubmit',
        });

        const classes = classNames(rootClassName || css.root, className);
        const submitInProgress = sendReviewInProgress;
        const submitDisabled = invalid || disabled || submitInProgress;

        return (
          <Form className={classes} onSubmit={handleSubmit}>
            {withAnswers ? (
              <AnswerFields formId={formId} intl={intl} />
            ) : (
              <>
                <FieldReviewRating
                  className={css.reviewRating}
                  id={formId ? `${formId}.starRating` : 'starRating'}
                  name="reviewRating"
                  label={reviewRating}
                  validate={required(reviewRatingRequiredMessage)}
                />

                <FieldTextInput
                  className={css.reviewContent}
                  type="textarea"
                  id={formId ? `${formId}.reviewContent` : 'reviewContent'}
                  name="reviewContent"
                  label={reviewContent}
                  placeholder={reviewContentPlaceholderMessage}
                  validate={required(reviewContentRequiredMessage)}
                />
              </>
            )}

            {errorArea}
            <PrimaryButton
              className={css.submitButton}
              type="submit"
              inProgress={submitInProgress}
              disabled={submitDisabled}
              ready={reviewSent}
            >
              {reviewSubmitMessage}
            </PrimaryButton>
          </Form>
        );
      }}
    />
  );
};

export default ReviewForm;
