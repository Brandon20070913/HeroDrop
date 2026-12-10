import React, { useState } from 'react';
import { Field, useForm, useFormState } from 'react-final-form';

import configFeatures22 from '../../../../config/configFeatures22';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { useFeature22 } from '../../../../util/capeswapFeatures22';
import { useAiFeatures } from '../../../../util/capeswapAi';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import { isFieldForCategory, isFieldForListingType } from '../../../../util/fieldHelpers';
import {
  KEY_ISSUE,
  OLDER_FIELDS,
  cleanFactTags,
  cleanKeyIssueNote,
  factTagsOf,
  olderFieldsFor,
  withoutFactTagChoices,
} from '../../../../util/capeswapFactTagsCore';
import {
  AiLabel,
  PillButton,
  StatusLine,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapFactTags.module.css';

export const FACT_TAGS_FIELD = 'capeswapFactTags';
export const KEY_ISSUE_NOTE_FIELD = 'capeswapKeyIssueNote';
const TAGS = configFeatures22.factTags;
const NOTE_MAX = configFeatures22.keyIssueNoteMax;

/**
 * The AI's suggestions: each one is a line with its reason and an Add button. Nothing is
 * ticked until the seller taps Add.
 */
const Suggestions = ({ state, ticked, note, onAdd, onUseNote }) => {
  if (state.status === 'error') {
    return (
      <StatusLine error>
        <FormattedMessage
          id={
            state.error === 'need-title' || state.error === 'bad-request'
              ? 'HeroDrop.factTags.form.needTitle'
              : oneTapErrorId(state.error)
          }
        />
      </StatusLine>
    );
  }
  if (state.status !== 'ready') {
    return null;
  }
  if (state.tags.length === 0) {
    return (
      <StatusLine>
        <FormattedMessage id="HeroDrop.factTags.form.noSuggestions" />
      </StatusLine>
    );
  }
  const showNote = !!state.keyIssueNote && ticked.includes(KEY_ISSUE);
  return (
    <div className={css.suggestions}>
      <p className={css.suggestionsTitle}>
        <AiLabel>
          <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
        </AiLabel>{' '}
        <FormattedMessage id="HeroDrop.factTags.form.suggestionsTitle" />
      </p>
      <ul className={css.suggestionList}>
        {state.tags.map(({ tag, reason }) => (
          <li key={tag} className={css.suggestion}>
            <span className={css.suggestionText}>
              <strong>
                <FormattedMessage id={`HeroDrop.factTags.tag.${tag}`} />
              </strong>
              {reason ? <span className={css.reason}>{reason}</span> : null}
            </span>
            {ticked.includes(tag) ? (
              <span className={css.added}>
                <FormattedMessage id="HeroDrop.factTags.form.added" />
              </span>
            ) : (
              <PillButton type="button" variant="secondary" onClick={() => onAdd(tag)}>
                <FormattedMessage id="HeroDrop.factTags.form.add" />
              </PillButton>
            )}
          </li>
        ))}
        {showNote ? (
          <li className={css.suggestion}>
            <span className={css.suggestionText}>
              <strong>
                <FormattedMessage id="HeroDrop.factTags.form.suggestedNote" />
              </strong>
              <span className={css.reason}>{state.keyIssueNote}</span>
            </span>
            {note === state.keyIssueNote ? (
              <span className={css.added}>
                <FormattedMessage id="HeroDrop.factTags.form.added" />
              </span>
            ) : (
              <PillButton type="button" variant="secondary" onClick={onUseNote}>
                <FormattedMessage id="HeroDrop.factTags.form.useNote" />
              </PillButton>
            )}
          </li>
        ) : null}
      </ul>
    </div>
  );
};

/**
 * CapeSwap Collector fact tags (22 features, 21) in the first step of the listing form: five
 * facts to tick (Key issue, Retired, Exclusive, Chase, Variant cover) and, for a key issue, a
 * short note such as "1st appearance of Venom".
 *
 * When the AI is on, "Suggest tags" reads the title, the description and the photos and
 * lists the tags it thinks fit, each with its reason. The seller taps Add on the ones that
 * are true. The AI never ticks anything itself.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {string?} props.listingId the listing's id once it is saved (for its photos)
 * @returns {JSX.Element|null}
 */
export const FactTagsFields = props => {
  const { formId, listingId } = props;
  const intl = useIntl();
  const isOn = useFeature22('factTags');
  const aiOn = !!useAiFeatures().factTags;
  const form = useForm();
  const { values } = useFormState({ subscription: { values: true } });
  const [state, setState] = useState({ status: 'idle' });
  if (!isOn) {
    return null;
  }

  const ticked = cleanFactTags(values[FACT_TAGS_FIELD], TAGS);
  const note = typeof values[KEY_ISSUE_NOTE_FIELD] === 'string' ? values[KEY_ISSUE_NOTE_FIELD] : '';
  const isKeyIssue = ticked.includes(KEY_ISSUE);
  const hintId = `${formId}factTagsHint`;
  const noteId = `${formId}keyIssueNote`;
  const countId = `${noteId}Count`;

  const suggest = () => {
    const title = `${values.title || ''}`.trim();
    if (title.length < 3) {
      setState({ status: 'error', error: 'need-title' });
      return;
    }
    setState({ status: 'working' });
    postJson('/api/ai/fact-tags', {
      listingId: listingId || undefined,
      title,
      description: typeof values.description === 'string' ? values.description : '',
    }).then(data => {
      if (data && data.ok) {
        setState({
          status: 'ready',
          tags: (Array.isArray(data.tags) ? data.tags : []).filter(t => TAGS.includes(t?.tag)),
          keyIssueNote: cleanKeyIssueNote(data.keyIssueNote, NOTE_MAX),
        });
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  return (
    <fieldset className={css.group} aria-describedby={hintId}>
      <legend className={css.groupTitle}>
        <FormattedMessage id="HeroDrop.factTags.form.legend" />
      </legend>
      <p id={hintId} className={css.hint}>
        <FormattedMessage id="HeroDrop.factTags.form.hint" />
      </p>
      <div className={css.choices}>
        {TAGS.map(tag => (
          <label key={tag} className={css.choice}>
            <Field
              id={`${formId}factTags.${tag}`}
              name={FACT_TAGS_FIELD}
              component="input"
              type="checkbox"
              value={tag}
            />
            <span>
              <FormattedMessage id={`HeroDrop.factTags.tag.${tag}`} />
            </span>
          </label>
        ))}
      </div>

      {isKeyIssue ? (
        <div className={css.note}>
          <label className={css.noteLabel} htmlFor={noteId}>
            <FormattedMessage id="HeroDrop.factTags.form.noteLabel" />
          </label>
          <Field name={KEY_ISSUE_NOTE_FIELD}>
            {({ input }) => (
              <input
                {...input}
                id={noteId}
                className={css.noteInput}
                type="text"
                maxLength={NOTE_MAX}
                placeholder={intl.formatMessage({ id: 'HeroDrop.factTags.form.notePlaceholder' })}
                aria-describedby={countId}
              />
            )}
          </Field>
          <p id={countId} className={css.count}>
            <FormattedMessage
              id="HeroDrop.factTags.form.noteCount"
              values={{ count: Array.from(note).length, max: NOTE_MAX }}
            />
          </p>
        </div>
      ) : null}

      {aiOn ? (
        <div className={css.ai}>
          <PillButton type="button" onClick={suggest} disabled={state.status === 'working'}>
            <FormattedMessage
              id={
                state.status === 'working'
                  ? 'HeroDrop.factTags.form.suggesting'
                  : 'HeroDrop.factTags.form.suggest'
              }
            />
          </PillButton>
          <p className={css.hint}>
            <FormattedMessage id="HeroDrop.factTags.form.suggestHint" />
          </p>
          <div role="status" aria-live="polite">
            <Suggestions
              state={state}
              ticked={ticked}
              note={note}
              onAdd={tag => form.change(FACT_TAGS_FIELD, cleanFactTags([...ticked, tag], TAGS))}
              onUseNote={() => form.change(KEY_ISSUE_NOTE_FIELD, state.keyIssueNote)}
            />
          </div>
        </div>
      ) : null}
    </fieldset>
  );
};

/**
 * The form's starting values, from the listing.
 */
export const factTagsInitialValues = publicData => ({
  [FACT_TAGS_FIELD]: factTagsOf(publicData, TAGS),
  [KEY_ISSUE_NOTE_FIELD]: cleanKeyIssueNote(publicData?.keyIssueNote, NOTE_MAX),
});

/**
 * The Console fields the form shows while the tags are on: the choices the tags ask now are
 * left out of the older fields ("Comic features", "Edition type", "Retired").
 */
export const fieldsForFactTagsForm = (listingFields, isOn) =>
  isOn ? withoutFactTagChoices(listingFields) : listingFields;

/**
 * What the first step saves for the tags: the tags, the note (only with Key issue), and the
 * older Console fields kept in step where this listing's category has them.
 *
 * @param {Object} values the form values
 * @param {boolean} isOn
 * @param {Object} options
 * @param {Array<Object>} options.listingFields every Console listing field (not the form's cut)
 * @param {string} options.listingType
 * @param {Object} options.categories { categoryLevel1: 'comics', ... }
 * @param {Object} options.fieldValues what the form saves for the Console fields
 * @returns {Object} public data keys
 */
export const factTagsUpdate = (values, isOn, options = {}) => {
  if (!isOn) {
    return {};
  }
  const { listingFields = [], listingType, categories = {}, fieldValues = {} } = options;
  const tags = cleanFactTags(values?.[FACT_TAGS_FIELD], TAGS);
  const note = tags.includes(KEY_ISSUE)
    ? cleanKeyIssueNote(values?.[KEY_ISSUE_NOTE_FIELD], NOTE_MAX)
    : '';
  const categoryIds = Object.values(categories);
  const olderKeys = [...new Set(Object.values(OLDER_FIELDS).map(source => source.field))];
  const inConsole = olderKeys.filter(key => listingFields.some(f => f?.key === key));
  const applies = inConsole.filter(key => {
    const field = listingFields.find(f => f?.key === key);
    return isFieldForListingType(listingType, field) && isFieldForCategory(categoryIds, field);
  });
  // An older field this category doesn't have is emptied, as the form does for every field
  const emptied = inConsole
    .filter(key => !applies.includes(key))
    .reduce((all, key) => ({ ...all, [key]: null }), {});
  return {
    factTags: tags,
    keyIssueNote: note || null,
    ...emptied,
    ...olderFieldsFor(tags, fieldValues, applies),
  };
};
