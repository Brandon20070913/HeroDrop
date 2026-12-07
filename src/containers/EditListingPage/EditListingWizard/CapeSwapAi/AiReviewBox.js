import React from 'react';

import { FormattedMessage } from '../../../../util/reactIntl';

import css from './AiReviewBox.module.css';

export const REVIEW_ITEMS = ['condition', 'flaws', 'price'];

/**
 * Has the seller ticked every box?
 */
export const isReviewDone = checks => REVIEW_ITEMS.every(item => checks?.[item] === true);

/**
 * Does this listing still need the seller's check of what the AI filled in?
 */
export const needsAiReview = listing => {
  const meta = listing?.attributes?.privateData?.capeswapAi;
  const isDraft = listing?.attributes?.state === 'draft';
  return isDraft && meta?.needsReview === true;
};

/**
 * CapeSwap AI: on the last step of the sell form, for a draft the AI helped fill in.
 * The seller ticks that they checked the condition, the flaws and the price; "Publish" stays
 * off until all three are ticked.
 *
 * @param {Object} props
 * @param {Object} props.meta the listing's privateData.capeswapAi
 * @param {Object} props.checks { condition, flaws, price }
 * @param {Function} props.onChange (item, checked) => void
 */
const AiReviewBox = props => {
  const { meta = {}, checks = {}, onChange } = props;
  const introId =
    meta.source === 'ebay' ? 'HeroDrop.ai.review.introEbay' : 'HeroDrop.ai.review.introSnap';

  return (
    <section className={css.root} aria-labelledby="capeswap-ai-review-title">
      <h2 className={css.title} id="capeswap-ai-review-title">
        <FormattedMessage id="HeroDrop.ai.review.title" />
      </h2>
      <p className={css.intro}>
        <FormattedMessage id={introId} />
      </p>
      <ul className={css.items}>
        {REVIEW_ITEMS.map(item => {
          const id = `capeswap-ai-review-${item}`;
          return (
            <li className={css.item} key={item}>
              <input
                id={id}
                className={css.input}
                type="checkbox"
                checked={checks[item] === true}
                onChange={e => onChange(item, e.target.checked)}
              />
              <label htmlFor={id} className={css.label}>
                <span className={css.box} aria-hidden="true">
                  <svg width="12" height="10" viewBox="0 0 12 10" focusable="false">
                    <path
                      d="M1.5 5.2 4.4 8 10.5 1.8"
                      fill="none"
                      stroke="#fff"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className={css.text}>
                  <FormattedMessage id={`HeroDrop.ai.review.${item}`} />
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {!isReviewDone(checks) ? (
        <p className={css.hint}>
          <FormattedMessage id="HeroDrop.ai.review.hint" />
        </p>
      ) : null}
    </section>
  );
};

export default AiReviewBox;
