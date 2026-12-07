import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import {
  OneTapCard,
  PillButton,
  Actions,
  AiLabel,
  StatusLine,
  styles,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';

/**
 * The text a field's value shows: the option's label for options, yes or no, or the text.
 */
export const valueLabel = (field, value, intl) => {
  if (value == null) {
    return '';
  }
  const options = field?.enumOptions || [];
  const label = v => options.find(o => `${o.option}` === `${v}`)?.label || `${v}`;
  if (Array.isArray(value)) {
    return value.map(label).join(', ');
  }
  if (typeof value === 'boolean') {
    return intl.formatMessage({
      id: value ? 'HeroDrop.listingBetter.yes' : 'HeroDrop.listingBetter.no',
    });
  }
  return label(value);
};

/**
 * The rows the seller can accept: title, description, then each field the AI filled.
 */
export const rowsFrom = (suggestion, listingFields = []) => {
  const rows = [];
  if (suggestion?.title) {
    rows.push({ id: 'title', name: 'title', ...suggestion.title });
  }
  if (suggestion?.description) {
    rows.push({ id: 'description', name: 'description', ...suggestion.description });
  }
  (suggestion?.fields || []).forEach(f => {
    const config = listingFields.find(c => c.key === f.key);
    if (!config) {
      return;
    }
    rows.push({
      id: `field-${f.key}`,
      name: `${config.scope === 'private' ? 'priv' : 'pub'}_${f.key}`,
      label: config.showConfig?.label || config.saveConfig?.label || f.label || f.key,
      field: config,
      before: null,
      after: f.after,
      fromPhotos: f.fromPhotos,
    });
  });
  return rows;
};

/**
 * CapeSwap feature 4, Make my listing better: a button in the listing editor. The AI suggests a
 * clearer title, clearer description wording and values for empty fields. The seller sees each
 * one before and after, and takes all of them or one at a time.
 *
 * @param {Object} props
 * @param {string?} props.listingId
 * @param {Function} props.getValues () => what the form holds now, as the server reads it
 * @param {Function} props.onApply (changes: { formName: value }, notes) => void
 * @param {Array} props.listingFields config.listing.listingFields
 */
const ListingBetter = props => {
  const { listingId, getValues, onApply, listingFields } = props;
  const intl = useIntl();
  const [state, setState] = useState({ status: 'idle' }); // idle | working | done | error
  const [used, setUsed] = useState({});

  const ask = () => {
    setState({ status: 'working' });
    setUsed({});
    postJson('/api/ai/listing-better', { listingId, values: getValues() }).then(data => {
      if (data && data.ok) {
        setState({ status: 'done', rows: rowsFrom(data.suggestion, listingFields) });
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  const apply = rows => {
    const changes = {};
    const notes = {};
    rows.forEach(row => {
      changes[row.name] = row.after;
      notes[row.name] = { value: row.after, confidence: 'medium', fromPhotos: !!row.fromPhotos };
    });
    onApply(changes, notes);
    setUsed(prev => rows.reduce((u, row) => ({ ...u, [row.id]: true }), prev));
  };

  const rows = state.rows || [];
  const open = rows.filter(row => !used[row.id]);

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.listingBetter.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.listingBetter.intro' })}
      tone="cream"
    >
      {state.status !== 'done' ? (
        <Actions>
          <PillButton type="button" onClick={ask} disabled={state.status === 'working'}>
            <FormattedMessage
              id={
                state.status === 'working'
                  ? 'HeroDrop.listingBetter.working'
                  : 'HeroDrop.listingBetter.button'
              }
            />
          </PillButton>
        </Actions>
      ) : null}

      {state.status === 'error' ? (
        <StatusLine error>
          <FormattedMessage
            id={
              state.error === 'bad-request'
                ? 'HeroDrop.listingBetter.needText'
                : oneTapErrorId(state.error)
            }
          />
        </StatusLine>
      ) : null}

      {state.status === 'done' && rows.length === 0 ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.listingBetter.nothing" />
        </StatusLine>
      ) : null}

      {state.status === 'done' && rows.length > 0 ? (
        <>
          <p className={styles.compareReason}>
            <AiLabel>
              <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
            </AiLabel>{' '}
            <FormattedMessage id="HeroDrop.listingBetter.check" />
          </p>
          <ul className={styles.compare}>
            {rows.map(row => (
              <li key={row.id} className={styles.compareRow}>
                <p className={styles.compareLabel}>
                  {row.id === 'title' ? (
                    <FormattedMessage id="HeroDrop.listingBetter.rowTitle" />
                  ) : row.id === 'description' ? (
                    <FormattedMessage id="HeroDrop.listingBetter.rowDescription" />
                  ) : (
                    row.label
                  )}
                  {row.fromPhotos ? (
                    <AiLabel>
                      <FormattedMessage id="HeroDrop.listingBetter.fromPhotos" />
                    </AiLabel>
                  ) : null}
                </p>
                <div className={styles.compareGrid}>
                  <p className={styles.before}>
                    <span className={styles.compareTag}>
                      <FormattedMessage id="HeroDrop.listingBetter.before" />
                    </span>
                    {row.before ? (
                      row.before
                    ) : (
                      <FormattedMessage id="HeroDrop.listingBetter.empty" />
                    )}
                  </p>
                  <p className={styles.after}>
                    <span className={styles.compareTag}>
                      <FormattedMessage id="HeroDrop.listingBetter.after" />
                    </span>
                    {row.field ? valueLabel(row.field, row.after, intl) : row.after}
                  </p>
                </div>
                {row.reason ? <p className={styles.compareReason}>{row.reason}</p> : null}
                <div className={styles.compareActions}>
                  {used[row.id] ? (
                    <span className={styles.done}>
                      <FormattedMessage id="HeroDrop.listingBetter.used" />
                    </span>
                  ) : (
                    <PillButton
                      type="button"
                      variant="secondary"
                      small
                      onClick={() => apply([row])}
                    >
                      <FormattedMessage id="HeroDrop.listingBetter.useOne" />
                    </PillButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Actions>
            {open.length > 1 ? (
              <PillButton type="button" onClick={() => apply(open)}>
                <FormattedMessage id="HeroDrop.listingBetter.useAll" />
              </PillButton>
            ) : null}
            <PillButton type="button" variant="quiet" onClick={ask}>
              <FormattedMessage id="HeroDrop.listingBetter.again" />
            </PillButton>
          </Actions>
        </>
      ) : null}
    </OneTapCard>
  );
};

export default ListingBetter;
