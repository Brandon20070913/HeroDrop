import React, { useState } from 'react';
import classNames from 'classnames';

import configCapeSwapTrust from '../../../../config/configCapeSwapTrust';
import { FormattedMessage } from '../../../../util/reactIntl';
import { LISTING_STATE_DRAFT } from '../../../../util/types';
import { useAiFeatures } from '../../../../util/capeswapAi';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import {
  BOX,
  CONTENTS,
  FLAWS,
  categoryHasBox,
  plainConditionLine,
} from '../../../../util/capeswapCondition';
import { needsFlawsNote } from '../../../../util/capeswapGradesCore';
import {
  availableGrades,
  conditionFieldOf,
  conditionStepMissing,
  gradeDefinition,
  gradeName,
  isGradeCardsOn,
} from '../../../../util/capeswapGrades';

import { Button, H3, ListingLink } from '../../../../components';
import GradingGuideLink from '../../../../components/CapeSwapTrust/GradingGuideLink';
import {
  AiLabel,
  PillButton,
  StatusLine,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapTrustSell.module.css';

const { fields: FIELDS, flawsNoteMaxLength, oldGradedCondition } = configCapeSwapTrust;

const pick = (value, allowed) => (allowed.includes(value) ? value : '');

// Ids of the step's controls, for labels and error messages
const IDS = {
  grade: 'capeswapConditionGrade',
  box: 'capeswapConditionBox',
  contents: 'capeswapConditionContents',
  flaws: 'capeswapConditionFlaws',
  note: 'capeswapConditionNote',
};
const errorIdOf = key => `${IDS[key]}Error`;

/**
 * One of Box, Contents and Flaws: a labelled list with "Choose…" first.
 */
const AnswerSelect = props => {
  const { id, label, value, values, wordsOf, onChange, invalid, errorId, intl } = props;
  return (
    <div>
      <label className={css.fieldLabel} htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className={classNames(css.select, { [css.inputInvalid]: invalid })}
        value={value}
        onChange={e => onChange(e.target.value)}
        aria-invalid={invalid ? 'true' : undefined}
        aria-describedby={invalid ? errorId : undefined}
      >
        <option value="">{intl.formatMessage({ id: 'HeroDrop.sellForm.choose' })}</option>
        {values.map(v => (
          <option key={v} value={v}>
            {intl.formatMessage({ id: wordsOf(v) })}
          </option>
        ))}
      </select>
    </div>
  );
};

/**
 * Grade cards (4-2): the five grades, best first, each with its one-line definition. Radio
 * buttons underneath, so the arrow keys move between them.
 */
const GradeCards = props => {
  const { grades, value, onChange, invalid, errorId, intl } = props;
  const labelId = `${IDS.grade}Label`;
  return (
    <>
      <p id={labelId} className={css.fieldLabel}>
        <FormattedMessage id="HeroDrop.sellForm.condition.gradeLabel" />
      </p>
      <div
        className={css.gradeCards}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-invalid={invalid ? 'true' : undefined}
        aria-describedby={invalid ? errorId : undefined}
      >
        {grades.map((g, i) => {
          const checked = value === g;
          return (
            <label key={g} className={classNames(css.gradeCard, { [css.gradeCardOn]: checked })}>
              <input
                // The first card takes the step's id, so a missing grade can be focused
                id={i === 0 ? IDS.grade : `${IDS.grade}-${g}`}
                className={css.gradeRadio}
                type="radio"
                name="capeswapConditionGrade"
                value={g}
                checked={checked}
                onChange={() => onChange(g)}
              />
              <span className={css.gradeText}>
                <span className={css.gradeName}>{gradeName(intl, g)}</span>
                <span className={css.gradeDefinition}>{gradeDefinition(intl, g)}</span>
              </span>
            </label>
          );
        })}
      </div>
    </>
  );
};

/**
 * CapeSwap trust rebuild (4-1): the Condition step of the sell form, after Details.
 *
 * "1. Condition": the grade, one of the five Console has. "2. Box, contents and flaws": the
 * three answers and the seller's own words about each flaw. Saved in the listing's public data
 * (condition, box, contents, flaws, conditionNote). The seller can't go on without a grade and
 * a Flaws answer.
 *
 * Grade cards (4-2, switch gradeCards): the grades are cards with their definitions instead of
 * a list, and a Flaws answer other than "No flaws" needs the description before the seller can
 * go on (so a listing can't be published with a flaw and no description).
 *
 * "Write my condition line" (the AI's Condition in 3 taps, while it is on) turns the answers
 * and the seller's words into a line for buyers, marked as the AI's, for the seller to check.
 * A grade Snap and list guessed from the photos shows as a hint only: the seller picks.
 *
 * @component
 * @param {Object} props panel props from EditListingWizardTab, with listingFields
 * @returns {JSX.Element}
 */
const EditListingConditionPanel = props => {
  const {
    className,
    listing,
    listingFields,
    disabled,
    ready,
    onSubmit,
    submitButtonText,
    panelUpdated,
    updateInProgress,
    errors = {},
    updatePageTitle: UpdatePageTitle,
    intl,
  } = props;

  const publicData = listing?.attributes?.publicData || {};
  const aiMeta = listing?.attributes?.privateData?.capeswapAi || {};
  const grades = availableGrades(conditionFieldOf(listingFields));
  const aiFeatures = useAiFeatures();
  const gradeCards = isGradeCardsOn();

  const [answers, setAnswers] = useState(() => ({
    condition: pick(publicData[FIELDS.condition], grades),
    box: pick(publicData[FIELDS.box], BOX),
    contents: pick(publicData[FIELDS.contents], CONTENTS),
    flaws: pick(publicData[FIELDS.flaws], FLAWS),
    conditionNote:
      typeof publicData[FIELDS.flawsNote] === 'string' ? publicData[FIELDS.flawsNote] : '',
  }));
  const [showErrors, setShowErrors] = useState(false);
  const [ai, setAi] = useState({ status: 'idle' }); // idle | working | done

  const missing = conditionStepMissing(answers, listingFields);
  const hasError = key => showErrors && missing.includes(key);
  const set = key => value => setAnswers(current => ({ ...current, [key]: value }));

  // Grade cards (4-2): a flaw needs a description
  const noteRequired = gradeCards && FLAWS.includes(answers.flaws) && needsFlawsNote(answers.flaws);

  // An older listing that was "Graded" picks one of the five now
  const wasOldGraded = publicData[FIELDS.condition] === oldGradedCondition;
  // Snap and list's guess from the photos, until the seller has picked
  const guess = grades.includes(aiMeta.conditionGuess) ? aiMeta.conditionGuess : null;
  const showGuess = !!guess && !answers.condition && !publicData[FIELDS.condition];

  // An item without a box (comics): no Box question. A box answer saved earlier is kept as it
  // is, but it isn't shown and the condition line doesn't use it.
  const asksBox = categoryHasBox(publicData);
  const canWriteLine = !!((answers.box || !asksBox) && answers.contents && answers.flaws);
  const writeLine = () => {
    const threeAnswers = {
      ...(asksBox ? { box: answers.box } : {}),
      contents: answers.contents,
      flaws: answers.flaws,
    };
    setAi({ status: 'working' });
    postJson('/api/ai/condition', {
      answers: threeAnswers,
      note: answers.conditionNote,
      photos: [],
      title: listing?.attributes?.title || '',
    }).then(data => {
      if (data && data.ok && typeof data.line === 'string') {
        setAnswers(current => ({ ...current, conditionNote: data.line }));
        setAi({ status: 'done', fromAi: true });
      } else {
        // The plain line from the answers, so the seller can carry on
        setAnswers(current => ({
          ...current,
          conditionNote: plainConditionLine(threeAnswers, current.conditionNote, intl),
        }));
        setAi({ status: 'done', fromAi: false, error: data?.error });
      }
    });
  };

  const handleSubmit = e => {
    e.preventDefault();
    if (missing.length > 0) {
      setShowErrors(true);
      const first = document.getElementById(IDS[missing[0]]);
      if (first && first.focus) {
        first.focus();
      }
      return;
    }
    const note = answers.conditionNote.trim();
    onSubmit({
      publicData: {
        [FIELDS.condition]: answers.condition || null,
        [FIELDS.box]: answers.box || null,
        [FIELDS.contents]: answers.contents || null,
        [FIELDS.flaws]: answers.flaws || null,
        [FIELDS.flawsNote]: note || null,
      },
    });
  };

  const isPublished = listing?.id && listing?.attributes?.state !== LISTING_STATE_DRAFT;
  const heading = isPublished ? (
    <FormattedMessage
      id="HeroDrop.sellForm.condition.editTitle"
      values={{ listingTitle: <ListingLink listing={listing} /> }}
    />
  ) : (
    <FormattedMessage id="HeroDrop.sellForm.condition.title" />
  );
  const { updateListingError, publishListingError, showListingsError } = errors || {};

  return (
    <main className={classNames(css.stepPanel, className)}>
      <UpdatePageTitle
        panelHeading={intl.formatMessage({ id: 'HeroDrop.sellForm.condition.title' })}
      />
      <H3 as="h1">{heading}</H3>

      <form className={css.panelForm} onSubmit={handleSubmit} noValidate>
        <fieldset className={css.section}>
          <legend className={css.sectionTitle}>
            <FormattedMessage id="HeroDrop.sellForm.condition.gradeTitle" />
          </legend>
          {wasOldGraded ? (
            <p className={css.notice}>
              <FormattedMessage id="HeroDrop.sellForm.condition.oldGraded" />
            </p>
          ) : null}
          {showGuess ? (
            <p className={css.notice}>
              <AiLabel>
                <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
              </AiLabel>{' '}
              <FormattedMessage
                id="HeroDrop.sellForm.condition.aiGuess"
                values={{ grade: gradeName(intl, guess) }}
              />
            </p>
          ) : null}
          <p className={css.ruleLine}>
            <span>
              <FormattedMessage id="HeroDrop.sellForm.condition.pickLower" />
            </span>
            <GradingGuideLink
              className={css.guideLink}
              categoryId={publicData.categoryLevel1}
              newTab
            />
          </p>
          {gradeCards ? (
            <GradeCards
              grades={grades}
              value={answers.condition}
              onChange={set('condition')}
              invalid={hasError('grade')}
              errorId={errorIdOf('grade')}
              intl={intl}
            />
          ) : (
            <>
              <label className={css.fieldLabel} htmlFor={IDS.grade}>
                <FormattedMessage id="HeroDrop.sellForm.condition.gradeLabel" />
              </label>
              <select
                id={IDS.grade}
                className={classNames(css.select, { [css.inputInvalid]: hasError('grade') })}
                value={answers.condition}
                onChange={e => set('condition')(e.target.value)}
                aria-invalid={hasError('grade') ? 'true' : undefined}
                aria-describedby={hasError('grade') ? errorIdOf('grade') : undefined}
              >
                <option value="">{intl.formatMessage({ id: 'HeroDrop.sellForm.choose' })}</option>
                {grades.map(g => (
                  <option key={g} value={g}>
                    {gradeName(intl, g)}
                  </option>
                ))}
              </select>
            </>
          )}
          {hasError('grade') ? (
            <p id={errorIdOf('grade')} className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.sellForm.condition.gradeRequired" />
            </p>
          ) : null}
        </fieldset>

        <fieldset className={css.section}>
          <legend className={css.sectionTitle}>
            <FormattedMessage
              id={
                asksBox
                  ? 'HeroDrop.sellForm.condition.boxTitle'
                  : 'HeroDrop.sellForm.condition.noBoxTitle'
              }
            />
          </legend>
          <div className={css.threeSelects}>
            {asksBox ? (
              <AnswerSelect
                id={IDS.box}
                label={intl.formatMessage({ id: 'HeroDrop.sellForm.condition.boxLabel' })}
                value={answers.box}
                values={BOX}
                wordsOf={v => `HeroDrop.condition.box.${v}`}
                onChange={set('box')}
                intl={intl}
              />
            ) : null}
            <AnswerSelect
              id={IDS.contents}
              label={intl.formatMessage({ id: 'HeroDrop.sellForm.condition.contentsLabel' })}
              value={answers.contents}
              values={CONTENTS}
              wordsOf={v => `HeroDrop.condition.contents.${v}`}
              onChange={set('contents')}
              intl={intl}
            />
            <AnswerSelect
              id={IDS.flaws}
              label={intl.formatMessage({ id: 'HeroDrop.sellForm.condition.flawsLabel' })}
              value={answers.flaws}
              values={FLAWS}
              wordsOf={v => `HeroDrop.condition.flaws.${v}`}
              onChange={set('flaws')}
              invalid={hasError('flaws')}
              errorId={errorIdOf('flaws')}
              intl={intl}
            />
          </div>
          {hasError('flaws') ? (
            <p id={errorIdOf('flaws')} className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.sellForm.condition.flawsRequired" />
            </p>
          ) : null}

          <label className={css.fieldLabel} htmlFor={IDS.note}>
            <FormattedMessage
              id={
                noteRequired
                  ? 'HeroDrop.sellForm.condition.noteLabelRequired'
                  : 'HeroDrop.sellForm.condition.noteLabel'
              }
            />
          </label>
          <p className={css.hint} id={`${IDS.note}Hint`}>
            <FormattedMessage id="HeroDrop.sellForm.condition.noteHint" />
          </p>
          <textarea
            id={IDS.note}
            className={classNames(css.textInput, { [css.inputInvalid]: hasError('note') })}
            rows={3}
            maxLength={flawsNoteMaxLength}
            value={answers.conditionNote}
            placeholder={intl.formatMessage({ id: 'HeroDrop.sellForm.condition.notePlaceholder' })}
            onChange={e => set('conditionNote')(e.target.value)}
            required={noteRequired}
            aria-invalid={hasError('note') ? 'true' : undefined}
            aria-describedby={
              hasError('note') ? `${IDS.note}Hint ${errorIdOf('note')}` : `${IDS.note}Hint`
            }
          />
          <p className={css.counter} aria-hidden="true">
            {answers.conditionNote.length}/{flawsNoteMaxLength}
          </p>
          {hasError('note') ? (
            <p id={errorIdOf('note')} className={css.error} role="alert">
              <FormattedMessage
                id="HeroDrop.sellForm.condition.noteRequired"
                values={{
                  flaws: intl.formatMessage({ id: `HeroDrop.condition.flaws.${answers.flaws}` }),
                }}
              />
            </p>
          ) : null}

          {aiFeatures.condition ? (
            <>
              <div className={css.aiRow}>
                <PillButton
                  type="button"
                  variant="secondary"
                  onClick={writeLine}
                  disabled={!canWriteLine || ai.status === 'working'}
                >
                  <FormattedMessage
                    id={
                      ai.status === 'working'
                        ? 'HeroDrop.condition.working'
                        : 'HeroDrop.condition.button'
                    }
                  />
                </PillButton>
                {!canWriteLine ? (
                  <span className={css.aiNote}>
                    <FormattedMessage
                      id={
                        asksBox
                          ? 'HeroDrop.sellForm.condition.aiNeedsAnswers'
                          : 'HeroDrop.sellForm.condition.aiNeedsAnswersNoBox'
                      }
                    />
                  </span>
                ) : null}
              </div>
              {ai.status === 'done' && ai.fromAi ? (
                <p className={css.aiNote} role="status">
                  <AiLabel>
                    <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
                  </AiLabel>{' '}
                  <FormattedMessage id="HeroDrop.condition.check" />
                </p>
              ) : ai.status === 'done' && ai.error ? (
                <StatusLine error>
                  <FormattedMessage id={oneTapErrorId(ai.error)} />{' '}
                  <FormattedMessage id="HeroDrop.condition.plainUsed" />
                </StatusLine>
              ) : null}
            </>
          ) : null}
        </fieldset>

        {updateListingError ? (
          <p className={css.error} role="alert">
            <FormattedMessage id="HeroDrop.firsts.wizard.saveFailed" />
          </p>
        ) : null}
        {publishListingError || showListingsError ? (
          <p className={css.error} role="alert">
            <FormattedMessage id="HeroDrop.firsts.wizard.publishFailed" />
          </p>
        ) : null}

        <Button
          className={css.submitButton}
          type="submit"
          inProgress={updateInProgress}
          disabled={disabled}
          ready={panelUpdated || ready}
        >
          {submitButtonText}
        </Button>
      </form>
    </main>
  );
};

export default EditListingConditionPanel;
