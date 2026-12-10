import React, { useState } from 'react';
import { Link } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { postJson, oneTapErrorId } from '../../util/capeswapOneTap';
import { useAiFeatures } from '../../util/capeswapAi';
import {
  OneTapCard,
  PillButton,
  AiLabel,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import configCapeSwapTrust from '../../config/configCapeSwapTrust';

import css from './AskCapeSwap.module.css';

export const ASK_ANCHOR = 'ask';
const MAX_QUESTION = 300;

/**
 * An email to support with the question filled in.
 */
export const supportMailto = (email, question, subject) =>
  `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    question || ''
  )}`;

/**
 * "I'm not sure. Contact support@capeswap.com", with a button that opens an email.
 */
const NotSure = ({ email, question, intl, messageId = 'HeroDrop.askCapeSwap.notSure' }) => (
  <div className={css.notSure}>
    <p className={css.answer}>
      <FormattedMessage id={messageId} values={{ email }} />
    </p>
    <a
      className={css.emailButton}
      href={supportMailto(
        email,
        question,
        intl.formatMessage({ id: 'HeroDrop.askCapeSwap.emailSubject' })
      )}
    >
      <FormattedMessage id="HeroDrop.askCapeSwap.emailButton" />
    </a>
  </div>
);

/**
 * CapeSwap Ask CapeSwap (AI feature 16) on the Customer Service page: a visitor's question
 * about fees, memberships, shipping, refunds, claims, the Trusted Seller badge or the buyer
 * rules, answered in under 100 words from CapeSwap's own pages, with the page each answer
 * comes from. When it isn't sure, it says so and offers an email to support with the question
 * filled in. It can't see or change any account.
 *
 * The place is always on the page (so the footer's Help link can jump to it); the card shows
 * while the switch AI_HELP_ASSISTANT_ENABLED is on.
 *
 * @component
 * @param {Object} props
 * @param {string} props.email the support address
 */
const AskCapeSwap = ({ email }) => {
  const intl = useIntl();
  const features = useAiFeatures();
  const [question, setQuestion] = useState('');
  const [state, setState] = useState({ status: 'idle' });

  const ask = e => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3 || state.status === 'working') {
      return;
    }
    setState({ status: 'working', question: q });
    postJson('/api/ai/help', { question: q }).then(data => {
      if (data && data.ok) {
        setState({ status: 'done', question: q, result: data });
      } else {
        setState({ status: 'error', question: q, error: data?.error });
      }
    });
  };

  return (
    <div id={ASK_ANCHOR} className={css.place}>
      {features.helpAssistant ? (
        <OneTapCard
          tone="cream"
          title={<FormattedMessage id="HeroDrop.askCapeSwap.title" />}
          titleAs="h2"
          intro={
            // Trust rebuild 3-1 (decision 8): seller badges in place of the Trusted Seller badge
            <FormattedMessage
              id={
                configCapeSwapTrust.switches?.retireTrustedSeller === true
                  ? 'HeroDrop.askCapeSwap.introBadges'
                  : 'HeroDrop.askCapeSwap.intro'
              }
            />
          }
          className={css.card}
        >
          <form className={css.form} onSubmit={ask}>
            <label htmlFor="ask-question" className={oneTap.fieldLabel}>
              <FormattedMessage id="HeroDrop.askCapeSwap.label" />
            </label>
            <div className={css.row}>
              <input
                id="ask-question"
                type="text"
                className={oneTap.textInput}
                value={question}
                maxLength={MAX_QUESTION}
                placeholder={intl.formatMessage({ id: 'HeroDrop.askCapeSwap.placeholder' })}
                onChange={e => setQuestion(e.target.value)}
                autoComplete="off"
              />
              <PillButton
                type="submit"
                disabled={state.status === 'working'}
                className={css.askButton}
              >
                <FormattedMessage id="HeroDrop.askCapeSwap.button" />
              </PillButton>
            </div>
          </form>

          <div aria-live="polite">
            {state.status === 'working' ? (
              <StatusLine>
                <FormattedMessage id="HeroDrop.askCapeSwap.working" />
              </StatusLine>
            ) : null}

            {state.status === 'done' && state.result.sure ? (
              <div className={css.result}>
                <p className={css.answerLabel}>
                  <AiLabel>
                    <FormattedMessage id="HeroDrop.askCapeSwap.aiLabel" />
                  </AiLabel>
                </p>
                <p className={css.answer}>{state.result.answer}</p>
                <p className={css.sources}>
                  <FormattedMessage id="HeroDrop.askCapeSwap.from" />{' '}
                  {(state.result.sources || []).map((s, i) => (
                    <React.Fragment key={s.id}>
                      {i > 0 ? ', ' : null}
                      {s.path ? (
                        <Link to={s.path} className={css.sourceLink}>
                          {s.page === s.title ? s.page : `${s.page}: ${s.title}`}
                        </Link>
                      ) : (
                        <span>{s.page}</span>
                      )}
                    </React.Fragment>
                  ))}
                </p>
                <NotSure
                  email={email}
                  question={state.question}
                  intl={intl}
                  messageId="HeroDrop.askCapeSwap.stillStuck"
                />
              </div>
            ) : null}

            {state.status === 'done' && !state.result.sure ? (
              <NotSure email={email} question={state.question} intl={intl} />
            ) : null}

            {state.status === 'error' ? (
              <>
                {['limit-day', 'limit-minute'].includes(state.error) ? (
                  <StatusLine error>
                    <FormattedMessage id={oneTapErrorId(state.error)} />
                  </StatusLine>
                ) : null}
                <NotSure email={email} question={state.question} intl={intl} />
              </>
            ) : null}
          </div>
        </OneTapCard>
      ) : null}
    </div>
  );
};

export default AskCapeSwap;
