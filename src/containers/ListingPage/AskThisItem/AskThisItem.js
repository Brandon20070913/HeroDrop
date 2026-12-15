import React, { useRef, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { postAi, aiErrorMessageId, useAiFeatures } from '../../../util/capeswapAi';

import css from './AskThisItem.module.css';

// The public questions on the item page (ListingQuestions), when they are switched on. Only read
// after a question was asked, so never while the server draws the page.
const hasPublicQuestions = () =>
  typeof document !== 'undefined' && !!document.getElementById('questions');

const MAX_QUESTION = 300;
const SUGGESTIONS = [1, 2, 3];

/**
 * "You can also ask the seller in Questions and answers.", linked to the page's public questions.
 */
const OtherWay = () => (
  <FormattedMessage
    id="HeroDrop.ai.ask.otherWay"
    values={{
      link: (
        <a className={css.otherWayLink} href="#questions">
          <FormattedMessage id="HeroDrop.ai.ask.otherWayLink" />
        </a>
      ),
    }}
  />
);

/**
 * One question and its answer.
 */
const AnswerItem = props => {
  const { item } = props;
  return (
    <li className={css.answerItem}>
      <p className={css.question}>
        <span className={css.questionLabel}>
          <FormattedMessage id="HeroDrop.ai.ask.youAsked" />
        </span>{' '}
        {item.question}
      </p>
      <p className={css.answer}>
        {item.answer}
        {/* User friction 23 (Q3): the listing doesn't say, so point to where the shopper can ask
            the seller, if the page has public questions (they can be switched off) */}
        {item.notStated && item.otherWay ? (
          <>
            {' '}
            <OtherWay />
          </>
        ) : null}
      </p>
      <p className={css.answerLabel}>
        <FormattedMessage
          id={item.kind === 'fixed' ? 'HeroDrop.ai.ask.fixedLabel' : 'HeroDrop.ai.ask.aiLabel'}
        />
      </p>
    </li>
  );
};

/**
 * CapeSwap (fix #15 of the "50 fixes" job): "Ask about this item", next to "Request a photo"
 * under the Buy button. It takes the shopper to the question box and puts the cursor in it.
 * The page shows it only where the box itself shows.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules
 * @returns {JSX.Element} the button
 */
export const AskJumpButton = props => {
  const { className } = props;
  const onClick = () => {
    const input =
      typeof document !== 'undefined' ? document.getElementById('ask-this-item-question') : null;
    if (!input) {
      return;
    }
    const reduceMotion =
      !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    input.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    input.focus({ preventScroll: true });
  };
  return (
    <button type="button" className={classNames(css.jumpButton, className)} onClick={onClick}>
      <FormattedMessage id="HeroDrop.ai.ask.jump" />
    </button>
  );
};

/**
 * The box itself, without the on/off check, so the style guide can show it.
 *
 * @param {Object} props
 * @param {Function} props.onAsk (question) => Promise<{ ok, answer, kind, notStated? } | { ok: false, error }>
 * @param {Array?} props.initialAnswers [{ question, answer, kind, notStated?, otherWay? }], newest
 *   first (style guide)
 * @param {string?} props.initialError a failure code (style guide)
 * @param {string?} props.className where the page places the box (its look stays the same)
 */
export const AskThisItemBox = props => {
  const { onAsk, initialAnswers = [], initialError = null, className } = props;
  const intl = useIntl();
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState(initialAnswers);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [asking, setAsking] = useState(null);
  const inputRef = useRef(null);

  const send = async text => {
    const value = `${text || ''}`.replace(/\s+/g, ' ').trim();
    if (value.length < 2 || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setAsking(value);
    const answer = await onAsk(value);
    setBusy(false);
    setAsking(null);
    if (answer && answer.ok) {
      const item = {
        question: value,
        answer: answer.answer,
        kind: answer.kind,
        notStated: !!answer.notStated,
        otherWay: hasPublicQuestions(),
      };
      setAnswers(prev => [item, ...prev]);
      setQuestion('');
    } else {
      setError(answer?.error || 'failed');
    }
  };

  const ready = question.trim().length >= 2 && !busy;

  return (
    <section className={classNames(css.root, className)} aria-labelledby="ask-this-item-title">
      <h2 id="ask-this-item-title" className={css.title}>
        <FormattedMessage id="HeroDrop.ai.ask.title" />
      </h2>
      <p className={css.intro}>
        <FormattedMessage id="HeroDrop.ai.ask.intro" />
      </p>

      <form
        className={css.form}
        onSubmit={e => {
          e.preventDefault();
          send(question);
        }}
      >
        <label htmlFor="ask-this-item-question" className={css.srOnly}>
          <FormattedMessage id="HeroDrop.ai.ask.label" />
        </label>
        <input
          id="ask-this-item-question"
          ref={inputRef}
          className={css.input}
          type="text"
          value={question}
          maxLength={MAX_QUESTION}
          autoComplete="off"
          placeholder={intl.formatMessage({ id: 'HeroDrop.ai.ask.placeholder' })}
          onChange={e => setQuestion(e.target.value)}
        />
        <button type="submit" className={css.askButton} disabled={!ready}>
          <FormattedMessage id="HeroDrop.ai.ask.submit" />
        </button>
      </form>

      <div className={css.suggestions}>
        <span className={css.suggestionsLabel}>
          <FormattedMessage id="HeroDrop.ai.ask.suggestionsLabel" />
        </span>
        {SUGGESTIONS.map(n => {
          const text = intl.formatMessage({ id: `HeroDrop.ai.ask.suggestion${n}` });
          return (
            <button
              key={n}
              type="button"
              className={css.suggestion}
              disabled={busy}
              onClick={() => send(text)}
            >
              {text}
            </button>
          );
        })}
      </div>

      <div aria-live="polite">
        {busy ? (
          <p className={css.working}>
            <span className={css.spinner} aria-hidden="true" />
            <span>
              <FormattedMessage id="HeroDrop.ai.ask.working" values={{ question: asking }} />
            </span>
          </p>
        ) : null}
        {error ? (
          <p className={css.error} role="alert">
            <FormattedMessage id={aiErrorMessageId(error, 'ask')} />
            {/* User friction #23: when the AI can't answer, another way to ask, if the page has
                public questions (they can be switched off) */}
            {hasPublicQuestions() ? (
              <>
                {' '}
                <OtherWay />
              </>
            ) : null}
          </p>
        ) : null}
      </div>

      {answers.length > 0 ? (
        <ul className={css.answers}>
          {answers.map((item, i) => (
            <AnswerItem key={`${answers.length - i}`} item={item} />
          ))}
        </ul>
      ) : null}

      <p className={css.footnote}>
        <FormattedMessage id="HeroDrop.ai.ask.footnote" />
      </p>
    </section>
  );
};

/**
 * CapeSwap AI: "Ask about this item", under the item details. A shopper asks a question and
 * gets a short answer from what the listing says (server/api-util/capeswapAi/ask.js). It is not
 * a message to the seller. Shows only while AI_ASK_ENABLED is on (the server says so).
 *
 * @param {Object} props
 * @param {string} props.listingId the listing's ID
 * @param {boolean} props.show false on the seller's own listing and on one that isn't published
 * @param {string?} props.className where the page places the box
 */
const AskThisItem = props => {
  const { listingId, show, className } = props;
  const features = useAiFeatures();
  if (!show || !features.ask || !listingId) {
    return null;
  }
  return (
    <AskThisItemBox
      key={listingId}
      className={className}
      onAsk={question => postAi('/api/ai/ask', { listingId, question })}
    />
  );
};

export default AskThisItem;
