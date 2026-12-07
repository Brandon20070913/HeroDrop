import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { fetchAiFeatures } from '../../util/capeswapAi';
import { getJson, postJson, oneTapErrorId } from '../../util/capeswapOneTap';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import { sideText, changeLabel, askMessageId, skippedMessageId } from './bulkEditText';
import css from './CapeSwapBulkEditPage.module.css';

const MAX_SENTENCE = 300;
const EXAMPLES = ['HeroDrop.bulkEdit.example1', 'HeroDrop.bulkEdit.example2'];
const UNDO_HOURS = 24;

const undoUntil = (at, intl) => {
  const time = Date.parse(at || '');
  return Number.isFinite(time)
    ? intl.formatDate(new Date(time + UNDO_HOURS * 60 * 60 * 1000), {
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
};

/**
 * A list of listings left as they were, with the reason for each.
 */
const SkippedList = ({ items, total }) => {
  if (!items || items.length === 0) {
    return null;
  }
  return (
    <details className={css.skipped}>
      <summary className={css.skippedSummary}>
        <FormattedMessage
          id="HeroDrop.bulkEdit.skippedTitle"
          values={{ count: total || items.length }}
        />
      </summary>
      <ul className={css.skippedList}>
        {items.map(item => (
          <li key={item.id} className={css.skippedItem}>
            <span className={css.skippedName}>{item.title}</span>{' '}
            <span className={css.skippedReason}>
              <FormattedMessage id={skippedMessageId(item.skipped || item.reason)} />
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
};

/**
 * The Undo card: for the run just made, or the last one (24 hours).
 */
const UndoCard = ({ run, onUndone }) => {
  const intl = useIntl();
  const [state, setState] = useState({ status: 'idle' });
  const undo = () => {
    setState({ status: 'working' });
    postJson('/api/ai/bulk-edit/undo', { runId: run.runId }).then(data => {
      if (data && data.ok) {
        setState({ status: 'done', restored: data.restored, skipped: data.skipped || [] });
        onUndone();
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };
  return (
    <OneTapCard
      tone="cream"
      titleAs="h2"
      title={intl.formatMessage({ id: 'HeroDrop.bulkEdit.undo.title' })}
    >
      {state.status === 'done' ? (
        <>
          <StatusLine>
            <FormattedMessage id="HeroDrop.bulkEdit.undo.done" values={{ count: state.restored }} />
          </StatusLine>
          <SkippedList items={state.skipped} />
        </>
      ) : (
        <>
          <p className={oneTap.cardIntro}>
            <FormattedMessage
              id="HeroDrop.bulkEdit.undo.intro"
              values={{ count: run.count, until: undoUntil(run.at, intl) }}
            />
          </p>
          <Actions>
            <PillButton
              type="button"
              variant="secondary"
              onClick={undo}
              disabled={state.status === 'working'}
            >
              <FormattedMessage
                id={
                  state.status === 'working'
                    ? 'HeroDrop.bulkEdit.undo.working'
                    : 'HeroDrop.bulkEdit.undo.button'
                }
              />
            </PillButton>
          </Actions>
          {state.status === 'error' ? (
            <StatusLine error>
              <FormattedMessage
                id={
                  state.error === 'expired'
                    ? 'HeroDrop.bulkEdit.undo.expired'
                    : oneTapErrorId(state.error)
                }
              />
            </StatusLine>
          ) : null}
        </>
      )}
    </OneTapCard>
  );
};

/**
 * CapeSwap feature 13: "Edit many listings". The seller types a sentence, sees every change in
 * a table, taps Apply, and can Undo for 24 hours. Only the seller's own listings; never sold
 * ones. The switch is AI_BULK_EDIT_ENABLED; Undo works even when it is off.
 */
const CapeSwapBulkEditPage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const listingFields = config.listing?.listingFields || [];
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const [on, setOn] = useState(null); // null while loading
  const [sentence, setSentence] = useState('');
  const [state, setState] = useState({ status: 'idle' });
  const [lastRun, setLastRun] = useState(null);

  const loadLastRun = () =>
    getJson('/api/ai/bulk-edit/last').then(data => setLastRun(data?.ok ? data.run : null));

  useEffect(() => {
    let active = true;
    fetchAiFeatures().then(f => active && setOn(!!f.bulkEdit));
    loadLastRun();
    return () => {
      active = false;
    };
  }, []);

  const showChanges = e => {
    e.preventDefault();
    const text = sentence.trim();
    if (text.length < 5) {
      setState({ status: 'ask', ask: { code: 'unclear' } });
      return;
    }
    setState({ status: 'working' });
    postJson('/api/ai/bulk-edit/preview', { sentence: text }).then(data => {
      if (data && data.ok && data.ask) {
        setState({ status: 'ask', ask: data.ask });
      } else if (data && data.ok) {
        setState({ status: 'preview', ...data });
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  const apply = () => {
    const { plan, changes } = state;
    setState(prev => ({ ...prev, applying: true }));
    postJson('/api/ai/bulk-edit/apply', { plan, listingIds: changes.map(c => c.id) }).then(data => {
      if (data && data.ok) {
        setState({ status: 'applied', changed: data.changed, failed: data.failed || [] });
        setSentence('');
        loadLastRun();
      } else {
        setState(prev => ({ ...prev, applying: false, applyError: data?.error }));
      }
    });
  };

  const title = intl.formatMessage(
    { id: 'HeroDrop.bulkEdit.pageTitle' },
    { marketplaceName: config.marketplaceName }
  );
  const changes = state.status === 'preview' ? state.changes : [];
  const kind = changes[0]?.kind;

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.bulkEdit.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.bulkEdit.intro" />
            </p>
            <NamedLink name="ManageListingsPage" className={css.backLink}>
              <FormattedMessage id="HeroDrop.bulkEdit.back" />
            </NamedLink>
          </header>

          {lastRun && state.status !== 'applied' ? (
            <UndoCard key={lastRun.runId} run={lastRun} onUndone={() => setLastRun(null)} />
          ) : null}

          {on === false ? (
            <OneTapCard tone="tile">
              <StatusLine>
                <FormattedMessage id="HeroDrop.bulkEdit.off" />
              </StatusLine>
            </OneTapCard>
          ) : on ? (
            <OneTapCard
              title={intl.formatMessage({ id: 'HeroDrop.bulkEdit.formTitle' })}
              intro={intl.formatMessage({ id: 'HeroDrop.bulkEdit.formIntro' })}
            >
              <form onSubmit={showChanges}>
                <label className={oneTap.fieldLabel} htmlFor="capeswapBulkSentence">
                  <FormattedMessage id="HeroDrop.bulkEdit.sentenceLabel" />
                </label>
                <textarea
                  id="capeswapBulkSentence"
                  className={css.sentence}
                  rows={2}
                  maxLength={MAX_SENTENCE}
                  value={sentence}
                  placeholder={intl.formatMessage({ id: EXAMPLES[0] })}
                  onChange={e => setSentence(e.target.value)}
                />
                <div className={css.examples}>
                  <span className={css.examplesLabel}>
                    <FormattedMessage id="HeroDrop.bulkEdit.examplesLabel" />
                  </span>
                  {EXAMPLES.map(id => (
                    <PillButton
                      key={id}
                      type="button"
                      variant="quiet"
                      small
                      onClick={() => setSentence(intl.formatMessage({ id }))}
                    >
                      <FormattedMessage id={id} />
                    </PillButton>
                  ))}
                </div>
                <Actions>
                  <PillButton type="submit" disabled={state.status === 'working' || state.applying}>
                    <FormattedMessage
                      id={
                        state.status === 'working'
                          ? 'HeroDrop.bulkEdit.working'
                          : 'HeroDrop.bulkEdit.show'
                      }
                    />
                  </PillButton>
                </Actions>
              </form>

              {state.status === 'ask' ? (
                <div className={css.ask} role="status">
                  <StatusLine>
                    {state.ask.text ? (
                      state.ask.text
                    ) : (
                      <FormattedMessage
                        id={askMessageId(state.ask.code)}
                        values={{ count: state.ask.count || 0, max: state.ask.max || 200 }}
                      />
                    )}
                  </StatusLine>
                </div>
              ) : null}
              {state.status === 'error' ? (
                <StatusLine error>
                  <FormattedMessage id={oneTapErrorId(state.error)} />
                </StatusLine>
              ) : null}
            </OneTapCard>
          ) : null}

          {state.status === 'preview' ? (
            <OneTapCard
              title={intl.formatMessage(
                { id: 'HeroDrop.bulkEdit.previewTitle' },
                { count: changes.length }
              )}
              intro={intl.formatMessage({ id: 'HeroDrop.bulkEdit.previewIntro' })}
            >
              <div
                className={css.table}
                role="table"
                aria-label={intl.formatMessage(
                  { id: 'HeroDrop.bulkEdit.previewTitle' },
                  { count: changes.length }
                )}
              >
                <div className={css.headRow} role="row">
                  <span role="columnheader">
                    <FormattedMessage id="HeroDrop.bulkEdit.column.listing" />
                  </span>
                  <span role="columnheader">
                    {changeLabel(kind, changes[0]?.key, intl, listingFields)}:{' '}
                    <FormattedMessage id="HeroDrop.bulkEdit.column.now" />
                  </span>
                  <span role="columnheader">
                    <FormattedMessage id="HeroDrop.bulkEdit.column.after" />
                  </span>
                </div>
                {changes.map(change => (
                  <div key={change.id} className={css.row} role="row">
                    <span className={css.rowTitle} role="cell">
                      {change.title}
                    </span>
                    <span className={css.before} role="cell">
                      <span className={css.mobileLabel}>
                        <FormattedMessage id="HeroDrop.bulkEdit.column.now" />{' '}
                      </span>
                      {sideText(change, 'before', intl, listingFields)}
                    </span>
                    <span className={css.after} role="cell">
                      <span className={css.mobileLabel}>
                        <FormattedMessage id="HeroDrop.bulkEdit.column.after" />{' '}
                      </span>
                      {sideText(change, 'after', intl, listingFields)}
                    </span>
                  </div>
                ))}
              </div>

              <SkippedList items={state.skipped} total={state.skippedCount} />
              {state.soldOrLocked > 0 ? (
                <p className={css.note}>
                  <FormattedMessage
                    id="HeroDrop.bulkEdit.soldOrLocked"
                    values={{ count: state.soldOrLocked }}
                  />
                </p>
              ) : null}

              <Actions>
                <PillButton type="button" onClick={apply} disabled={state.applying}>
                  <FormattedMessage
                    id={state.applying ? 'HeroDrop.bulkEdit.applying' : 'HeroDrop.bulkEdit.apply'}
                    values={{ count: changes.length }}
                  />
                </PillButton>
                <PillButton
                  type="button"
                  variant="secondary"
                  onClick={() => setState({ status: 'idle' })}
                  disabled={state.applying}
                >
                  <FormattedMessage id="HeroDrop.bulkEdit.cancel" />
                </PillButton>
              </Actions>
              {state.applyError ? (
                <StatusLine error>
                  <FormattedMessage id={oneTapErrorId(state.applyError)} />
                </StatusLine>
              ) : null}
            </OneTapCard>
          ) : null}

          {state.status === 'applied' ? (
            <>
              <OneTapCard tone="tile">
                <StatusLine>
                  <FormattedMessage
                    id="HeroDrop.bulkEdit.applied"
                    values={{ count: state.changed }}
                  />
                </StatusLine>
                {state.failed.length > 0 ? (
                  <SkippedList items={state.failed.map(f => ({ ...f, reason: 'failed' }))} />
                ) : null}
              </OneTapCard>
              {lastRun ? (
                <UndoCard key={lastRun.runId} run={lastRun} onUndone={() => setLastRun(null)} />
              ) : null}
            </>
          ) : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapBulkEditPage;
