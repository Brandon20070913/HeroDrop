import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import { missingText } from '../../../../util/capeswapCondition';
import {
  OneTapCard,
  PillButton,
  Actions,
  AiLabel,
  StatusLine,
  styles,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './BoxContents.module.css';

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * CapeSwap feature 6, What's in the box: once the item number is known, the seller gets the
 * contents earlier CapeSwap sellers confirmed for the same item, or else the AI's best guess,
 * and ticks what is there. The listing then shows "Complete" or "Missing: ...".
 *
 * @param {Object} props
 * @param {Object} props.identity { brand, line, itemNumber, edition } known so far
 * @param {Function} props.getTitle () => the title in the form now
 * @param {Object?} props.saved the listing's publicData.boxContents
 * @param {Function} props.onApply (boxContents) => void
 */
const BoxContents = props => {
  const { identity = {}, getTitle, saved, onApply } = props;
  const intl = useIntl();
  const [brand, setBrand] = useState(identity.brand || saved?.brand || '');
  const [itemNumber, setItemNumber] = useState(identity.itemNumber || saved?.itemNumber || '');
  const [state, setState] = useState(
    saved?.items?.length
      ? { status: 'ready', source: 'saved', itemKey: saved.itemKey }
      : { status: 'idle' }
  );
  const [items, setItems] = useState(
    (saved?.items || []).map(i => ({ ...i, have: i.have !== false }))
  );
  const [extra, setExtra] = useState('');
  const [used, setUsed] = useState(false);

  const find = () => {
    setState({ status: 'working' });
    setUsed(false);
    postJson('/api/ai/box-contents', {
      identity: { ...identity, brand, itemNumber, title: getTitle() },
    }).then(data => {
      if (data && data.ok) {
        setItems((data.items || []).map(i => ({ ...i, have: true })));
        setState({
          status: 'ready',
          source: data.source,
          sellers: data.sellers,
          itemKey: data.itemKey,
        });
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  const toggle = index => {
    setUsed(false);
    setItems(prev => prev.map((item, i) => (i === index ? { ...item, have: !item.have } : item)));
  };

  const addItem = () => {
    const name = extra.trim().slice(0, 60);
    if (!name) {
      return;
    }
    setUsed(false);
    setItems(prev => [...prev, { name, count: 1, have: true }]);
    setExtra('');
  };

  const use = () => {
    onApply({
      itemKey: state.itemKey,
      brand: brand.trim().slice(0, 60),
      itemNumber: itemNumber.trim().slice(0, 40),
      items: items.map(({ name, count, have }) => ({ name, count, have })),
      confirmedAt: todayIso(),
    });
    setUsed(true);
  };

  const missing = missingText(items);

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.boxContents.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.boxContents.intro' })}
    >
      <div className={css.identity}>
        <div>
          <label className={styles.fieldLabel} htmlFor="capeswapBoxBrand">
            <FormattedMessage id="HeroDrop.boxContents.brandLabel" />
          </label>
          <input
            id="capeswapBoxBrand"
            className={styles.textInput}
            value={brand}
            maxLength={60}
            placeholder={intl.formatMessage({ id: 'HeroDrop.boxContents.brandPlaceholder' })}
            onChange={e => setBrand(e.target.value)}
          />
        </div>
        <div>
          <label className={styles.fieldLabel} htmlFor="capeswapBoxNumber">
            <FormattedMessage id="HeroDrop.boxContents.numberLabel" />
          </label>
          <input
            id="capeswapBoxNumber"
            className={styles.textInput}
            value={itemNumber}
            maxLength={40}
            placeholder={intl.formatMessage({ id: 'HeroDrop.boxContents.numberPlaceholder' })}
            onChange={e => setItemNumber(e.target.value)}
          />
        </div>
      </div>
      <Actions>
        <PillButton
          type="button"
          onClick={find}
          disabled={itemNumber.trim().length < 3 || state.status === 'working'}
        >
          <FormattedMessage
            id={
              state.status === 'working'
                ? 'HeroDrop.boxContents.working'
                : 'HeroDrop.boxContents.button'
            }
          />
        </PillButton>
      </Actions>

      {state.status === 'error' ? (
        <StatusLine error>
          <FormattedMessage
            id={
              state.error === 'bad-request'
                ? 'HeroDrop.boxContents.needNumber'
                : oneTapErrorId(state.error)
            }
          />
        </StatusLine>
      ) : null}

      {state.status === 'ready' ? (
        <>
          {state.source === 'sellers' ? (
            <StatusLine>
              <FormattedMessage
                id="HeroDrop.boxContents.fromSellers"
                values={{ count: state.sellers || 1 }}
              />
            </StatusLine>
          ) : state.source === 'ai' ? (
            <p className={styles.compareReason}>
              <AiLabel>
                <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
              </AiLabel>{' '}
              <FormattedMessage id="HeroDrop.boxContents.aiGuess" />
            </p>
          ) : state.source === 'none' ? (
            <StatusLine>
              <FormattedMessage id="HeroDrop.boxContents.unknown" />
            </StatusLine>
          ) : null}

          {items.length > 0 ? (
            <fieldset className={css.list}>
              <legend className={styles.fieldLabel}>
                <FormattedMessage id="HeroDrop.boxContents.tickLegend" />
              </legend>
              {items.map((item, i) => (
                <label key={`${item.name}-${i}`} className={css.item}>
                  <input type="checkbox" checked={item.have} onChange={() => toggle(i)} />
                  <span>{item.count > 1 ? `${item.count} × ${item.name}` : item.name}</span>
                </label>
              ))}
            </fieldset>
          ) : null}

          <div className={css.addRow}>
            <label className={styles.fieldLabel} htmlFor="capeswapBoxExtra">
              <FormattedMessage id="HeroDrop.boxContents.addLabel" />
            </label>
            <div className={css.addInputs}>
              <input
                id="capeswapBoxExtra"
                className={styles.textInput}
                value={extra}
                maxLength={60}
                onChange={e => setExtra(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addItem();
                  }
                }}
              />
              <PillButton type="button" variant="secondary" small onClick={addItem}>
                <FormattedMessage id="HeroDrop.boxContents.add" />
              </PillButton>
            </div>
          </div>

          {items.length > 0 ? (
            <p className={css.summary}>
              {missing ? (
                <FormattedMessage id="HeroDrop.itemFacts.missing" values={{ items: missing }} />
              ) : (
                <FormattedMessage id="HeroDrop.itemFacts.complete" />
              )}
            </p>
          ) : null}

          <Actions>
            {used ? (
              <span className={styles.done}>
                <FormattedMessage id="HeroDrop.boxContents.used" />
              </span>
            ) : (
              <PillButton
                type="button"
                variant="secondary"
                onClick={use}
                disabled={items.length === 0 || !state.itemKey}
              >
                <FormattedMessage id="HeroDrop.boxContents.use" />
              </PillButton>
            )}
          </Actions>
        </>
      ) : null}
    </OneTapCard>
  );
};

export default BoxContents;
