import React from 'react';

import { FormattedMessage } from '../../../../util/reactIntl';
import { isStillAiValue } from '../../../../util/capeswapAi';

import css from './AiSuggestionMark.module.css';

/**
 * CapeSwap AI: the small "AI suggestion · High confidence" mark after a field's label.
 * It shows only while the field still holds what the AI suggested.
 *
 * @param {Object} props
 * @param {'high'|'medium'|'low'} props.confidence
 */
export const AiSuggestionMark = ({ confidence }) => (
  <span className={css.mark}>
    <span className={css.chip}>
      <FormattedMessage id="HeroDrop.ai.mark.suggestion" />
    </span>
    <span className={css.level}>
      <FormattedMessage id={`HeroDrop.ai.confidence.${confidence || 'low'}`} />
    </span>
  </span>
);

/**
 * Returns a function that adds the mark to a field's label, if the AI filled that field and
 * the seller hasn't changed it.
 *
 * @param {Object?} notes name => { value, confidence } from buildAiFormValues
 * @param {Object} values the form's current values
 * @returns {Function} (label, name) => label, or label with the mark
 */
export const aiLabel = (notes, values) => (label, name) => {
  const note = notes?.[name];
  if (!isStillAiValue(note, values?.[name])) {
    return label;
  }
  return (
    <>
      {label}
      <AiSuggestionMark confidence={note.confidence} />
    </>
  );
};

export default AiSuggestionMark;
