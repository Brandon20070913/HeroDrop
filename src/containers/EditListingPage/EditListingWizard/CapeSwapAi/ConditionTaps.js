import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import { shrinkPhoto } from '../../../../util/capeswapAi';
import {
  BOX,
  CONTENTS,
  FLAWS,
  conditionFromAnswers,
  plainConditionLine,
} from '../../../../util/capeswapCondition';
import {
  OneTapCard,
  PillButton,
  Actions,
  AiLabel,
  StatusLine,
  ChoicePills,
  styles,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';

const MAX_PHOTOS = 3;

/**
 * CapeSwap feature 5, Condition in 3 taps: box, contents and flaws, an optional note and
 * close-ups. The AI writes a condition line that names every flaw; the seller can change it.
 * Using it sets the condition field to match and saves the answers.
 *
 * When the AI is off or fails, a plain line is written from the answers.
 *
 * @param {Object} props
 * @param {Object} props.saved what the listing already has (publicData)
 * @param {Function} props.getTitle () => the title in the form now
 * @param {Function} props.getCondition () => the condition in the form now
 * @param {Object?} props.conditionField the condition listing field (config), if there is one
 * @param {Function} props.onApply ({ condition, line, answers }) => void
 */
const ConditionTaps = props => {
  const { saved = {}, getTitle, getCondition, conditionField, onApply } = props;
  const intl = useIntl();
  const [answers, setAnswers] = useState({
    box: BOX.includes(saved.box) ? saved.box : null,
    contents: CONTENTS.includes(saved.contents) ? saved.contents : null,
    flaws: FLAWS.includes(saved.flaws) ? saved.flaws : null,
  });
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState([]);
  const [state, setState] = useState({ status: 'idle' }); // idle | working | ready | used
  const [line, setLine] = useState(saved.conditionNote || '');

  const complete = answers.box && answers.contents && answers.flaws;
  const choose = key => value => {
    setAnswers(prev => ({ ...prev, [key]: value }));
    if (state.status === 'used') {
      setState({ status: 'idle' });
    }
  };
  const options = (key, values) =>
    values.map(value => ({
      value,
      label: intl.formatMessage({ id: `HeroDrop.condition.${key}.${value}` }),
    }));

  const pickPhotos = e => {
    const files = Array.from(e.target.files || []).slice(0, MAX_PHOTOS);
    Promise.all(files.map(f => shrinkPhoto(f, 1024).catch(() => null))).then(list =>
      setPhotos(list.filter(Boolean))
    );
  };

  const write = () => {
    setState({ status: 'working' });
    postJson('/api/ai/condition', { answers, note, photos, title: getTitle() }).then(data => {
      if (data && data.ok) {
        setLine(data.line);
        setState({ status: 'ready', fromAi: true });
      } else {
        // The plain line from the answers, so the seller can carry on
        setLine(plainConditionLine(answers, note, intl));
        setState({ status: 'ready', fromAi: false, error: data?.error });
      }
    });
  };

  const use = () => {
    const condition = conditionFromAnswers(
      answers,
      getCondition(),
      conditionField?.enumOptions || []
    );
    onApply({ condition, line: line.trim(), answers });
    setState(prev => ({ ...prev, status: 'used' }));
  };

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.condition.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.condition.intro' })}
    >
      <ChoicePills
        legend={intl.formatMessage({ id: 'HeroDrop.condition.boxQuestion' })}
        options={options('box', BOX)}
        value={answers.box}
        onChange={choose('box')}
      />
      <ChoicePills
        legend={intl.formatMessage({ id: 'HeroDrop.condition.contentsQuestion' })}
        options={options('contents', CONTENTS)}
        value={answers.contents}
        onChange={choose('contents')}
      />
      <ChoicePills
        legend={intl.formatMessage({ id: 'HeroDrop.condition.flawsQuestion' })}
        options={options('flaws', FLAWS)}
        value={answers.flaws}
        onChange={choose('flaws')}
      />

      <label className={styles.fieldLabel} htmlFor="capeswapConditionNote">
        <FormattedMessage id="HeroDrop.condition.noteLabel" />
      </label>
      <textarea
        id="capeswapConditionNote"
        className={styles.textInput}
        rows={2}
        maxLength={300}
        value={note}
        placeholder={intl.formatMessage({ id: 'HeroDrop.condition.notePlaceholder' })}
        onChange={e => setNote(e.target.value)}
      />

      <label className={styles.fieldLabel} htmlFor="capeswapConditionPhotos">
        <FormattedMessage id="HeroDrop.condition.photosLabel" />
      </label>
      <input
        id="capeswapConditionPhotos"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={pickPhotos}
      />
      {photos.length > 0 ? (
        <StatusLine>
          <FormattedMessage
            id="HeroDrop.condition.photosChosen"
            values={{ count: photos.length }}
          />
        </StatusLine>
      ) : null}

      <Actions>
        <PillButton
          type="button"
          onClick={write}
          disabled={!complete || state.status === 'working'}
        >
          <FormattedMessage
            id={
              state.status === 'working'
                ? 'HeroDrop.condition.working'
                : 'HeroDrop.condition.button'
            }
          />
        </PillButton>
      </Actions>

      {state.status === 'ready' || state.status === 'used' ? (
        <>
          {state.fromAi ? (
            <p className={styles.compareReason}>
              <AiLabel>
                <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
              </AiLabel>{' '}
              <FormattedMessage id="HeroDrop.condition.check" />
            </p>
          ) : state.error ? (
            <StatusLine error>
              <FormattedMessage id={oneTapErrorId(state.error)} />{' '}
              <FormattedMessage id="HeroDrop.condition.plainUsed" />
            </StatusLine>
          ) : null}
          <label className={styles.fieldLabel} htmlFor="capeswapConditionLine">
            <FormattedMessage id="HeroDrop.condition.lineLabel" />
          </label>
          <textarea
            id="capeswapConditionLine"
            className={styles.textInput}
            rows={3}
            maxLength={300}
            value={line}
            onChange={e => {
              setLine(e.target.value);
              if (state.status === 'used') {
                setState(prev => ({ ...prev, status: 'ready' }));
              }
            }}
          />
          <Actions>
            {state.status === 'used' ? (
              <span className={styles.done}>
                <FormattedMessage id="HeroDrop.condition.used" />
              </span>
            ) : (
              <PillButton type="button" variant="secondary" onClick={use} disabled={!line.trim()}>
                <FormattedMessage id="HeroDrop.condition.use" />
              </PillButton>
            )}
          </Actions>
        </>
      ) : null}
    </OneTapCard>
  );
};

export default ConditionTaps;
