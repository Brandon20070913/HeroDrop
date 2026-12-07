import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import {
  OneTapCard,
  PillButton,
  Actions,
  AiLabel,
  StatusLine,
  ChoicePills,
  styles,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';

/**
 * The words a choice shows: "Action figures · Marvel".
 */
export const choiceText = choice =>
  [choice.categoryLabel, choice.universeLabel].filter(Boolean).join(' · ');

/**
 * CapeSwap feature 3, Smart category picker: once the title is typed, the AI suggests the
 * category and universe. When it is sure there is one suggestion; when not, its top 3 to pick
 * from. Nothing changes until the seller taps Use this.
 *
 * @param {Object} props
 * @param {Function} props.getTitle () => the title in the form now
 * @param {Function} props.onApply ({ categoryPath, universe }) => void
 */
const CategoryPicker = props => {
  const { getTitle, onApply } = props;
  const intl = useIntl();
  const [state, setState] = useState({ status: 'idle' });
  const [chosen, setChosen] = useState(0);
  const [used, setUsed] = useState(false);

  const suggest = () => {
    const title = `${getTitle() || ''}`.trim();
    setUsed(false);
    if (title.length < 3) {
      setState({ status: 'error', error: 'need-title' });
      return;
    }
    setState({ status: 'working' });
    postJson('/api/ai/category', { title }).then(data => {
      if (data && data.ok) {
        setChosen(0);
        setState({ status: 'ready', sure: !!data.sure, choices: data.choices || [] });
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  const use = () => {
    const choice = state.choices[chosen];
    if (choice) {
      onApply({ categoryPath: choice.categoryPath, universe: choice.universe });
      setUsed(true);
    }
  };

  const choices = state.status === 'ready' ? state.choices : [];

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.categoryPicker.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.categoryPicker.intro' })}
    >
      <Actions>
        <PillButton type="button" onClick={suggest} disabled={state.status === 'working'}>
          <FormattedMessage
            id={
              state.status === 'working'
                ? 'HeroDrop.categoryPicker.working'
                : 'HeroDrop.categoryPicker.button'
            }
          />
        </PillButton>
      </Actions>

      {state.status === 'error' ? (
        <StatusLine error>
          <FormattedMessage
            id={
              state.error === 'need-title' || state.error === 'bad-request'
                ? 'HeroDrop.categoryPicker.needTitle'
                : oneTapErrorId(state.error)
            }
          />
        </StatusLine>
      ) : null}

      {state.status === 'ready' && choices.length === 0 ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.categoryPicker.none" />
        </StatusLine>
      ) : null}

      {choices.length > 0 ? (
        <>
          {state.sure ? (
            <p className={styles.compareReason}>
              <AiLabel>
                <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
              </AiLabel>{' '}
              <FormattedMessage
                id="HeroDrop.categoryPicker.sure"
                values={{ choice: <strong>{choiceText(choices[0])}</strong> }}
              />
            </p>
          ) : (
            <ChoicePills
              name="capeswapCategoryChoice"
              legend={intl.formatMessage({ id: 'HeroDrop.categoryPicker.unsure' })}
              options={choices.map((c, i) => ({ value: i, label: choiceText(c) }))}
              value={chosen}
              onChange={i => {
                setChosen(i);
                setUsed(false);
              }}
            />
          )}
          <Actions>
            {used ? (
              <span className={styles.done}>
                <FormattedMessage id="HeroDrop.categoryPicker.used" />
              </span>
            ) : (
              <PillButton type="button" variant="secondary" onClick={use}>
                <FormattedMessage id="HeroDrop.categoryPicker.use" />
              </PillButton>
            )}
          </Actions>
        </>
      ) : null}
    </OneTapCard>
  );
};

export default CategoryPicker;
