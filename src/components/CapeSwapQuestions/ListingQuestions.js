import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import classNames from 'classnames';

import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { isPublicQuestionsOn, partsOf, questionsOf } from '../../util/capeswapQuestionsCore';

import NamedLink from '../NamedLink/NamedLink';
import { BuyerBadgeRow } from '../CapeSwapSellerTrust/BuyerBadges';

import css from './CapeSwapQuestions.module.css';

const rules = () => configCapeSwapTrust.questions || {};

// The reasons the server gives that have words of their own
const KNOWN_REASONS = ['only-contact', 'open', 'full', 'blocked', 'not-open', 'short', 'answered'];

const errorOf = answer => {
  const reason = answer?.reason || answer?.error;
  if (KNOWN_REASONS.includes(reason)) {
    return reason;
  }
  if (answer?.error === 'limit-minute' || answer?.error === 'limit-day') {
    return 'limit';
  }
  if (answer?.error === 'login') {
    return 'login';
  }
  return answer?.error === 'setup-needed' ? 'setup' : 'failed';
};

/**
 * "2h ago", "3 days ago"; past a month, the date
 */
const timeAgo = (intl, iso, now) => {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) {
    return null;
  }
  const minutes = Math.max(0, Math.round((now - then) / 60000));
  const options = { numeric: 'auto', style: 'narrow' };
  if (minutes < 60) {
    return intl.formatRelativeTime(-Math.max(1, minutes), 'minute', options);
  }
  if (minutes < 24 * 60) {
    return intl.formatRelativeTime(-Math.round(minutes / 60), 'hour', options);
  }
  if (minutes < 30 * 24 * 60) {
    return intl.formatRelativeTime(-Math.round(minutes / (24 * 60)), 'day', options);
  }
  return intl.formatDate(then, { month: 'short', day: 'numeric', year: 'numeric' });
};

/**
 * Saved words, with each hidden contact detail drawn as a small label
 */
const QaText = ({ text }) =>
  partsOf(text).map((part, i) =>
    part.hidden ? (
      <span key={i} className={css.hiddenPart}>
        <FormattedMessage id="HeroDrop.questions.hiddenPart" />
      </span>
    ) : (
      <React.Fragment key={i}>{part.text}</React.Fragment>
    )
  );

/**
 * A text box with a send button, for a question or an answer
 */
const TextForm = props => {
  const { id, labelId, placeholderId, submitId, maxLength, onSend, compact = false } = props;
  const intl = useIntl();
  const [text, setText] = useState('');
  const [inProgress, setInProgress] = useState(false);
  const [error, setError] = useState(null);
  const left = maxLength - text.length;
  const canSend = text.trim().length > 0 && !inProgress;

  const onSubmit = e => {
    e.preventDefault();
    if (!canSend) {
      return;
    }
    setInProgress(true);
    setError(null);
    onSend(text).then(result => {
      setInProgress(false);
      if (result?.ok) {
        setText('');
      } else {
        setError(errorOf(result));
      }
    });
  };

  return (
    <form className={classNames(css.form, { [css.formCompact]: compact })} onSubmit={onSubmit}>
      <label htmlFor={id} className={css.label}>
        <FormattedMessage id={labelId} />
      </label>
      <textarea
        id={id}
        className={css.textarea}
        value={text}
        maxLength={maxLength}
        rows={compact ? 2 : 3}
        placeholder={placeholderId ? intl.formatMessage({ id: placeholderId }) : undefined}
        aria-describedby={`${id}-left${error ? ` ${id}-error` : ''}`}
        onChange={e => setText(e.target.value)}
      />
      <div className={css.formRow}>
        <span id={`${id}-left`} className={css.left}>
          <FormattedMessage id="HeroDrop.questions.charactersLeft" values={{ count: left }} />
        </span>
        <button type="submit" className={css.button} disabled={!canSend}>
          <FormattedMessage id={submitId} />
        </button>
      </div>
      {error ? (
        <p id={`${id}-error`} className={css.error} role="alert">
          <FormattedMessage
            id={`HeroDrop.questions.error.${error}`}
            values={{ max: rules().maxOpenPerAsker }}
          />
        </p>
      ) : null}
    </form>
  );
};

// What BuyerBadgeRow reads: only whether each badge is held
const askerAsUser = asker => ({
  id: { uuid: asker.id },
  type: 'user',
  attributes: { profile: { metadata: { buyerBadges: asker.buyerBadges || {} } } },
});

const AskerLine = ({ asker }) => (
  <div className={css.asker}>
    <span>
      {asker?.name ? (
        <FormattedMessage id="HeroDrop.questions.askedBy" values={{ name: asker.name }} />
      ) : (
        <FormattedMessage id="HeroDrop.questions.askedBySomeone" />
      )}
    </span>
    {asker ? <BuyerBadgeRow user={askerAsUser(asker)} compact className={css.askerBadges} /> : null}
  </div>
);

/**
 * CapeSwap trust rebuild (1-6): public questions and answers, under the seller on the listing
 * page.
 *
 * Everyone reads them. A signed-in member asks; only the seller answers (the server checks
 * both). Phone numbers, emails and links are hidden by the server before anything is saved.
 * The seller also sees who asked, with their buyer badges.
 *
 * The list comes with the listing, so the server draws it too. The parts that depend on who is
 * signed in (the forms, the sign-in link, who asked, the times) wait for the browser.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @param {boolean} props.isOwnListing
 * @param {Object?} props.currentUser
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const ListingQuestions = props => {
  const { listing, isOwnListing, currentUser, className } = props;
  const intl = useIntl();
  const location = useLocation();
  const isAuthenticated = useSelector(state => !!state.auth?.isAuthenticated);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  // What the server answered last (newer than the listing on the page)
  const [saved, setSaved] = useState(null);
  const [notice, setNotice] = useState(null);
  const [askers, setAskers] = useState({});

  const isOn = isPublicQuestionsOn();
  const listingId = listing?.id?.uuid;
  const isOwn = mounted && !!isOwnListing;

  useEffect(() => {
    if (!isOn || !isOwn || !listingId) {
      return;
    }
    firstsFetch(`/api/capeswap/questions/askers?listingId=${listingId}`).then(answer => {
      if (answer?.ok && answer.askers && typeof answer.askers === 'object') {
        setAskers(answer.askers);
      }
    });
  }, [isOn, isOwn, listingId]);

  if (!isOn || !listingId) {
    return null;
  }

  const questions = saved || questionsOf(listing.attributes?.metadata);
  const isOpen = listing.attributes?.state === 'published';
  if (!isOpen && questions.length === 0) {
    return null;
  }

  const user = mounted ? currentUser : null;
  const canAsk = mounted && isOpen && !isOwn && !!user?.id;
  const loginToAsk = mounted && isOpen && !isOwn && !isAuthenticated;
  const waiting = questions.filter(q => !q.answer).length;
  const now = mounted ? Date.now() : null;

  const onAsk = question =>
    firstsFetch('/api/capeswap/questions', { listingId, question }).then(answer => {
      if (answer.ok) {
        setSaved(answer.questions || []);
        setNotice(answer.hidden ? 'sentHidden' : 'sent');
      }
      return answer;
    });

  const onAnswer = questionId => text =>
    firstsFetch('/api/capeswap/questions/answer', { listingId, questionId, answer: text }).then(
      answer => {
        if (answer.ok) {
          setSaved(answer.questions || []);
          setNotice(answer.hidden ? 'answeredHidden' : 'answered');
        }
        return answer;
      }
    );

  return (
    <section
      id="questions"
      className={classNames(css.root, className)}
      aria-labelledby="listing-questions-title"
    >
      <h2 id="listing-questions-title" className={css.title}>
        <FormattedMessage id="HeroDrop.questions.title" />
      </h2>
      <p className={css.intro}>
        <FormattedMessage
          id={isOwn ? 'HeroDrop.questions.sellerIntro' : 'HeroDrop.questions.intro'}
        />
      </p>
      {isOwn && waiting > 0 ? (
        <p className={css.waitingCount}>
          <FormattedMessage id="HeroDrop.questions.waitingCount" values={{ count: waiting }} />
        </p>
      ) : null}

      {questions.length === 0 ? (
        <p className={css.empty}>
          <FormattedMessage id="HeroDrop.questions.empty" />
        </p>
      ) : (
        <ul className={css.list}>
          {questions.map(q => {
            const askedAgo = now ? timeAgo(intl, q.askedAt, now) : null;
            const answeredAgo = now && q.answeredAt ? timeAgo(intl, q.answeredAt, now) : null;
            return (
              <li key={q.id} className={css.item}>
                <p className={css.question}>
                  <span className={css.q} aria-hidden="true">
                    <FormattedMessage id="HeroDrop.questions.q" />
                  </span>{' '}
                  <span className={css.visuallyHidden}>
                    <FormattedMessage id="HeroDrop.questions.questionLabel" />{' '}
                  </span>
                  <QaText text={q.question} />
                  {askedAgo ? <span className={css.when}> · {askedAgo}</span> : null}
                </p>
                {isOwn ? <AskerLine asker={askers[q.id]} /> : null}
                {q.answer ? (
                  <div className={css.answer}>
                    <p className={css.answerText}>
                      <span className={css.visuallyHidden}>
                        <FormattedMessage id="HeroDrop.questions.answerLabel" />{' '}
                      </span>
                      <QaText text={q.answer} />
                    </p>
                    <p className={css.by}>
                      {answeredAgo ? (
                        <FormattedMessage
                          id="HeroDrop.questions.answerBy"
                          values={{ time: answeredAgo }}
                        />
                      ) : (
                        <FormattedMessage id="HeroDrop.questions.answerByNoTime" />
                      )}
                    </p>
                  </div>
                ) : isOwn ? (
                  <TextForm
                    compact
                    id={`answer-${q.id}`}
                    labelId="HeroDrop.questions.yourAnswer"
                    submitId="HeroDrop.questions.answerSubmit"
                    maxLength={rules().answerMaxLength || 600}
                    onSend={onAnswer(q.id)}
                  />
                ) : (
                  <p className={css.waiting}>
                    <FormattedMessage id="HeroDrop.questions.waiting" />
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {notice ? (
        <p className={css.notice} role="status">
          <FormattedMessage id={`HeroDrop.questions.${notice}`} />
        </p>
      ) : null}

      {canAsk ? (
        <TextForm
          id="ask-the-seller"
          labelId="HeroDrop.questions.askLabel"
          placeholderId="HeroDrop.questions.askPlaceholder"
          submitId="HeroDrop.questions.askSubmit"
          maxLength={rules().questionMaxLength || 300}
          onSend={onAsk}
        />
      ) : loginToAsk ? (
        <NamedLink name="LoginPage" to={{ state: { from: location } }} className={css.loginLink}>
          <FormattedMessage id="HeroDrop.questions.loginToAsk" />
        </NamedLink>
      ) : null}

      <p className={css.footnote}>
        <FormattedMessage id="HeroDrop.questions.footnote" />
      </p>
    </section>
  );
};

export default ListingQuestions;
